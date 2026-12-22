import test from 'node:test'
import assert from 'node:assert/strict'
import {
  correct,
  glossary,
  parseSubs,
  highlight,
  fromLink,
  makeCues,
  union,
  pauses,
  subtract,
  total,
  locate,
  clipClock,
  seconds,
  srt,
  matchLines,
} from '../app/engine.mjs'
import { teams, roster } from '../app/nfl.mjs'
const dict = glossary(),
  words = (t) => correct(parseSubs(t), dict)
test('Solo se aceptan enlaces de las plataformas admitidas', () => {
  assert.equal(fromLink('https://youtu.be/a1234567890?t=60').id, 'a1234567890')
  assert.equal(
    fromLink('https://www.twitch.tv/videos/123?foo=1').url,
    'https://www.twitch.tv/videos/123',
  )
  for (const u of [
    'https://www.youtube.com.example.org/watch?v=a1234567890',
    'http://www.twitch.tv/videos/1',
    'https://example.com',
    'https://www.twitch.tv/canal',
  ])
    assert.equal(fromLink(u), null)
})
test('Se corrigen nombres y se conserva la puntuación', () => {
  assert.equal(teams.length, 32)
  assert.ok(roster.length >= 300)
  const w = words(
    '1\n00:00:02,000 --> 00:00:04,920\n¿Vijan Robinson y Drake Maid?',
  )
  assert.deepEqual(
    w.map((x) => x[2]),
    ['¿Bijan Robinson', 'y', 'Drake Maye?'],
  )
  assert.equal(w[0][6], '¿Vijan Robinson')
  assert.equal(
    correct([[1, 2, 'Chipi', 1]], glossary({ chipi: 'Mi jugador' }))[0][2],
    'Mi jugador',
  )
})
test('Se detecta el anticipo separado de la revelación y se puede buscar por nombre', () => {
  const w = words(
    'WEBVTT\n\n00:01.000 --> 00:04.000\nOjo chat se viene una carta.\n\n00:22.000 --> 00:27.000\n¡No manches! ¡Un parche de Josh Allen!\n\n00:29.000 --> 00:31.000\nEstoy temblando.',
  )
  const { clips, lines } = highlight(w, [], 'pack', 40, 'Josh Allen', 30)
  assert.ok(clips.some((x) => x.spans.length === 2))
  assert.ok(clips.every((x) => total(x.spans) <= 180))
  assert.ok(matchLines(lines, 'Josh Allen', dict).length)
})
test('Se ajustan los subtítulos de un montaje reordenado', () => {
  const spans = [
    { a: 200, b: 205 },
    { a: 12, b: 18 },
  ]
  const q = makeCues(spans, [
    [13, 14, 'B', 1],
    [50, 51, 'descartado', 1],
    [201, 202, 'A', 1],
  ])
  assert.deepEqual(
    q.map((x) => [x.a, x.text]),
    [
      [1, 'A'],
      [6, 'B'],
    ],
  )
  assert.equal(total(spans), 11)
  assert.deepEqual(locate(spans, 6), [1, 13])
  assert.equal(clipClock(spans, 1, 13), 6)
  assert.match(srt(q), /00:00:06,000/)
  assert.equal(seconds('2:26:40.50'), 8800.5)
})
test('Un hueco de subtítulos sin audio analizado no equivale a silencio', () => {
  const w = [
    [0, 1, 'hola', 1],
    [3, 4, 'mundo', 1],
  ]
  assert.equal(pauses(w, [], 4)[0].silent, false)
  assert.equal(pauses(w, Array(16).fill(0), 4)[0].silent, true)
  assert.equal(pauses(w, Array(16).fill(80), 4)[0].silent, false)
  assert.equal(
    pauses(w, [], 4000, 0.9, [
      { a: 0, b: 1 },
      { a: 3, b: 4 },
    ]).length,
    0,
  )
})
test('Se quita la parte intermedia sin alterar el orden de reproducción', () => {
  const s = [
    { a: 100, b: 129 },
    { a: 1, b: 10 },
  ]
  assert.deepEqual(subtract(s, [{ a: 110, b: 122 }]), [
    { a: 100, b: 110 },
    { a: 122, b: 129 },
    { a: 1, b: 10 },
  ])
  assert.deepEqual(union([...s, { a: 101, b: 140 }]), [
    { a: 1, b: 10 },
    { a: 100, b: 140 },
  ])
  assert.equal(s[0].b, 129)
})
