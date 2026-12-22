import { roster, teams, variants } from './nfl.mjs'
export const round = (x) => Math.round(x * 1000) / 1000
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
export const norm = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[.’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
export const total = (spans) => round(spans.reduce((s, v) => s + v.b - v.a, 0))
const unique = (a) => [...new Set(a)]
export function clock(t, decimal = false) {
  let n = Math.round(Math.max(0, Number(t) || 0) * (decimal ? 100 : 1)),
    tail = decimal ? '.' + String(n % 100).padStart(2, '0') : ''
  if (decimal) n = Math.floor(n / 100)
  const h = Math.floor(n / 3600),
    m = Math.floor(n / 60) % 60,
    s = n % 60
  return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + tail
}
export function seconds(s) {
  const t = String(s).trim().replace(',', '.').split(':')
  if (t.length > 3 || t.some((x, i) => !/^\d+(?:\.\d+)?$/.test(x) || (i && +x >= 60))) return NaN
  return round(t.reduce((v, x) => v * 60 + Number(x), 0))
}
export function fromLink(source) {
  try {
    const url = new URL(source.trim()),
      host = url.hostname.replace(/^(www\.|m\.)/, '')
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
    const path = url.pathname.split('/').filter(Boolean)
    let id =
      host === 'youtu.be'
        ? path[0]
        : host === 'youtube.com'
          ? path[0] === 'watch'
            ? url.searchParams.get('v')
            : ['shorts', 'embed', 'live'].includes(path[0])
              ? path[1]
              : null
          : null
    if (id && /^[a-zA-Z0-9_-]{11}$/.test(id))
      return { type: 'YouTube', id, url: 'https://www.youtube.com/watch?v=' + id }
    if (host === 'twitch.tv' && path[0] === 'videos' && /^\d{1,20}$/.test(path[1]))
      return { type: 'Twitch', id: path[1], url: 'https://www.twitch.tv/videos/' + path[1] }
  } catch {}
  return null
}
export const profiles = {
  nfl: { name: 'Análisis NFL', desc: 'Jugadores, fantasy y opiniones', layout: 'single' },
  pod: { name: 'Podcast', desc: 'Preguntas, debate y respuestas', layout: 'pod' },
  pack: { name: 'Pack opening', desc: 'Sorpresa, carta y reacción', layout: 'pack' },
}
const groups = {
  Reacción:
    /no (?:puede ser|lo (?:puedo|vas a) creer|mames|manches)|que (locura|perro|chingon|barbaridad|brutal)|a la (bestia|madre)|estoy (temblando|sudando)|sudar las manos|vean (esto|como)|dios mio|que pedo|me vuelvo loco|oh my god|no way|holy|wow|damn|lets go|de locos|increible|risas|gritos|what the|tremendo|uff+|buah/,
  Carta:
    /parches?|rookie cards?|autograf\w*|numerad\w*|paralela?|parallel|refractor|prizm|firmad[ao]s?|firma(?: de| autografa)|jersey|one of one|case hit|superfractor|relic|downtown|holografica|sleeve|topps|panini|flagship|patch|pack opening|hits?|inserts?|sobres?(?= de cartas| de cromos| de tarjetas| de la nfl)|tarjetas? de (?:la nfl|futbol|coleccion)|(?:primer|segundo|tercer|cuarto|proximo|este|el|ultimo|otro|mejor|peor|abrir un|abro un) sobre|cartas?|cromos?|estampitas?|cards?|short print|foil|holo|holograma|refractor|blaster|sleeves?|checklist|redemption|rookie auto|one touch|manga protectora|firma del jugador|serializada|pull|memorabilia/,
  Anticipo:
    /ojo chat|se viene|la siguiente|viene una|quien es|ultima carta|ultimo sobre|a ver que|vamos a abrir|abri\w* el sobre|caja|abrimos|la que viene|no lo puedo creer|sudar las manos|ojito|last pack/,
  Fantasy:
    /waivers?|flex|redraft|dynasty|fantasy|ppr|sleepers?|aline\w*|banca|sient\w*|titular\w*|start|sit|drops?|fich\w*|ros|adp|targets?|oportunidades|acarreos|snaps?|volumen|red zone|zona roja|receptor|yardas|touchdowns?|quarterbacks?|wide receiver|running back|tight end/,
  Consejo:
    /yo (?:voy|iria|meteria|me quedo|pondria|alinearia|prefiero)|prefiero|no confio|me gusta(?:n)? mas|recomiendo|deberias|cuidado con|mi top|no lo pongas|tienes que|evitaria|ni de chiste|no me gusta|deben ir|mi pronostico|must start|must sit|start him|sit him|buy low|sell high/,
  Debate:
    /no estoy de acuerdo|estas loco|no coincido|no es cierto|difiero|polemica|superior|mejor que|peor que|sobrevalorado|infravalorado|unpopular opinion|disagree|el problema|la realidad|para mi|sin duda|no tienes razon|la neta|no tiene sentido|me parece/,
  Noticias:
    /lesio\w*|descartad\w*|questionable|doubtful|conmocion|inactive|injury|out for|se pierde|intercambio|trade|firmo|despidieron|renovacion|breaking|retiro|transferencia|confirm\w*|regresa|operacion/,
  Partido:
    /playoffs?|super bowl|wild card|postemporada|semifinal|intercep\w*|anotacion|defensiva|pase completo|captura|mariscal|fumble|field goal|gol de campo|mvp|draft|touchdown|se enfrentan|partidazo|penalti|golazo|canasta|final|gol|campeon|mundial|penal|overtime|home run|triple|remontada|expulsion|victoria|derrota|game winner|buzzer beater/,
  Pregunta:
    /que opinas|que opinan|que prefieres|quien (?:va|gana|es|prefieres|te gusta|aline\w*)|por que|como ves|que pasa si|me preguntan|cual (?:es|seria|de los)|what if|who would|which one/,
  Argumento:
    /porque|por eso|la razon|esto significa|la clave|desde que|el dato|ultim\w* (?:partidos|semanas)|estadistic\w*|por ciento|en cambio|lo que pasa|la diferencia|el motivo|la conclusion|because|that means/,
}
const compiled = Object.entries(groups).map(([k, r]) => [
  k,
  new RegExp('\\b(?:' + r.source + ')\\b', 'i'),
])
const strong =
  /\b(?:parche|patch|autograf\w*|numerad\w*|parallel|paralela|case hit|one of one|firmada|reliquia|superfractor|downtown)\b/
const ad =
  /\b(?:suscrib\w*|sigan dandole|denle like|sigueme en|compartir el (?:live|directo)|link de mi bio|patrocin\w*|mi canal de twitch|codigo de descuento)\b/
export function glossary(custom = {}) {
  const index = new Map(),
    players = new Set(roster)
  const add = (term, name, kind, correct = false) => {
    const key = norm(term)
    if (key.length > 1) index.set(key, { name, kind, correct })
  }
  for (const name of roster) {
    add(name, name, 'player', true)
    const base = name.replace(/ (Jr\.?|Sr\.?|II|III)$/i, '')
    if (name !== base) add(base, name, 'player')
  }
  for (const [name, ...other] of teams) {
    for (const key of [name, name.split(' ').at(-1), ...other.slice(0, -1)]) add(key, name, 'team')
    if (
      other.at(-1).length === 3 &&
      !['TEN', 'CAR', 'SEA', 'CHI', 'BAL', 'WAS', 'PIT', 'MIN', 'DAL', 'DET', 'NYG'].includes(
        other.at(-1),
      )
    )
      add(other.at(-1), name, 'team')
  }
  for (const [name, aliases] of Object.entries(variants)) {
    for (const a of aliases.split('|'))
      add(
        a,
        name,
        players.has(name) ? 'player' : 'term',
        a.includes(' ') || (!players.has(name) && a !== 'fantasí') || a === 'vijan',
      )
  }
  for (const [alias, to] of Object.entries(custom)) {
    add(alias, to, 'custom', true)
    add(to, to, 'custom', true)
  }
  return index
}
export function correct(words, dict) {
  const out = [],
    keys = words.map((w) => norm(w[2]))
  for (let i = 0; i < words.length; i++) {
    let hit,
      n = 0
    for (let j = i; j < Math.min(i + 6, words.length); j++) {
      if (
        !keys[j] ||
        (j > i &&
          (words[j][0] - words[j - 1][1] > 0.7 ||
            (/[.!?]$/.test(words[j - 1][2]) && words[j - 1][2].length > 3)))
      )
        break
      const cand = dict.get(keys.slice(i, j + 1).join(' '))
      if (cand) {
        hit = cand
        n = j - i + 1
      }
    }
    let w = words[i]
    if (!hit) {
      out.push(w)
      continue
    }
    const items = words.slice(i, i + n),
      end = items.at(-1),
      raw = items.map((v) => v[2]).join(' ')
    const a = raw.match(/^[¿¡“"(]*/)?.[0] || '',
      b = raw.match(/[,;.!?…”")]*$/)?.[0] || ''
    const t = hit.correct
      ? a + hit.name + (hit.name.endsWith('.') && b.startsWith('.') ? b.slice(1) : b)
      : raw
    out.push([
      w[0],
      end[1],
      t,
      Math.min(...items.map((v) => v[3] ?? 1)),
      hit.name,
      hit.kind,
      raw,
      items.map((v) => [v[0], v[1]]),
    ])
    i += n - 1
  }
  return out
}
export function splitLines(words, max = 10, gap = 0.78, charLimit = 80) {
  let lines = [],
    line = []
  const push = () => {
    if (line.length)
      lines.push({
        a: line[0][0],
        b: line.at(-1)[1],
        text: line
          .map((v) => v[2])
          .join(' ')
          .replace(/\s+([.,?!])/g, '$1'),
        words: line,
      })
    line = []
  }
  for (const w of words) {
    if (w[0] >= w[1] || !w[2].trim()) continue
    let tail = line.at(-1)
    if (
      tail &&
      (w[0] - tail[1] >= gap ||
        line.length >= max ||
        w[1] - line[0][0] > 5.8 ||
        line.map((v) => v[2]).join(' ').length + w[2].length > charLimit ||
        (/[.?!]$/.test(tail[2]) && line.length > 2))
    )
      push()
    line.push(w)
  }
  push()
  return lines
}
export function makeCues(spans, words) {
  let out = [],
    offset = 0
  for (const { a, b } of spans) {
    let slice = words.filter((w) => (w[0] + w[1]) / 2 >= a && (w[0] + w[1]) / 2 < b)
    let lines = splitLines(slice, 5, 0.48, 32)
    lines.forEach((l, i) => {
      const end = Math.min(b, lines[i + 1]?.a ?? b, Math.max(l.a + 0.32, l.b + 0.08))
      if (end > Math.max(a, l.a))
        out.push({ a: round(offset + Math.max(0, l.a - a)), b: round(offset + end - a), text: l.text })
    })
    offset += b - a
  }
  return out
}
export function parseSubs(text) {
  const out = []
  for (const block of text
    .trim()
    .replace(/\r/g, '')
    .split(/\n\s*\n/)) {
    let l = block.split('\n'),
      i = l.findIndex((v) => v.includes('-->'))
    if (i < 0) continue
    let [a, b] = l[i].split('-->').map((s) => seconds(s.trim().split(/\s+/)[0]))
    if (!Number.isFinite(a + b) || a >= b) continue
    let tokens = l
      .slice(i + 1)
      .join(' ')
      .replace(/<[^>]*>/g, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
    const span = (b - a) / tokens.length
    tokens.forEach((t, j) => out.push([round(a + span * j), round(a + span * (j + 1)), t, 1]))
  }
  return out.sort((a, b) => a[0] - b[0])
}
export function srt(list) {
  const stamp = (x) => new Date(Math.round(x * 1000)).toISOString().slice(11, 23).replace('.', ',')
  return list.map(({ a, b, text }, i) => `${i + 1}\n${stamp(a)} --> ${stamp(b)}\n${text}\n`).join('\n')
}
export function union(parts) {
  const result = []
  for (const { a, b } of [...parts].sort((x, y) => x.a - y.a)) {
    if (result.length && a <= result.at(-1).b) result.at(-1).b = Math.max(result.at(-1).b, b)
    else result.push({ a, b })
  }
  return result
}
export function pauses(words, env, duration, min = 0.85, coverage = null) {
  const gaps = []
  if (words.length) {
    let last = 0
    for (const w of words) {
      if (w[0] - last >= min) gaps.push({ a: last, b: w[0] })
      last = Math.max(last, w[1])
    }
    if (duration - last >= min) gaps.push({ a: last, b: duration })
  } else if (env.length) {
    let start = -1
    for (let i = 0; i <= env.length; i++) {
      if ((env[i] ?? 100) < 21) {
        if (start < 0) start = i
      } else if (start >= 0) {
        if (i - start >= min * 4) gaps.push({ a: start / 4, b: i / 4 })
        start = -1
      }
    }
  }
  const verified = coverage
    ? gaps
        .flatMap((g) => coverage.map((r) => ({ a: Math.max(g.a, r.a), b: Math.min(g.b, r.b) })))
        .filter((g) => g.b - g.a >= min)
    : gaps
  return verified.map((g) => {
    const samples = env.slice(Math.ceil(g.a * 4), Math.floor(g.b * 4))
    return {
      ...g,
      silent: !!samples.length && samples.filter((v) => v < 25).length / samples.length >= 0.85,
    }
  })
}
export function subtract(spans, gaps, pad = 0) {
  let out = []
  for (const s of spans) {
    let start = s.a
    for (const gap of union(gaps)) {
      const a = round(gap.a + pad),
        b = round(gap.b - pad)
      if (b <= start || a >= s.b || a >= b) continue
      if (a - start >= 0.1) out.push({ a: start, b: a })
      start = Math.max(start, b)
    }
    if (s.b - start >= 0.1) out.push({ a: start, b: s.b })
  }
  return out
}
export function clipClock(spans, index, time) {
  const s = spans[index]
  return round(total(spans.slice(0, index)) + clamp(time, s.a, s.b) - s.a)
}
export function locate(spans, sec) {
  for (const [i, s] of spans.entries()) {
    if (sec < s.b - s.a || i === spans.length - 1) return [i, round(clamp(s.a + sec, s.a, s.b))]
    sec -= s.b - s.a
  }
}
export function highlight(words, env, profile, duration, focus = '', target = 45) {
  let lines = splitLines(words, 16, 0.78, 106)
  const emphasis = unique(
      focus
        .split(/[,;\n]/)
        .map(norm)
        .filter(Boolean),
    ),
    all = []
  const weights = {
    nfl: {
      Fantasy: 4,
      Consejo: 11,
      Noticias: 9,
      Argumento: 4,
      Partido: 5,
      Pregunta: 4,
      Debate: 6,
      Reacción: 3,
    },
    pack: { Reacción: 9, Carta: 6, Anticipo: 4, Pregunta: 2 },
    pod: { Pregunta: 8, Argumento: 7, Debate: 11, Reacción: 6, Noticias: 6, Partido: 4, Consejo: 5 },
  }[profile]
  function window(a, b) {
    return { a: round(clamp(a, 0, duration)), b: round(clamp(b, 0, duration)) }
  }
  const mean = (v) => v.reduce((a, b) => a + b, 0) / (v.length || 1)
  const peaks = []
  for (let i = 2; i < env.length; i += 2) {
    const local = env.slice(Math.max(0, i - 36), i),
      instant = mean(env.slice(i, i + 3))
    if (
      local.length &&
      local.every(Number.isFinite) &&
      instant > 54 &&
      instant - mean(local) > 22 &&
      (!peaks.length || i / 4 - peaks.at(-1) > 6)
    )
      peaks.push(i / 4)
  }
  for (let l of lines) {
    let key = norm(l.text),
      tags = compiled.filter(([, rx]) => rx.test(key)).map(([k]) => k)
    const names = unique(l.words.filter((w) => w[4] && w[5] !== 'term').map((w) => w[4]))
    const token = ' ' + key + ' ' + norm(names.join(' ')) + ' '
    const match = emphasis.some((f) => token.includes(' ' + f + ' '))
    const loud = peaks.some((p) => p >= l.a - 0.35 && p < l.b + 0.35)
    const big = strong.test(key)
    let score =
      tags.reduce((v, t) => v + (weights[t] || 0), 0) +
      Math.min(names.length, 2) * (profile === 'nfl' ? 5 : 2) +
      (match ? 18 : 0) +
      (loud ? 6 : 0) +
      (big && profile === 'pack' ? 14 : 0)
    if (ad.test(key)) score -= 25
    Object.assign(l, { tags, names, match, score, big, loud, key })
  }
  function propose(spans, l, score, reason, title, detail) {
    spans = spans.filter((x) => x.b - x.a >= 0.1)
    if (!spans.length || total(spans) > 180 || total(spans) < Math.min(duration, 3)) return
    all.push({ spans, score, reason, title, detail: detail || l.text, at: l.a })
  }
  lines.forEach((l, i) => {
    if (l.score < 4) return
    let begin = i,
      end = i
    while (
      begin > 0 &&
      l.b - lines[begin - 1].a < target * (profile === 'pod' ? 0.45 : 0.34) &&
      lines[begin].a - lines[begin - 1].b < 3.2 &&
      !ad.test(lines[begin - 1].key)
    ) {
      if (
        profile === 'pack' &&
        lines[begin - 1].tags.some((t) => t === 'Fantasy' || t === 'Consejo') &&
        !lines[begin - 1].tags.includes('Carta')
      )
        break
      begin--
      if (
        lines[begin].tags.includes('Pregunta') ||
        (profile === 'pack' && lines[begin].tags.includes('Anticipo'))
      )
        break
    }
    while (
      end + 1 < lines.length &&
      lines[end + 1].b - lines[begin].a < target - 0.75 &&
      lines[end + 1].a - lines[end].b < 3.4 &&
      !ad.test(lines[end + 1].key)
    ) {
      if (
        profile !== 'pack' &&
        lines[end + 1].tags.includes('Anticipo') &&
        lines[end + 1].tags.includes('Carta') &&
        !l.tags.includes('Carta')
      )
        break
      if (
        lines[end].b - lines[begin].a > Math.min(15, target * 0.55) &&
        /[.!?]$/.test(lines[end].text) &&
        !(profile === 'pack' && l.tags.includes('Anticipo') && !l.big)
      )
        break
      end++
    }
    const block = lines.slice(begin, end + 1)
    const a = Math.max(0, lines[begin].a - 0.25),
      b = Math.min(duration, a + target, lines[end].b + 0.38)
    const names = unique([...l.names, ...block.flatMap((t) => t.names)]),
      tags = unique([...l.tags, ...block.flatMap((t) => t.tags)])
    let score = l.score + Math.min(8, names.length * 2) + Math.min(8, tags.length * 2)
    if (
      profile !== 'pack' &&
      tags.includes('Pregunta') &&
      (tags.includes('Argumento') || tags.includes('Consejo'))
    )
      score += 6
    if (profile === 'pack' && block.some((t) => t.big) && tags.includes('Reacción')) score += 8
    const lead = l.match
      ? 'Palabra clave'
      : l.big && profile === 'pack'
        ? 'Revelación'
        : l.tags.slice().sort((a, b) => (weights[b] || 0) - (weights[a] || 0))[0] ||
          (l.loud ? 'Subida de voz' : 'Jugador')
    const reason = unique(
      [
        l.match ? 'Coincide con tu búsqueda' : '',
        ...tags,
        l.loud ? 'Subida de voz' : '',
        ...names,
      ].filter(Boolean),
    ).slice(0, 5)
    const title = names.length ? lead + ' · ' + names.slice(0, 2).join(' y ') : l.text.slice(0, 65)
    propose([window(a, b)], l, score, reason, title)
    if (
      (profile === 'pack' && l.big) ||
      (profile !== 'pack' && (l.tags.includes('Consejo') || l.tags.includes('Argumento')))
    ) {
      const before = lines
        .slice(Math.max(0, i - 85), i)
        .filter(
          (v) =>
            v.b < l.a - 9 &&
            v.b >= l.a - 165 &&
            (profile === 'pack'
              ? (v.tags.includes('Anticipo') || v.tags.includes('Reacción')) && !v.big
              : v.tags.includes('Pregunta') && v.names.some((n) => names.includes(n))) &&
            !ad.test(v.key),
        )
      const pick = before.sort((a, b) => b.score - a.score || b.a - a.a)[0]
      if (pick && target >= 18) {
        const hook = window(pick.a - 0.32, Math.min(pick.b + 1.25, pick.a + 6))
        const payoff = window(
          Math.max(hook.b + 0.15, l.a - Math.min(6, target * 0.22)),
          Math.min(l.b + 9, duration, l.a + target * 0.53),
        )
        propose(
          [hook, payoff],
          l,
          score + 8,
          [profile === 'pack' ? 'Anticipo + revelación' : 'Pregunta + respuesta', ...reason].slice(
            0,
            5,
          ),
          title,
          pick.text + ' … ' + l.text,
        )
      }
    }
  })
  for (const p of peaks)
    if (!lines.some((l) => Math.abs(l.a - p) < 5 && l.score >= 4))
      propose(
        [window(p - target * 0.3, p + target * 0.62)],
        { a: p, text: 'Revisa el audio antes de incluir este momento.' },
        5,
        ['Pico de audio'],
        'Posible reacción',
      )
  const chosen = []
  for (const c of all.sort((a, b) => b.score - a.score || a.at - b.at)) {
    if (
      chosen.some(
        (r) =>
          Math.abs(r.at - c.at) < target * 0.66 ||
          r.spans.some((x) =>
            c.spans.some(
              (y) => Math.min(x.b, y.b) - Math.max(x.a, y.a) > 0.6 * Math.min(x.b - x.a, y.b - y.a),
            ),
          ),
      )
    )
      continue
    chosen.push(c)
    if (chosen.length === 32) break
  }
  return { lines, clips: chosen, peaks }
}
export function matchLines(lines, q, dict) {
  const keys = unique(
    q
      .split(/[,;\n]/)
      .map(norm)
      .filter(Boolean),
  )
  if (!keys.length) return lines
  const candidates = unique(keys.flatMap((k) => [k, norm(dict.get(k)?.name)]).filter(Boolean))
  const hit = (s) =>
    candidates.some(
      (k) => (' ' + s + ' ').includes(' ' + k + ' ') || (k.length >= 3 && (' ' + s).includes(' ' + k)),
    )
  const matches = new Set()
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i],
      current = norm(line.text)
    const area = norm([...line.names, ...line.words.map((v) => v[6]), ...line.tags].join(' '))
    if (
      hit(current) ||
      hit(area) ||
      candidates.some(
        (k) =>
          (k === 'jugador' && line.words.some((w) => w[5] === 'player' || w[5] === 'custom')) ||
          (k === 'equipo' && line.words.some((w) => w[5] === 'team')),
      )
    )
      matches.add(i)
    const next = lines[i + 1]
    if (next && next.a - line.b < 1.3 && candidates.some((k) => k.includes(' '))) {
      const pair = current + ' ' + norm(next.text)
      if (
        candidates.some((k) => {
          const idx = (' ' + pair + ' ').indexOf(' ' + k + ' ')
          return idx >= 0 && idx < current.length && idx + k.length > current.length
        })
      ) {
        matches.add(i)
        matches.add(i + 1)
      }
    }
  }
  return lines.filter((_, i) => matches.has(i))
}
