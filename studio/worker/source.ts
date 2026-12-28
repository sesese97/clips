type Word = [number, number, string, number]
const time = (value: number) => Math.round(1000 * value) / 1000
function unescape(s: string) {
  return String(s)
    .replace(/&#(x[\da-f]+|\d+);/gi, (_, n) => {
      const p = Number.parseInt(n.replace(/^x/i, ''), /^x/i.test(n) ? 16 : 10)
      return p > 0 && p <= 0x10ffff ? String.fromCodePoint(p) : ''
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
}
type Cue = { a: number; b: number; text: string }
export function cuesToWords(cues: Cue[], duration = 0) {
  const out: Word[] = []
  const ordered = cues
    .filter(
      (c) =>
        c.text.trim() && Number.isFinite(c.a) && c.a >= 0 && c.a < (duration || 86400) && c.a < 86400,
    )
    .sort((x, y) => x.a - y.a)
  for (let i = 0; i < ordered.length && out.length < 120000; i++) {
    const { a, b, text } = ordered[i]
    if (i > 0 && a === ordered[i - 1].a && text === ordered[i - 1].text) continue
    let next = i + 1
    while (next < ordered.length && ordered[next].a <= a) next++
    const words = unescape(text.replace(/<[^>]{1,180}>/g, ' '))
      .trim()
      .split(/\s+/)
      .filter(Boolean)
    if (!words.length) continue
    const end = Math.min(
      duration || 86400,
      ordered[next]?.a ?? Infinity,
      Number.isFinite(b) && b > a ? b : a + Math.min(5, Math.max(0.4, words.length * 0.45)),
    )
    if (end <= a) continue
    const step = (end - a) / words.length
    words.forEach((w, j) => {
      const start = time(a + j * step),
        stop = time(Math.min(end, start + Math.min(step, 1.35)))
      if (stop > start) out.push([start, stop, w, 1])
    })
  }
  return out
}
const stamp = (s: string) =>
  s
    .replace(',', '.')
    .split(':')
    .reduce((n, t) => n * 60 + Number(t), 0)
export function decodeTrack(content: string, duration = 0) {
  const s = content.trim()
  if (!s || s.length > 12000000) return []
  const rows: Cue[] = []
  if (s[0] === '{') {
    let data
    try {
      data = JSON.parse(s)
    } catch {
      return []
    }
    for (const row of data.events || []) {
      const start = +row.tStartMs
      if (!Number.isFinite(start) || !Array.isArray(row.segs)) continue
      const segments: { offset: number; text: string }[] = []
      for (const part of row.segs) {
        if (typeof part.utf8 !== 'string' || !part.utf8.trim()) continue
        const offset = Number(part.tOffsetMs ?? segments.at(-1)?.offset ?? 0)
        if (segments.at(-1)?.offset === offset)
          segments[segments.length - 1].text += ' ' + part.utf8.trim()
        else segments.push({ offset, text: part.utf8 })
      }
      segments.forEach((item, i) =>
        rows.push({
          a: (start + item.offset) / 1000,
          b: (start + (segments[i + 1]?.offset ?? Number(row.dDurationMs))) / 1000,
          text: item.text,
        }),
      )
    }
  } else if (s.startsWith('<')) {
    for (const m of s.matchAll(/<(text|p)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
      const legacy = m[1] === 'text',
        a =
          Number(m[2].match(legacy ? /\bstart=["']([\d.]+)/ : /\bt=["'](\d+)/)?.[1]) /
          (legacy ? 1 : 1000)
      const len =
        Number(m[2].match(legacy ? /\bdur=["']([\d.]+)/ : /\bd=["'](\d+)/)?.[1]) / (legacy ? 1 : 1000)
      rows.push({ a, b: a + len, text: m[3] })
    }
  } else {
    for (const block of s.replace(/\r/g, '').split(/\n\s*\n/)) {
      const m = block.match(/([\d:.,]+)\s*-->\s*([\d:.,]+)[^\n]*\n([\s\S]+)/)
      if (m) rows.push({ a: stamp(m[1]), b: stamp(m[2]), text: m[3] })
    }
  }
  return cuesToWords(rows, duration)
}
export function objectAfter(text: string, start: number) {
  if (text[start] !== '{') return null
  let depth = 0,
    quoted = false
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (quoted && c === '\\') {
      i++
      continue
    }
    if (c === '"') quoted = !quoted
    if (quoted) continue
    if (c === '{') depth++
    if (c === '}' && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1))
      } catch {
        return null
      }
    }
  }
  return null
}
function playerJson(text: string) {
  const pos = /ytInitialPlayerResponse\s*=\s*/.exec(text)
  return pos ? objectAfter(text, pos.index + pos[0].length) : null
}
export function inlineTranscript(html: string, duration = 0) {
  const cues: Cue[] = []
  for (const m of html.matchAll(
    /"(?:transcriptSegmentRenderer|transcriptSegmentViewModel)"\s*:\s*(?=\{)/g,
  )) {
    const item = objectAfter(html, m.index! + m[0].length)
    const value = item?.snippet || item?.content
    const text = value?.runs?.map((t: any) => t.text).join('') || value?.simpleText || value?.content
    if (text) cues.push({ a: Number(item.startMs) / 1000, b: Number(item.endMs) / 1000, text })
  }
  return cuesToWords(cues, duration)
}
export function sortedTracks(tracks: any[], lang: string) {
  const preference = lang === 'en' ? ['en', 'es'] : ['es', 'en']
  const rank = (t: any) => {
    const ix = preference.indexOf(t.languageCode?.toLowerCase().split('-')[0])
    return (ix === -1 ? 4 : ix * 2) + (t.kind === 'asr' ? 1 : 0)
  }
  return tracks
    .filter((t) => t?.baseUrl && typeof t.languageCode === 'string' && (lang === 'auto' || rank(t) < 4))
    .sort((a, b) => rank(a) - rank(b))
}
export function safeTrack(src: string, id: string) {
  try {
    const link = new URL(src)
    if (
      link.origin === 'https://www.youtube.com' &&
      !link.username &&
      !link.password &&
      link.pathname === '/api/timedtext' &&
      link.searchParams.get('v') === id
    )
      return link
  } catch {}
  return null
}
async function get(url: string, ms = 8000) {
  const res = await fetch(url, {
    headers: { 'Accept-Language': 'es-MX,es;q=0.9,en;q=0.7' },
    signal: AbortSignal.timeout(ms),
    redirect: 'error',
  })
  if (!res.ok) throw Error('status-' + res.status)
  return res.text()
}
// Only an explicitly supplied progressive MP4 can be a candidate. The browser
// must independently verify ranges, picture, audio and duration before use.
// No credentials, DASH, player scripts, separated tracks or protected formats.
export function publicVideo(info: any, id: string, lang: string) {
  if (
    info?.videoDetails?.videoId !== id ||
    info?.playabilityStatus?.status !== 'OK' ||
    info.videoDetails.isPrivate ||
    info.videoDetails.isLive
  )
    return undefined
  const rows = info?.streamingData?.formats
  if (!Array.isArray(rows)) return undefined
  const candidates = rows.filter((f: any) => {
    if (
      !f?.url ||
      typeof f.url !== 'string' ||
      f.url.length > 8192 ||
      f.cipher ||
      f.signatureCipher ||
      f.drmFamilies ||
      f.drmTrackType ||
      !/^video\/mp4\b/.test(f.mimeType || '') ||
      !/avc1/i.test(f.mimeType) ||
      !/mp4a/i.test(f.mimeType) ||
      !f.height
    )
      return false
    if (f.audioTrack && !f.audioTrack.audioIsDefault && !f.audioTrack.id?.startsWith(lang)) return false
    try {
      const u = new URL(f.url)
      return (
        u.protocol === 'https:' &&
        !u.username &&
        !u.password &&
        !u.port &&
        !u.hash &&
        u.hostname.endsWith('.googlevideo.com') &&
        u.pathname === '/videoplayback'
      )
    } catch {
      return false
    }
  })
  return candidates.sort((a: any, b: any) => b.height - a.height)[0]?.url
}
export async function readSource(body: any) {
  const { id, type, lang } = body
  if (typeof id !== 'string' || !['es', 'en', 'auto'].includes(lang)) return {}
  if (type === 'Twitch' && /^\d{1,20}$/.test(id)) {
    let title = 'VOD de Twitch',
      duration = 0
    try {
      const text = await get('https://www.twitch.tv/videos/' + id)
      title = unescape(text.match(/<meta property="og:title" content="([^"]+)"/)?.[1] || title)
      duration = Number(
        text.match(/<meta content="(\d+)" property="og:video:duration"/)?.[1] ||
          text.match(/"duration":"PT(\d+)S"/)?.[1] ||
          0,
      )
    } catch {}
    return { title, duration, words: [], status: 'audio' }
  }
  if (type !== 'YouTube' || !/^[\w-]{11}$/.test(id)) return {}
  let media: string | undefined
  let title = 'Video de YouTube',
    duration = 0,
    status = 'unavailable'
  try {
    const html = await get('https://www.youtube.com/watch?v=' + id)
    const info = playerJson(html)
    media = publicVideo(info, id, lang)
    title = info?.videoDetails?.title || title
    duration = Number(info?.videoDetails?.lengthSeconds || 0)
    const tracks = sortedTracks(
      info?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [],
      lang,
    )
    const embedded = inlineTranscript(html, duration)
    if (embedded.length) return { title, duration, media, words: embedded, status: 'panel' }
    status = tracks.length ? 'empty' : 'unavailable'
    const seen = new Set<string>()
    for (const track of tracks.slice(0, 3)) {
      const url = safeTrack(track.baseUrl, id)
      if (!url || seen.has(url.href)) continue
      seen.add(url.href)
      const json = new URL(url.href)
      json.searchParams.set('fmt', 'json3')
      // The original track can be XML or WebVTT. Do not discard it when JSON is unavailable.
      for (const path of new Set([json.href, url.href])) {
        try {
          const text = await get(path, 5800)
          const words = decodeTrack(text, duration)
          if (words.length)
            return {
              title,
              media,
              duration,
              words,
              status: 'captions',
              language: track.languageCode,
              automatic: track.kind === 'asr',
            }
          if (!text.trim() && tracks.length > 1) break
        } catch (error) {
          if (/status-(401|403|429)/.test(String(error))) throw error
        }
      }
    }
  } catch (error) {
    if (/status-429/.test(String(error))) status = 'rate'
    else if (/status-(401|403)/.test(String(error))) status = 'restricted'
  }
  return { title, duration, media, words: [], status }
}
