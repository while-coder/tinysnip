import type { PaddleOCR } from '@paddleocr/paddleocr-js'

let engine: ReturnType<typeof PaddleOCR.create> | undefined
const DETECTION_PIXEL_BUDGET = 2_250_000

async function initializeEngine() {
  const { PaddleOCR } = await import('@paddleocr/paddleocr-js')
  const assets = new URL('/ocr/', window.location.href)
  const instance = await PaddleOCR.create({
    worker: true,
    initialize: false,
    textDetectionModelName: 'PP-OCRv6_small_det',
    textDetectionModelAsset: { url: new URL('PP-OCRv6_small_det.tar', assets).href },
    textRecognitionModelName: 'PP-OCRv6_small_rec',
    textRecognitionModelAsset: { url: new URL('PP-OCRv6_small_rec.tar', assets).href },
    ortOptions: { backend: 'wasm', numThreads: 1, wasmPaths: new URL('ort/', assets).href },
  })
  try {
    await instance.initialize()
    return instance
  } catch (error) {
    void instance.dispose()
    throw error
  }
}

function getEngine() {
  return engine ??= initializeEngine().catch((error: unknown) => {
    engine = undefined
    throw error
  })
}

export function preloadOcr() {
  // A later click retries initialization and reports failures in the overlay.
  void getEngine().catch(() => {})
}

export async function recognizeText(image: ImageData): Promise<string> {
  const { width, height } = image
  const scale = Math.sqrt(DETECTION_PIXEL_BUDGET / (width * height))
  // Only resize the detector input. PaddleOCR recognizes each line from the original crop.
  const params = scale < 1
    ? { textDetMaxSideLimit: Math.round(Math.max(width, height) * scale) }
    : undefined
  const [result] = await (await getEngine()).predict(image, params)
  return result?.items.map(({ text }) => text.trim()).filter(Boolean).join('\n') ?? ''
}
