import { createApp } from 'vue'
import { getCurrentWindow } from '@tauri-apps/api/window'

const overlay = getCurrentWindow().label === 'screenshot-overlay'
const component = overlay ? import('./ScreenshotOverlay.vue') : import('./Settings.vue')
void component.then(({ default: App }) => createApp(App).mount('#app'))
