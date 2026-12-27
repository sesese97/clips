import { fromLink, profiles, round, total, clamp } from './engine.mjs'
// Read older links as well as links with framing. Never interpret arbitrary
// source URLs, HTML, local media, or transcript data from the fragment.
export function readRecipe(hash) {
  if (!hash || hash.length > 6000) return null
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  const id = p.get('yt') || p.get('tw') || ''
  if (!(p.has('yt') ? /^[\w-]{11}$/ : /^\d{1,20}$/).test(id)) return null
  const url = p.has('yt')
    ? 'https://www.youtube.com/watch?v=' + id
    : 'https://www.twitch.tv/videos/' + id
  const parts = (p.get('cuts') || '').split(',').map((x) => x.split('-').map(Number))
  if (
    !fromLink(url) ||
    !parts.length ||
    parts.length > 60 ||
    parts.some(
      (v) =>
        v.length !== 2 ||
        !v.every(Number.isFinite) ||
        v[0] < 0 ||
        v[1] >= 86400 ||
        v[1] - v[0] < 0.09999,
    )
  )
    return null
  const spans = parts.map(([a, b]) => ({ a: round(a), b: round(b) }))
  if (total(spans) > 180) return null
  const mode = Object.hasOwn(profiles, p.get('mode')) ? p.get('mode') : null
  const recipe = {
    url,
    parts: spans,
    mode,
    duration: clamp(Number(p.get('dur')) || 0, 0, 86400),
    title: (p.get('title') || '').slice(0, 90),
  }
  try {
    const v = JSON.parse(p.get('design') || 'null')
    if (
      !v ||
      !['fit', 'pack', 'single', 'pod'].includes(v.layout) ||
      !['9:16', '16:9', '1:1'].includes(v.aspect)
    )
      return recipe
    if (!Array.isArray(v.zones) || v.zones.length !== (['pod', 'pack'].includes(v.layout) ? 2 : 1))
      return recipe
    const zones = v.zones.map(({ x, y, z }) => {
      if (![x, y, z].every(Number.isFinite)) throw Error()
      return { x: clamp(x, 0, 1), y: clamp(y, 0, 1), z: clamp(z, 1, 5) }
    })
    const safe = (n, a, b, def) => (Number.isFinite(n) ? clamp(n, a, b) : def)
    recipe.design = {
      layout: v.layout,
      zones,
      aspect: v.aspect,
      quality: v.quality === 1080 ? 1080 : 720,
      style: ['line', 'stamp', 'glass', 'broadcast'].includes(v.style) ? v.style : 'broadcast',
      titleA: safe(v.titleA, 0, total(spans) - 0.1, 0),
      titleDur: safe(v.titleDur, 0.1, 180, 4),
      titleY: safe(v.titleY, 0.08, 0.92, 0.14),
      cap: ['pop', 'white', 'none'].includes(v.cap) ? v.cap : 'pop',
      capY: safe(v.capY, 0.15, 0.9, 0.75),
    }
  } catch {}
  return recipe
}
