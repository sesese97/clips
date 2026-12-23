// Isolated content script enabled on one ClipSese host only.
const answer = (message) =>
  window.postMessage({ channel: 'clipsese-reader-result', ...message }, location.origin)
window.addEventListener('message', async (e) => {
  if (e.source !== window || e.origin !== location.origin || e.data?.channel !== 'clipsese-reader')
    return
  const { kind, id, nonce } = e.data
  if (kind === 'check') {
    answer({ kind: 'ready', nonce })
    return
  }
  if (kind !== 'transcript' || !/^[\w-]{11}$/.test(id) || typeof nonce !== 'string') return
  try {
    const result = await chrome.runtime.sendMessage({ id })
    answer({ kind: 'result', id, nonce, rows: result?.rows || [], message: result?.message || '' })
  } catch {
    answer({
      kind: 'result',
      id,
      nonce,
      message: 'Abre el estudio en una pestaña nueva para conectar el lector.',
    })
  }
})
