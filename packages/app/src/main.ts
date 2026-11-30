import { createApp } from 'vue'
import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { setupLogger } from './logger'

if (isTauri()) setupLogger()

const overlay = getCurrentWindow().label === 'screenshot-overlay'
const component = overlay ? import('./ScreenshotOverlay.vue') : import('./Settings.vue')
void component
  .then(({ default: App }) => createApp(App).mount('#app'))
  .catch(error => console.error('初始化窗口失败：', error))
