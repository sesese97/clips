import { clamp, round, total } from './engine.mjs'

export function cropRects(sw, sh, w, h, layout, zones) {
  if (layout === 'fit') {
    const ratio = Math.min(w / sw, h / sh)
    return [[0, 0, sw, sh, (w - sw * ratio) / 2, (h - sh * ratio) / 2, sw * ratio, sh * ratio]]
  }
  const part = layout === 'pack' ? 0.4 : 0.5
  const pieces =
    layout === 'single'
      ? [[0, 0, w, h]]
      : w > h
        ? [
            [0, 0, w * part, h],
            [w * part, 0, w * (1 - part), h],
          ]
        : [
            [0, 0, w, h * part],
            [0, h * part, w, h * (1 - part)],
          ]
  return pieces.map(([x, y, W, H], i) => {
    const z = zones[i],
      scale = Math.min(sw / W, sh / H) / Math.max(1, z.z)
    const cw = W * scale,
      ch = H * scale
    return [
      clamp(z.x * sw - cw / 2, 0, sw - cw),
      clamp(z.y * sh - ch / 2, 0, sh - ch),
      cw,
      ch,
      x,
      y,
      W,
      H,
    ]
  })
}
export function trimAt(spans, index, edge, seconds, duration) {
  const current = spans[index],
    budget = round(180 - total(spans) + current.b - current.a)
  const t = round(clamp(seconds, 0, duration)),
    keep = round(Math.min(current.b - current.a, budget, duration))
  let { a, b } = current
  if (edge === 'a') {
    if (t > duration - 0.099) return { error: 'El inicio debe dejar al menos una décima de segundo.' }
    a = t
    if (b - a < 0.099 || b - a > budget + 0.0001) b = round(Math.min(duration, a + keep))
  } else {
    if (t < 0.099) return { error: 'Elige un punto posterior al inicio del video.' }
    b = t
    if (b <= a + 0.099)
      return { error: 'El final debe ir después del inicio. Usa Fijar inicio para mover el tramo.' }
    else if (b - a > budget + 0.0001)
      return {
        error: 'Este final supera el límite de 3 minutos. Acerca el inicio o recorta otro tramo.',
      }
  }
  const parts = spans.map((s, i) => (i === index ? { a, b } : s))
  return { parts, a, b, moved: edge === 'a' ? b !== current.b : a !== current.a }
}
export function splitAt(spans, index, seconds) {
  const current = spans[index],
    t = round(seconds)
  if (!current || t <= current.a + 0.099 || t >= current.b - 0.099) return null
  return [
    ...spans.slice(0, index),
    { a: current.a, b: t },
    { a: t, b: current.b },
    ...spans.slice(index + 1),
  ]
}
// Ignore samples from the old position until the player finishes a seek.
export function seekState(pending, at, playing, now) {
  if (!pending) return 'ready'
  const elapsed = (now - pending.when) / 1000
  const delta = at - pending.time
  if (!pending.play) {
    if (playing && elapsed < 0.45) return 'wait'
    if (!playing && Math.abs(delta) < 0.15) return 'keep'
    if (!playing && elapsed < 1.2) return 'wait'
    return 'ready'
  }
  if (playing && delta >= -0.2 && delta <= Math.min(1.7, elapsed + 0.35)) return 'ready'
  if (elapsed < 10) return 'wait'
  return 'timeout'
}
export function isInside(span, t) {
  return t >= span.a - 0.0001 && t < span.b - 0.0001
}
export function currentRange(spans, i, pos) {
  return isInside(spans[i], pos) ? i : spans.findIndex((s) => isInside(s, pos))
}
export function boundedCursor(spans, index, pos) {
  const i = currentRange(spans, index, pos)
  return i >= 0 ? [i, pos] : [index, spans[index].a]
}
