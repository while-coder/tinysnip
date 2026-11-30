# TinySnip

独立的桌面截图工具。启动后从系统托盘打开设置，或按默认全局快捷键 **Ctrl / ⌘ + Shift + 4** 截取鼠标所在的屏幕。

- 拖选区域，移动或调整选区，添加画笔、矩形或马赛克。
- 双击选区复制，Enter 保存 PNG，Esc 取消。工具栏也支持识别选区内的二维码。
- 框选后点击「识别文字」，可以预览并复制选区内的文字。识别在本机运行，首次使用也可断网。
- 在托盘菜单的「设置」里修改或停用快捷键。关闭设置窗口后，截图热键继续可用。
- 在「设置」里开启开机启动。登录后 TinySnip 会在托盘运行。
- TinySnip 启动时会检查更新，也可以在「设置」里手动检查。发现新版本后可查看更新说明并确认安装。

## 开发

应用位于 `packages/app`，其中 `src` 是 Vue 前端，`src-tauri` 是 Tauri 后端。以下命令在 workspace 根目录运行。

安装 Node.js、pnpm、Rust 和对应平台的 Tauri 2 系统依赖。Windows 需要 MSVC C++ 构建工具和 WebView2。

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm dev
pnpm build --bundles nsis --config src-tauri/tauri.local.conf.json
```

最后一条命令生成本地测试用的 Windows NSIS 安装包。本项目以 Windows 为验证目标，源码保留了原截图后端的 macOS 和 Linux 分支。

前端控制台和 Rust 日志写入同一个系统日志目录。Windows 路径为 `%LOCALAPPDATA%\com.whilecode.tinysnip\logs`。单文件达到 10 MB 时轮转，最多保留 3 份归档。

离线 OCR 使用 [PaddleOCR.js](https://github.com/PaddlePaddle/PaddleOCR/tree/main/paddleocr-js) 和 [PP-OCRv6 Small](https://huggingface.co/collections/PaddlePaddle/pp-ocrv6)。官方模型归档和许可证位于 `packages/app/public/ocr`，开发和打包会从锁定版本的依赖复制 WASM 运行时。

## 图标与 macOS 截图权限

替换 `packages/icon/icon.png` 后运行 `pnpm sync:icons`，即可刷新 Windows 和 Linux 图标。在 macOS 上，同一命令也会刷新 Dock 和菜单栏图标。Tauri 开发、打包和直接 Cargo 构建会自动生成目标平台图标，网页图标直接引用源文件。

在 Mac 上安装 Xcode 命令行工具后，从仓库根目录运行：

```sh
pnpm macos:generate-p12
pnpm dev:app:mac
```

第一条命令只需运行一次，会在登录钥匙串中设置 `tinysnip`，并将证书备份到 `~/.config/tinysnip/signing/tinysnip.p12`。第二条命令会构建并打开签名的 `TinySnip.app`。首次截图时，在「系统设置 → 隐私与安全性 → 屏幕与系统音频录制」为 TinySnip 授权，然后退出并重新打开应用。后续开发继续用同一张证书签名，以便 macOS 识别重编译后的应用。

打包可用 `pnpm build:app:mac`，也可设置 `APPLE_SIGNING_IDENTITY` 使用钥匙串中已有的签名身份。

## VS Code 调试

用 VS Code 打开仓库根目录并按 F5。`Launch App · Windows` 会编译 Rust 并等待 Vite 在 `127.0.0.1:1437` 就绪，结束调试后可复用 Vite。需要释放端口时，在 VS Code 中终止 `ui:dev` 任务。

`Launch App · macOS` 使用已签名的调试版 `.app`，需要先完成上面的首次签名设置。

## GitHub 发布

用 `pnpm release patch`、`pnpm release minor`、`pnpm release major` 或 `pnpm release 0.2.0` 更新根目录、应用及 Rust 的版本号。在 `CHANGELOG.md` 添加 `## 版本号` 小节并提交改动，然后运行 `pnpm release`。确认后，命令将当前分支和对应的 `v` 标签推送到 `origin`，触发 `Release` 工作流。

也可以在 GitHub Actions 中手动运行 `Release`。工作流会构建 Windows x64 和 ARM64、macOS 通用包及 Linux x64 安装包，所有构建成功后公开 GitHub Release。

发布前在 GitHub Actions Secrets 中配置与 Tauri 配置中的公钥配对的 `TAURI_SIGNING_PRIVATE_KEY`。TinySnip 当前复用 Sbox 的更新签名公钥。私钥有密码时同时设置 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。发布流程会生成更新签名并验证随版本发布的 `latest.json`。Linux 应用内更新适用于 AppImage。

macOS 默认使用临时签名。需要使用固定证书时，在仓库 Actions Secrets 中配置 `APPLE_CERTIFICATE`（`.p12` 文件的 Base64 内容）和 `APPLE_CERTIFICATE_PASSWORD`（导出密码）。
