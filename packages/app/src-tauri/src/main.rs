#![cfg_attr(target_os = "windows", windows_subsystem = "windows")]

mod autostart;
mod logging;
mod screenshot;

use screenshot::CaptureState;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WindowEvent,
};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

const OVERLAY: &str = "screenshot-overlay";
const SETTINGS: &str = "settings";

#[derive(Default)]
struct AppState {
    overlay_ready: AtomicBool,
    capturing: AtomicBool,
    shortcut: Mutex<Option<Shortcut>>,
}

fn show_settings(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(SETTINGS) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn report_capture_error(app: &AppHandle, error: String) {
    log::error!("截图失败：{error}");
    app.dialog()
        .message(error)
        .title("TinySnip 截图失败")
        .show(|_| {});
}

fn start_capture(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    if !state.overlay_ready.load(Ordering::Acquire) {
        return Err("截图窗口正在初始化，请稍后重试。".into());
    }
    if state.capturing.swap(true, Ordering::AcqRel) {
        return Ok(());
    }

    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = screenshot::screenshot_capture(app.clone(), app.state::<CaptureState>())
            .and_then(|()| {
                app.emit_to(OVERLAY, "tinysnip:capture-ready", ())
                    .map_err(|error| error.to_string())
            });
        if let Err(error) = result {
            let _ = finish_capture(&app);
            report_capture_error(&app, error);
        }
    });
    Ok(())
}

fn finish_capture(app: &AppHandle) -> Result<(), String> {
    let result = screenshot::screenshot_clear(app.state::<CaptureState>());
    app.state::<AppState>()
        .capturing
        .store(false, Ordering::Release);
    result
}

#[tauri::command]
fn overlay_ready(app: AppHandle) {
    app.state::<AppState>()
        .overlay_ready
        .store(true, Ordering::Release);
}

#[tauri::command]
fn capture_now(app: AppHandle) -> Result<(), String> {
    start_capture(&app)
}

#[tauri::command]
fn capture_finished(app: AppHandle) -> Result<(), String> {
    finish_capture(&app)
}

#[tauri::command]
async fn set_capture_shortcut(app: AppHandle, shortcut: Option<String>) -> Result<(), String> {
    let next = shortcut
        .map(|key| key.parse::<Shortcut>())
        .transpose()
        .map_err(|error| error.to_string())?;
    let state = app.state::<AppState>();
    let mut current = state.shortcut.lock().map_err(|error| error.to_string())?;
    if *current == next {
        return Ok(());
    }

    let manager = app.global_shortcut();
    if let Some(shortcut) = next {
        manager
            .register(shortcut)
            .map_err(|error| error.to_string())?;
    }
    if let Some(shortcut) = *current {
        if let Err(error) = manager.unregister(shortcut) {
            if let Some(shortcut) = next {
                let _ = manager.unregister(shortcut);
            }
            return Err(error.to_string());
        }
    }
    *current = next;
    Ok(())
}

fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let capture = MenuItem::with_id(app, "capture", "开始截图", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "设置", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出 TinySnip", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&capture, &settings, &separator, &quit])?;

    let mut tray = TrayIconBuilder::new()
        .tooltip("TinySnip 截图")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "capture" => {
                if let Err(error) = start_capture(app) {
                    report_capture_error(app, error);
                }
            }
            "settings" => show_settings(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                show_settings(tray.app_handle());
            }
        });
    #[cfg(target_os = "macos")]
    {
        tray = tray
            .icon(tauri::image::Image::from_bytes(include_bytes!(
                "../native/macos/icons/tray-macos.png"
            ))?)
            .icon_as_template(false);
    }
    #[cfg(not(target_os = "macos"))]
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

fn main() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            show_settings(app)
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state == ShortcutState::Pressed
                        && app
                            .state::<AppState>()
                            .overlay_ready
                            .load(Ordering::Acquire)
                    {
                        if let Err(error) = start_capture(app) {
                            report_capture_error(app, error);
                        }
                    }
                })
                .build(),
        );

    tauri_updater_kit::attach_updater(builder)
        .manage(AppState::default())
        .manage(CaptureState::default())
        .setup(|app| {
            logging::setup_logging(app.handle())?;
            log::info!("TinySnip v{} 启动", app.package_info().version);
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            create_tray(app.handle())?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                if window.label() == SETTINGS {
                    let _ = window.hide();
                } else if window.label() == OVERLAY {
                    let _ = window.emit("tinysnip:cancel-capture", ());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            autostart::autostart_is_enabled,
            autostart::autostart_set_enabled,
            overlay_ready,
            capture_now,
            capture_finished,
            set_capture_shortcut,
            screenshot::screenshot_overlay_prepare,
            screenshot::screenshot_latest,
            screenshot::screenshot_latest_pixels,
            screenshot::screenshot_crop_pixels,
            screenshot::screenshot_save_selection,
        ])
        .run(tauri::generate_context!())
        .expect("启动 TinySnip 失败");
}
