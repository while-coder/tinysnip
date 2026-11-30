const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const app = path.resolve(__dirname, '../..')
const root = path.resolve(app, '../..')
const source = path.join(root, 'packages/icon/icon.png')
const macRenderer = path.join(__dirname, 'macos/render-icons.swift')
const outputs = {
  windows: ['icon.ico'],
  linux: ['32x32.png', '128x128.png', '128x128@2x.png'],
  macos: ['32x32.png', 'icon.icns', 'tray-macos.png'],
}

function syncIcons(platform) {
  if (!Object.hasOwn(outputs, platform)) throw new Error(`不支持的图标平台：${platform}`)
  if (platform === 'macos' && process.platform !== 'darwin') {
    throw new Error('macOS Dock 和菜单栏图标需要在 macOS 上生成')
  }

  const cli = require.resolve('@tauri-apps/cli/tauri.js', { paths: [app] })
  const hash = createHash('sha256').update(platform)
  const inputs = [source, __filename, path.join(path.dirname(cli), 'package.json')]
  if (platform === 'macos') inputs.push(macRenderer)
  for (const input of inputs) hash.update(fs.readFileSync(input))
  const fingerprint = hash.digest('hex')

  const output = path.join(__dirname, platform, 'icons')
  const cache = path.join(root, '.tmp/native-icons')
  const stamp = path.join(cache, `${platform}.sha256`)
  const files = outputs[platform]
  if (fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === fingerprint &&
      files.every((file) => fs.existsSync(path.join(output, file)))) return

  fs.mkdirSync(cache, { recursive: true })
  const temporary = fs.mkdtempSync(path.join(fs.realpathSync(cache), `${platform}-`))
  try {
    execFileSync(process.execPath, [cli, 'icon', source, '--output', temporary], {
      cwd: app, stdio: 'inherit',
    })
    if (platform === 'macos') {
      execFileSync('swift', ['-module-cache-path', path.join(cache, 'swift-cache'),
        macRenderer, source, temporary], { cwd: app, stdio: 'inherit' })
    }
    fs.mkdirSync(output, { recursive: true })
    for (const file of files) {
      fs.renameSync(path.join(temporary, file), path.join(output, file))
    }
    fs.writeFileSync(stamp, fingerprint)
    console.log(`已更新 ${platform} 图标`)
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true })
  }
}

const target = process.argv[2] || process.env.TAURI_ENV_PLATFORM || process.platform
const platforms = target === '--all'
  ? ['windows', 'linux', ...(process.platform === 'darwin' ? ['macos'] : [])]
  : [({ win32: 'windows', darwin: 'macos' })[target] || target]
for (const platform of platforms) syncIcons(platform)
