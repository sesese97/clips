import { round } from './engine.mjs'
export function panelWords(rows, duration) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 18000) return []
  const groups = []
  let count = 0
  for (const { a, text } of rows) {
    if (!Number.isFinite(a) || a < 0 || a >= (duration || 86400) || typeof text !== 'string') continue
    const part = text.trim().slice(0, 700)
    if (!part) continue
    if (groups.length && a < groups.at(-1).a) return []
    if (groups.length && a === groups.at(-1).a) groups.at(-1).text += ' ' + part
    else groups.push({ a, text: part })
    count += part.length
    if (count > 2000000) return []
  }
  return groups.flatMap(({ a, text }, i) => {
    const tokens = text.split(/\s+/)
    const end = Math.min(
      duration || 86400,
      groups[i + 1]?.a ?? Infinity,
      a + Math.min(12, Math.max(1.5, tokens.length * 0.58)),
    )
    const d = (end - a) / tokens.length
    return tokens
      .map((text, j) => [round(a + d * j), round(a + d * (j + 1)), text, 1])
      .filter((t) => t[1] > t[0])
  })
}
export function askReader(kind, id, signal) {
  return new Promise((resolve) => {
    if (!window.crypto?.randomUUID || signal.aborted) return resolve(null)
    const nonce = window.crypto.randomUUID()
    function receive(e) {
      if (
        e.source !== window ||
        e.origin !== location.origin ||
        e.data?.channel !== 'clipsese-reader-result' ||
        e.data?.nonce !== nonce
      )
        return
      if (
        (kind === 'check' && e.data.kind === 'ready') ||
        (kind === 'transcript' && e.data.id === id && e.data.kind === 'result')
      )
        end(e.data)
    }
    function abort() {
      end(null)
    }
    function end(data) {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      window.removeEventListener('message', receive)
      resolve(data)
    }
    const timer = setTimeout(abort, kind === 'check' ? 650 : 31000)
    signal.addEventListener('abort', abort, { once: true })
    window.addEventListener('message', receive)
    window.postMessage({ channel: 'clipsese-reader', nonce, kind, id }, location.origin)
  })
}
