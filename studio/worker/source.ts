const unescape = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
async function get(url: string, ms = 6500) {
  let res = await fetch(url, {
    headers: { 'Accept-Language': 'es-MX,es;q=0.9,en;q=0.7' },
    signal: AbortSignal.timeout(ms),
    redirect: 'error',
  })
  if (!res.ok) throw new Error('No disponible')
  return res
}
function playerJson(text: string) {
  const pos = /ytInitialPlayerResponse\s*=\s*/.exec(text)
  if (!pos) return null
  let start = pos.index + pos[0].length,
    depth = 0,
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
    if (c === '}' && --depth === 0) return JSON.parse(text.slice(start, i + 1))
  }
}
export async function readSource(body: any) {
  const { id, type, lang } = body
  if (typeof id !== 'string' || !['es', 'en', 'auto'].includes(lang)) return {}
  if (type === 'Twitch' && /^\d{1,20}$/.test(id)) {
    let title = 'VOD de Twitch',
      duration = 0
    try {
      const text = await (await get('https://www.twitch.tv/videos/' + id)).text()
      title = unescape(text.match(/<meta property="og:title" content="([^"]+)"/)?.[1] || title)
      duration = Number(
        text.match(/<meta content="(\d+)" property="og:video:duration"/)?.[1] ||
          text.match(/"duration":"PT(\d+)S"/)?.[1] ||
          0,
      )
    } catch {}
    return { title, duration, words: [] }
  }
  if (type !== 'YouTube' || !/^[\w-]{11}$/.test(id)) return {}
  let title = 'Video de YouTube',
    duration = 0,
    words: any[] = []
  try {
    const url = 'https://www.youtube.com/watch?v=' + id
    const html = await (await get(url)).text()
    const info = playerJson(html)
    title = info?.videoDetails?.title || title
    duration = Number(info?.videoDetails?.lengthSeconds || 0)
    const tracks = info?.captions?.playerCaptionsTracklistRenderer?.captionTracks || []
    const track =
      tracks.find((t: any) => t.languageCode?.startsWith(lang === 'auto' ? 'es' : lang)) ||
      (lang === 'auto' ? tracks[0] : null)
    if (track) {
      const link = new URL(track.baseUrl)
      if (
        link.protocol === 'https:' &&
        link.hostname === 'www.youtube.com' &&
        link.pathname === '/api/timedtext' &&
        link.searchParams.get('v') === id
      ) {
        link.searchParams.set('fmt', 'json3')
        const data: any = await (await get(link.toString())).json()
        for (const row of data.events || []) {
          if (words.length > 120000) break
          const a = row.tStartMs / 1000,
            parts = row.segs || []
          for (let i = 0; i < parts.length; i++) {
            const text = parts[i].utf8?.trim()
            if (!text) continue
            const start = a + (parts[i].tOffsetMs || 0) / 1000,
              stop = a + (parts[i + 1]?.tOffsetMs ?? row.dDurationMs ?? 2000) / 1000
            const tokens = text.split(/\s+/)
            tokens.forEach((v: string, j: number) => {
              const t = start + ((stop - start) * j) / tokens.length
              if (words.length) words[words.length - 1][1] = Math.min(words.at(-1)[1], t)
              words.push([
                t,
                Math.min(t + 1.35, start + ((stop - start) * (j + 1)) / tokens.length),
                v,
                1,
              ])
            })
          }
        }
      }
    }
  } catch {}
  return { title, duration, words: words.filter((w) => w[1] > w[0]) }
}
