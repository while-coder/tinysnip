import { invoke } from '@tauri-apps/api/core'
import { PhysicalPosition, PhysicalSize } from '@tauri-apps/api/dpi'
import { getCurrentWindow, primaryMonitor } from '@tauri-apps/api/window'
import { EMPTY_ANNOTATION, type Annotation, type Capture, type CapturePixels, type SelectionRect } from './screenshot-types'

export * from './screenshot-types'

export const CAPTURE_READY = 'tinysnip:capture-ready'
export const CANCEL_CAPTURE = 'tinysnip:cancel-capture'

const window = getCurrentWindow()

type Bounds = Pick<Capture, 'x' | 'y' | 'width' | 'height'>
let currentBounds: Bounds | undefined

export async function prepareOverlay() {
  try {
    await invoke('screenshot_overlay_prepare', { label: window.label })
  } catch (error) {
    console.warn('配置截图覆盖层失败', error)
  }
  try {
    const monitor = await primaryMonitor()
    if (monitor) await setOverlayBounds({ ...monitor.position, ...monitor.size })
  } catch (error) {
    console.warn('预设截图覆盖层尺寸失败', error)
  }
  await invoke('overlay_ready')
}

export function getLatestCapture() {
  return invoke<Capture | null>('screenshot_latest')
}

export function getLatestCapturePixels() {
  return invoke<CapturePixels>('screenshot_latest_pixels')
}

export function cropSelectionPixels(selection: SelectionRect, annotation: Annotation = EMPTY_ANNOTATION) {
  return invoke<CapturePixels>('screenshot_crop_pixels', { selection, annotation })
}

export function saveSelection(path: string, selection: SelectionRect, annotation: Annotation) {
  return invoke('screenshot_save_selection', { path, selection, annotation })
}

export async function setOverlayBounds(bounds: Bounds) {
  const { x, y, width, height } = bounds
  if (currentBounds?.x === x && currentBounds.y === y &&
    currentBounds.width === width && currentBounds.height === height) return

  await window.setPosition(new PhysicalPosition(x, y))
  await window.setSize(new PhysicalSize(width, height))
  currentBounds = bounds
}

export async function showOverlay() {
  await window.show()
  await window.setFocus()
  // 预创建的覆盖层显示时，鼠标停在原地可能还未触发 WebView 的光标更新。
  try {
    await window.setCursorIcon('crosshair')
  } catch (error) {
    console.warn('设置截图光标失败', error)
  }
}

export function hideOverlay() {
  return window.hide()
}

export function finishScreenshot() {
  return invoke('capture_finished')
}
