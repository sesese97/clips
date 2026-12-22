import { norm, round, clamp, total, subtract, matchLines } from './engine.mjs'

// Keep timestamps when a corrected name still contains the original number of tokens.
// Subtitles without per-word timings can only provide an approximation.
export function tokensFor(w) {
  const parts = w[2].trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return []
  const step = (w[1] - w[0]) / parts.length
  return parts.map((text, i) => {
    const stamps = w[7]?.length === parts.length ? w[7][i] : null
    return {
      text,
      a: stamps?.[0] ?? round(w[0] + i * step),
      b: stamps?.[1] ?? round(w[0] + (i + 1) * step),
      name: w[4],
      kind: w[5],
      raw: w[6],
    }
  })
}

export function retainEdits(edits, range) {
  const out = []
  for (const e of edits) {
    if (e.a >= range.b || e.b <= range.a) {
      out.push(e)
      continue
    }
    const tokens = tokensFor([e.a, e.b, e.text])
    for (const keep of [(t) => t.b <= range.a, (t) => t.a >= range.b]) {
      const group = tokens.filter(keep)
      if (group.length)
        out.push({ a: group[0].a, b: group.at(-1).b, text: group.map((t) => t.text).join(' ') })
    }
  }
  return out
}
export function captionWords(words) {
  return words.flatMap((w) => (w[4] ? tokensFor(w).map((t) => [t.a, t.b, t.text, w[3]]) : [w]))
}
export function applyEdits(words, edits, dict) {
  if (!edits.length) return words
  const modified = edits.slice().sort((x, y) => x.a - y.a)
  const kept = words.filter((w) => !modified.some((e) => w[0] < e.b - 0.0001 && w[1] > e.a + 0.0001))
  for (const { a, b, text } of modified) {
    if (!text.trim()) continue
    const parts = tokensFor([a, b, text])
    kept.push(...dict(parts.map((w) => [w.a, w.b, w.text, 1])))
  }
  return kept.sort((x, y) => x[0] - y[0])
}
export const categories = [
  'Jugador',
  'Carta',
  'Equipo',
  'Reacción',
  'Fantasy',
  'Consejo',
  'Pregunta',
  'Debate',
  'Noticias',
]
export function transcriptIndex(lines) {
  const counts = Object.fromEntries(categories.map((c) => [c, 0])),
    names = { Jugador: new Map(), Equipo: new Map() }
  const rows = lines.map((l, i) => {
    const tokens = l.words.flatMap(tokensFor)
    const groups = new Set(l.tags)
    for (const w of l.words) {
      const type =
        w[5] === 'team' ? 'Equipo' : w[5] === 'player' || w[5] === 'custom' ? 'Jugador' : null
      if (type && w[4]) {
        groups.add(type)
        const map = names[type]
        map.set(w[4], (map.get(w[4]) || 0) + 1)
      }
    }
    for (const cat of groups) if (cat in counts) counts[cat]++
    return { ...l, tokens, i, groups }
  })
  return {
    counts,
    rows,
    names: Object.fromEntries(
      Object.entries(names).map(([k, v]) => [
        k,
        Array.from(v).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
      ]),
    ),
  }
}
export function findRows(rows, filter, query, dict) {
  const pool = filter ? rows.filter((r) => r.groups.has(filter)) : rows
  return norm(query) ? matchLines(pool, query, dict) : pool
}
export function selectionRange(first, last, duration) {
  if (!first || !last || !duration) return null
  const a = round(Math.min(first.a, last.a)),
    b = round(Math.max(first.b, last.b))
  return {
    a: round(clamp(Math.min(a, duration - 0.1), 0, duration)),
    b: round(clamp(Math.max(b, a + 0.1), 0, duration)),
  }
}
export function editRanges(spans, pieces, how, duration) {
  if (
    !pieces.length ||
    pieces.some(
      (x) => x.a < 0 || x.b > duration + 0.01 || x.b - x.a < 0.099 || !Number.isFinite(x.a + x.b),
    )
  )
    return { error: 'La selección queda fuera de la grabación.' }
  if (how === 'remove' && !spans.some((s) => pieces.some((x) => x.b > s.a && x.a < s.b)))
    return { error: 'Ese fragmento no está en el montaje. Usa Crear clip o Añadir.' }
  const parts =
    how === 'remove' ? subtract(spans, pieces) : how === 'append' ? [...spans, ...pieces] : pieces
  if (!parts.length) return { error: 'Este corte vaciaría el montaje. Conserva una parte del clip.' }
  if (parts.length > 60 || total(parts) > 180)
    return { error: 'El montaje supera 3 minutos o 60 tramos. Elige una parte más corta.' }
  return { parts, index: how === 'append' ? spans.length : 0 }
}

export function previewOf(rows, range) {
  if (!range) return { text: '', count: 0 }
  let words = [],
    count = 0
  for (const row of rows) {
    if (row.a >= range.b) break
    if (row.b <= range.a) continue
    const hits = row.tokens.filter((t) => t.a < range.b && t.b > range.a)
    count += hits.length
    if (words.length < 18) words.push(...hits.map((x) => x.text))
  }
  return { text: words.slice(0, 18).join(' ') + (count > 18 ? '…' : ''), count }
}
