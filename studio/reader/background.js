// Only look at a new watch tab opened by this request. No browsing history or persistent data.
const studioOrigin = '__STUDIO_ORIGIN__'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let running = false
chrome.runtime.onMessage.addListener((request, sender, reply) => {
  if (
    !sender.tab ||
    sender.frameId !== 0 ||
    new URL(sender.url).origin !== studioOrigin ||
    !/^[\w-]{11}$/.test(request.id)
  )
    return
  if (running) {
    reply({ message: 'Ya se está leyendo un video. Espera un momento.' })
    return
  }
  running = true
  read(request.id, sender.tab.id)
    .then(reply)
    .catch(() =>
      reply({ message: 'No se pudo abrir el panel de YouTube. Prueba la transcripción del audio.' }),
    )
    .finally(() => {
      running = false
    })
  return true
})
async function read(id, studio) {
  const target = 'https://www.youtube.com/watch?v=' + id
  const tab = await chrome.tabs.create({ url: target, active: true, openerTabId: studio })
  const valid = (url) => {
    try {
      const u = new URL(url)
      return (
        u.origin === 'https://www.youtube.com' &&
        u.pathname === '/watch' &&
        u.searchParams.get('v') === id
      )
    } catch {
      return false
    }
  }
  let match = false
  for (let i = 0; i < 35; i++) {
    await sleep(300)
    const current = await chrome.tabs.get(tab.id)
    if (valid(current.url)) {
      match = true
      if (current.status === 'complete' || i >= 10) break
    } else if (current.status === 'complete' && i > 4) break
  }
  if (!match) return { message: 'La página de YouTube no está disponible para el lector.' }
  const result = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: collectTranscript,
    args: [id],
  })
  const out = result[0]?.result || { message: 'No se encontró una transcripción legible.' }
  if (out.rows?.length) {
    const current = await chrome.tabs.get(tab.id)
    if (current.active && valid(current.url))
      await chrome.tabs.update(studio, { active: true }).catch(() => {})
  }
  return out
}
// Runs in an isolated world. Read only subtitle lines and their displayed timestamps.
async function collectTranscript(id) {
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const matches = () =>
    location.origin === 'https://www.youtube.com' &&
    location.pathname === '/watch' &&
    new URL(location.href).searchParams.get('v') === id
  const query = (s) => document.querySelector(s)
  const label = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim().toLowerCase()
  let expanded = false,
    requested = false,
    stable = 0,
    best = []
  for (let i = 0; i < 42; i++) {
    if (!matches()) return { message: 'Cambió el video. Abre el enlace correcto.' }
    if (
      query(
        'form[action*="sorry"],iframe[src*="recaptcha"],.ytp-error-content-wrap:not([hidden]) .ytp-error-content-wrap-reason',
      )?.getClientRects().length
    )
      return { message: 'YouTube no ofrece este panel ahora.' }
    const rows = []
    const found = new Set()
    const entries = document.querySelectorAll(
      'ytd-transcript-segment-renderer,yt-transcript-segment-view-model,transcript-segment-view-model,[class*="transcriptSegmentViewModelHost"]',
    )
    for (const el of entries) {
      const raw = el.innerText?.trim() || el.getAttribute?.('aria-label')?.trim() || ''
      const ts =
        el
          .querySelector('.segment-timestamp,[class*="Timestamp"],[class*="timestamp"]')
          ?.textContent?.trim() || raw.match(/^(\d{1,3}:\d\d(?::\d\d)?)(?:\s|$)/)?.[1]
      if (!ts || !/^\d{1,3}:\d\d(?::\d\d)?$/.test(ts)) continue
      const line =
        el.querySelector('.segment-text,[class*="SegmentText"],[class*="segmentText"]')?.textContent ||
        (raw.startsWith(ts) ? raw.slice(ts.length) : raw)
      const text = line.replace(/\s+/g, ' ').trim().slice(0, 700)
      const a = ts.split(':').reduce((v, x) => v * 60 + Number(x), 0)
      const key = a + '|' + text
      if (!text || found.has(key)) continue
      rows.push({ a, text })
      found.add(key)
      if (rows.length >= 18000) break
    }
    if (rows.length) {
      stable = best.length === rows.length ? stable + 1 : 0
      if (rows.length >= best.length) best = rows
      if (stable >= 3) break
    } else if (!requested) {
      const button = Array.from(document.querySelectorAll('button, [role="button"]')).find(
        (el) =>
          /^(mostrar transcripci[oó]n|show transcript|ver transcripci[oó]n|abrir transcripci[oó]n)$/.test(
            label(el),
          ) && el.getClientRects().length,
      )
      if (button) {
        button.click()
        requested = true
      } else if (!expanded) {
        const expand = query(
          'ytd-watch-metadata #description #expand, ytd-text-inline-expander #expand',
        )
        if (expand?.getClientRects().length) {
          expand.click()
          expanded = true
        }
      }
    }
    await delay(350)
  }
  if (best.length && matches()) query('#movie_player video')?.pause()
  return best.length
    ? { rows: best }
    : { message: 'YouTube no mostró frases con tiempo. Puedes transcribir el audio de la pestaña.' }
}
