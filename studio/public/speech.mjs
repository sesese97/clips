import { env, pipeline } from './transformers.mjs'
env.allowLocalModels = false
env.backends.onnx.wasm.numThreads = 1
env.backends.onnx.wasm.wasmPaths = new URL('./', self.location.href).href
env.useBrowserCache = true
let asr
self.onmessage = async ({ data }) => {
  try {
    if (!asr)
      asr = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-base_timestamped', {
        device: 'wasm',
        dtype: 'q8',
        progress_callback: (x) => {
          if (x.status === 'progress')
            self.postMessage({ stage: 'Cargando Whisper · ' + Math.round(x.progress) + ' %' })
        },
      })
    if (data.init) {
      self.postMessage({ ready: true })
      return
    }
    const result = await asr(data.pcm, {
      ...(data.lang !== 'auto' ? { language: data.lang === 'en' ? 'english' : 'spanish' } : {}),
      task: 'transcribe',
      return_timestamps: 'word',
      chunk_length_s: 28,
      stride_length_s: 4,
      do_sample: false,
    })
    self.postMessage({
      words: (result.chunks || []).map((c) => [c.timestamp[0], c.timestamp[1], c.text.trim(), 1]),
    })
  } catch {
    self.postMessage({
      error:
        'Whisper no pudo procesar el audio. Revisa la conexión para descargar el modelo o prueba con un tramo más corto.',
    })
  }
}
