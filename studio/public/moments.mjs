import { env, pipeline } from './transformers.mjs'
env.allowLocalModels = false
env.useBrowserCache = true
env.backends.onnx.wasm.numThreads = 1
env.backends.onnx.wasm.wasmPaths = new URL('./', self.location.href).href
const report = (progress) => self.postMessage({ progress })
const dot = (v, u) => v.reduce((s, x, i) => s + x * u[i], 0)
self.onmessage = async ({ data: { probes, filler, sentences } }) => {
  try {
    const loaded = {}
    let prev = 0
    const embed = await pipeline('feature-extraction', 'Xenova/multilingual-e5-small', {
      device: 'wasm',
      dtype: 'q8',
      progress_callback: (event) => {
        if (event.status === 'progress') {
          loaded[event.file] = event.loaded || 0
          const mb = Math.floor(Object.values(loaded).reduce((s, n) => s + n, 0) / 1e6)
          if (mb > prev) {
            prev = mb
            report('Cargando modelo de IA · ' + mb + ' MB')
          }
        }
      },
    })
    report('Comparando temas y reacciones…')
    const vectors = async (list) => {
      const r = await embed(
        list.map((x) => 'query: ' + x),
        { pooling: 'mean', normalize: true },
      )
      const rows = r.tolist()
      r.dispose?.()
      return rows
    }
    const bases = await vectors([...probes, ...filler])
    const results = []
    for (let i = 0; i < sentences.length; i += 6) {
      const matrix = await vectors(sentences.slice(i, i + 6))
      for (const v of matrix) results.push(bases.map((q) => dot(v, q)))
      report('Analizando fragmentos · ' + results.length + ' de ' + sentences.length)
    }
    self.postMessage({ results })
  } catch {
    self.postMessage({
      error:
        'No se pudo cargar o ejecutar la IA en este navegador. Comprueba tu conexión y la memoria disponible. Puedes seguir con la detección rápida.',
    })
  }
}
