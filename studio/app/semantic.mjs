import { norm, round, clamp } from './engine.mjs'
// Reference phrases for semantic similarity, not generated captions.
const prompts = {
  pack: [
    [
      'Revelación',
      '¡No lo puedo creer! Miren la carta que acaba de salir. Es una joya, vale muchísimo.',
    ],
    [
      'Carta especial',
      'Salió la firma de un novato, un parche de la camiseta o una edición limitada numerada.',
    ],
    ['Anticipo y reacción', 'La última del sobre. Me están temblando las manos. Vamos a ver quién es.'],
    ['Sorpresa', 'This is an insane pull! A rare rookie card. I cannot believe what we just got.'],
    [
      'Estado de la carta',
      'Me llegó doblada, tiene las esquinas dañadas. ¿Cómo puede venir en esas condiciones?',
    ],
  ],
  nfl: [
    [
      'Decisión de fantasy',
      'A quién pondría como titular y a quién dejaría en la banca esta semana. Mi consejo para tu alineación.',
    ],
    [
      'Oportunidad',
      'Hay que ir por él antes de que se lo lleven de waivers. Va a recibir más pases o acarreos.',
    ],
    [
      'Análisis',
      'La defensiva y las estadísticas del rival explican por qué este jugador puede ganar el partido.',
    ],
    [
      'Cambio importante',
      'La lesión de su compañero cambia su oportunidad en el equipo. Esto afecta los playoffs de fantasy.',
    ],
    [
      'Pronóstico',
      'My bold prediction for this NFL matchup. Start him this week because of the volume and the matchup.',
    ],
  ],
  pod: [
    [
      'Opinión dividida',
      '¿En serio crees que es el mejor? No comparto tu opinión, te voy a decir por qué.',
    ],
    [
      'Pregunta y respuesta',
      'Me preguntan qué haría en esa situación. Esta es mi respuesta y la razón de mi decisión.',
    ],
    ['Anécdota', 'Te voy a contar qué pasó ese día, lo más gracioso fue el final de la historia.'],
    [
      'Giro de la conversación',
      'Esto es lo que nadie está tomando en cuenta. Ese dato me hizo cambiar de opinión.',
    ],
    ['Debate', 'I disagree with you on this one. Let me explain what actually happened in that game.'],
  ],
}
const generic = [
  ['Reacción', '¡Qué locura! Estoy gritando, me emocioné muchísimo, esto es increíble.'],
  ['Cierre', 'Y por eso al final me quedo con esta opción. Esa es mi conclusión.'],
]
const filler = [
  'Hola a todos. ¿Se oye bien el micrófono? Vamos a esperar a que llegue más gente.',
  'Suscríbanse y síganme en mis redes, denle like al video.',
  'Ahorita regreso, déjenme ajustar la cámara y la pantalla.',
]
export function modelInputs(mode, focus) {
  const refs = [...(prompts[mode] || prompts.nfl), ...generic]
  const query = focus.trim().slice(0, 230)
  if (query) refs.unshift(['Tu búsqueda', query])
  return { probes: refs.map((x) => x[1]), labels: refs.map((x) => x[0]), filler, query }
}
export function passagesFor(lines) {
  const chunks = []
  // Keep short responses together without grouping across a long break.
  for (let i = 0; i < lines.length;) {
    let j = i
    while (
      j + 1 < lines.length &&
      j - i < 4 &&
      lines[j + 1].b - lines[i].a <= 12 &&
      lines[j + 1].a - lines[j].b < 1.85
    ) {
      if (lines[j].b - lines[i].a >= 6 && /[.!?]$/.test(lines[j].text)) break
      j++
    }
    const group = lines.slice(i, j + 1)
    chunks.push({
      first: i,
      last: j,
      a: lines[i].a,
      b: lines[j].b,
      text: group
        .map((l) => l.text)
        .join(' ')
        .slice(0, 430),
    })
    i = j + 1
  }
  return chunks
}
export function rankPassages(chunks, similarity, lines, evidence, { duration, target }) {
  const candidates = []
  // Keep the subject explicit when a query refers to a card or to a full name present in the recording.
  const subject = ' ' + norm(evidence.query) + ' '
  const cards =
    /\b(?:cartas?|tarjetas?|cromos?|autograf\w*|parches?|cards?|inserts?|pack opening|prizm)\b/.test(
      subject,
    )
  const mentioned = new Set()
  if (evidence.query)
    for (const line of lines) {
      for (const name of line.names) {
        const key = norm(name)
        if (key.length >= 4 && subject.includes(' ' + key + ' ')) mentioned.add(name)
      }
    }
  for (let i = 0; i < chunks.length; i++) {
    const row = similarity[i]
    if (!row || !row.every(Number.isFinite)) continue
    const c = chunks[i],
      positive = row.slice(0, evidence.labels.length),
      negative = Math.max(...row.slice(evidence.labels.length))
    const scoreBest = Math.max(...positive),
      label = evidence.labels[positive.indexOf(scoreBest)]
    const group = lines.slice(c.first, c.last + 1)
    const isCard = group.some((l) => l.tags.includes('Carta'))
    const isNamed = group.some((l) => l.names.some((n) => mentioned.has(n)))
    const featured = group.filter((l) => l.score > 0).sort((a, b) => b.score - a.score)[0]
    const classic = clamp((featured?.score || 0) / 30, 0, 1)
    const topical = evidence.query ? positive[0] : scoreBest
    const exact =
      evidence.query && (' ' + norm(c.text) + ' ').includes(' ' + norm(evidence.query) + ' ')
    // Cosine similarities are only used to order the results. They are not viral probabilities.
    const score =
      (scoreBest - negative) * 0.48 +
      topical * (evidence.query ? 1.1 : 0.45) +
      classic * 0.055 +
      (exact ? 0.1 : 0)
    if (!exact && negative > scoreBest + 0.025 && classic < 0.4) continue
    if (group.every((l) => l.score < 0)) continue
    const title = featured?.text || c.text
    const relevant = evidence.query && positive[0] >= scoreBest - 0.025 ? 'Tu búsqueda' : label
    const reasons = [
      ...new Set(
        [
          relevant,
          ...group.flatMap((l) => l.names),
          ...group.flatMap((l) => l.tags),
          group.some((l) => l.loud) ? 'Subida de voz' : null,
        ].filter(Boolean),
      ),
    ].slice(0, 5)
    let first = c.first,
      last = c.last
    const limit = Math.min(180, Math.max(target, 3))
    if (
      first > 0 &&
      c.a - lines[first - 1].b < 2.5 &&
      c.b - lines[first - 1].a < limit * 0.92 &&
      lines[first - 1].score >= 0
    ) {
      if (
        lines[first - 1].tags.some((t) => t === 'Pregunta' || t === 'Anticipo') ||
        !/[.!?]$/.test(lines[first - 1].text)
      )
        first--
    }
    while (
      last + 1 < lines.length &&
      lines[last + 1].a - lines[last].b < 2.5 &&
      lines[last + 1].b - lines[first].a < limit - 0.55 &&
      lines[last + 1].score >= 0
    ) {
      if (
        lines[last].b - lines[first].a >= Math.min(14, limit * 0.52) &&
        /[.!?]$/.test(lines[last].text)
      )
        break
      last++
    }
    const a = round(Math.max(0, lines[first].a - 0.18)),
      b = round(Math.min(duration, a + limit, lines[last].b + 0.22))
    if (b - a < 0.1) continue
    candidates.push({
      semantic: true,
      topic: topical,
      isCard,
      isNamed,
      exact,
      score,
      title: title.slice(0, 87),
      detail: c.text,
      at: c.a,
      reason: reasons,
      spans: [{ a, b }],
    })
  }
  const top = []
  let relevant = candidates
  if (mentioned.size && relevant.some((r) => r.isNamed)) relevant = relevant.filter((r) => r.isNamed)
  if (cards && relevant.some((r) => r.isCard)) relevant = relevant.filter((r) => r.isCard)
  const bestQuery = relevant.reduce((best, c) => Math.max(best, c.topic), -1)
  for (const item of relevant.sort((a, b) => b.score - a.score || a.at - b.at)) {
    if (evidence.query && !item.exact && item.topic < bestQuery - 0.045) continue
    const s = item.spans[0]
    if (
      top.some(
        ({ spans: [x] }) =>
          Math.min(x.b, s.b) - Math.max(x.a, s.a) > 0.38 * Math.min(s.b - s.a, x.b - x.a),
      )
    )
      continue
    top.push(item)
    if (top.length === 24) break
  }
  return top
}
