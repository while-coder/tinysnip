import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const unusedOcrRuntime = '\0tinysnip-unused-ocr-runtime'

export default defineConfig({
  plugins: [vue(), {
    name: 'paddleocr-worker-only',
    enforce: 'pre',
    // The prebuilt worker has its own OpenCV and ORT. Skip the SDK's unused
    // main-thread runtimes so OpenCV cannot evaluate JS in the Tauri page.
    resolveId(source, importer) {
      if (importer?.split('?')[0].endsWith('/@paddleocr/paddleocr-js/dist/index.mjs') &&
          (source === '@techstark/opencv-js' || source === 'onnxruntime-web')) return unusedOcrRuntime
    },
    load(id) {
      if (id === unusedOcrRuntime) return 'export default null'
    },
  }],
  // The SDK resolves its prebuilt worker relative to its own module URL.
  optimizeDeps: {
    exclude: ['@paddleocr/paddleocr-js'],
    include: ['@paddleocr/paddleocr-js > clipper-lib'],
  },
  clearScreen: false,
})
