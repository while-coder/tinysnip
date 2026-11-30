import { copyFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const output = new URL('../public/ocr/ort/', import.meta.url)
mkdirSync(output, { recursive: true })

// PaddleOCR.js 0.4.2 embeds the ONNX Runtime Web 1.24.3 JSEP loader in its worker.
for (const name of ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']) {
  copyFileSync(require.resolve(`onnxruntime-web/${name}`), new URL(name, output))
}
