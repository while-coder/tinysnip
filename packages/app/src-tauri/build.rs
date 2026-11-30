fn main() {
    let platform = std::env::var("CARGO_CFG_TARGET_OS").expect("missing target platform");
    println!("cargo:rerun-if-changed=../../../packages/icon/icon.png");
    println!("cargo:rerun-if-changed=../../../pnpm-lock.yaml");
    println!("cargo:rerun-if-changed=native/sync-icons.cjs");
    println!("cargo:rerun-if-changed=native/{platform}/icons");
    if platform == "macos" {
        println!("cargo:rerun-if-changed=native/macos/render-icons.swift");
        // ScreenCaptureKit links Swift libraries through @rpath.
        println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");
        println!("cargo:rustc-link-arg=-Wl,-rpath,@executable_path/../Frameworks");
    }

    let status = std::process::Command::new("node")
        .args(["native/sync-icons.cjs", &platform])
        .status()
        .expect("failed to start icon generation; install Node.js and pnpm dependencies first");
    assert!(status.success(), "native icon generation failed");
    tauri_build::build()
}
