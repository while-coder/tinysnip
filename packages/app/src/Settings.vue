<script setup lang="ts">
import { invoke } from '@tauri-apps/api/core'
import { Focus, Keyboard, ScanLine } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'

const DEFAULT_SHORTCUT = 'CommandOrControl+Shift+4'
const STORAGE_KEY = 'tinysnip.shortcut'
const isMac = navigator.platform.toLowerCase().includes('mac')
const enabled = ref(true)
const shortcut = ref(DEFAULT_SHORTCUT)
const applied = ref<string | null | undefined>(undefined)
const recording = ref(false)
const pending = ref(true)
const error = ref('')
const status = ref('')
const dirty = computed(() => (enabled.value ? shortcut.value : null) !== applied.value)
const keys = computed(() => shortcut.value.split('+').map(key =>
  key === 'CommandOrControl' ? (isMac ? '⌘' : 'Ctrl') : key === 'Super' && isMac ? '⌘' : key,
))

async function applyShortcut(initial = false) {
  pending.value = true
  error.value = ''
  status.value = ''
  const next = enabled.value ? shortcut.value : null
  try {
    await invoke('set_capture_shortcut', { shortcut: next })
    applied.value = next
    if (!initial) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ enabled: enabled.value, shortcut: shortcut.value }))
      status.value = next ? '快捷键已更新。' : '已停用全局快捷键。'
    }
  } catch (reason) {
    error.value = `无法应用快捷键。请检查组合键是否被占用。${String(reason)}`
  } finally {
    pending.value = false
  }
}

onMounted(async () => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (typeof saved?.enabled === 'boolean') enabled.value = saved.enabled
    if (typeof saved?.shortcut === 'string' && saved.shortcut) shortcut.value = saved.shortcut
  } catch {
    // 本地设置无法读取时使用默认快捷键。
  }
  await applyShortcut(true)
})

function recordKey(event: KeyboardEvent) {
  if (!recording.value) return
  if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
    recording.value = false
    return
  }
  event.preventDefault()
  if (event.key === 'Escape') {
    recording.value = false
    return
  }
  if (event.repeat || ['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return

  const modifiers = [
    event.ctrlKey && 'Ctrl', event.altKey && 'Alt',
    event.shiftKey && 'Shift', event.metaKey && 'Super',
  ].filter(Boolean)
  const code = /^(?:Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Space|Home|End|PageUp|PageDown|Insert|Delete|Arrow(?:Left|Right|Up|Down)|PrintScreen)$/.test(event.code)
    ? event.code.replace(/^(?:Key|Digit)/, '') : ''
  if (!code || !modifiers.length) {
    error.value = '请按住至少一个修饰键，再按字母、数字或功能键。'
    return
  }
  shortcut.value = [...modifiers, code].join('+')
  recording.value = false
  error.value = ''
}

function toggleRecording() {
  recording.value = !recording.value
  error.value = ''
  status.value = ''
}

async function capture() {
  error.value = ''
  try {
    await invoke('capture_now')
  } catch (reason) {
    error.value = String(reason)
  }
}
</script>

<template>
  <main>
    <header>
      <div class="emblem"><ScanLine :size="22" aria-hidden="true" /></div>
      <h1>截图设置</h1>
    </header>
    <section aria-labelledby="shortcut-heading">
      <div class="row">
        <div>
          <h2 id="shortcut-heading"><Keyboard :size="17" aria-hidden="true" /> 全局快捷键</h2>
          <p>在其他应用中也能开始截图。</p>
        </div>
        <label class="switch">
          <input v-model="enabled" type="checkbox" :disabled="pending" aria-label="启用全局截图快捷键">
          <span>{{ enabled ? '开启' : '关闭' }}</span>
        </label>
      </div>
      <button class="recorder" type="button" :disabled="pending || !enabled" :aria-pressed="recording"
        aria-label="录制截图快捷键" @click="toggleRecording" @keydown="recordKey" @blur="recording = false">
        <span v-if="recording">按下新的组合键…</span>
        <template v-else>
          <span class="keycaps"><kbd v-for="key in keys" :key="key">{{ key }}</kbd></span>
          <span class="change">更改</span>
        </template>
      </button>
    </section>
    <p v-if="error" class="feedback error" role="alert">{{ error }}</p>
    <p v-else class="feedback" role="status">{{ status }}</p>
    <footer>
      <button class="secondary" type="button" @click="capture"><Focus :size="16" aria-hidden="true" /> 开始截图</button>
      <button class="primary" type="button" :disabled="pending || recording || !dirty" @click="applyShortcut()">
        保存设置
      </button>
    </footer>
  </main>
</template>

<style>
:root {
  font-family: "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif;
  color: #16243a;
  background: #eff6ff;
  font-synthesis: none;
}
* { box-sizing: border-box; }
body { margin: 0; }
main { max-width: 610px; margin: 0 auto; padding: 28px; }
header { display: flex; align-items: center; gap: 14px; margin-bottom: 22px; }
.emblem { display: grid; place-items: center; width: 44px; height: 44px; color: white; background: #1e40af; border-radius: 12px; }
h1 { margin: 0; font-size: 26px; }
section { padding: 19px; background: #fff; border: 1px solid #c6d8f6; border-radius: 14px; }
.row, footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
h2 { display: flex; align-items: center; gap: 7px; margin: 0; font-size: 16px; }
p { margin: 6px 0 0; color: #465778; font-size: 14px; line-height: 1.5; }
.switch { display: inline-flex; align-items: center; gap: 5px; min-height: 44px; white-space: nowrap; cursor: pointer; font-size: 14px; }
.switch input { accent-color: #1e40af; width: 18px; height: 18px; }
button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 44px; padding: 0 14px; border: 1px solid #b2c6e9; border-radius: 8px; font: inherit; font-size: 14px; cursor: pointer; }
button:disabled { cursor: default; opacity: .57; }
button:focus-visible, input:focus-visible { outline: 2px solid #1e40af; outline-offset: 3px; }
.recorder { width: 100%; margin-top: 16px; justify-content: space-between; background: #f4f7fe; color: #233d70; }
.keycaps { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
kbd { border: 1px solid #c3d1e9; border-bottom-width: 2px; border-radius: 5px; padding: 2px 7px; background: #fff; font: inherit; font-size: 13px; }
.change { font-weight: 600; margin-left: auto; }
.feedback { min-height: 22px; margin: 10px 0; overflow-wrap: anywhere; }
.error { color: #981f24; }
.secondary { background: white; color: #233d70; }
.primary { color: white; background: #1e40af; border-color: #1e40af; }
button:not(:disabled):hover { box-shadow: 0 0 0 1px #1e40af; }
</style>

