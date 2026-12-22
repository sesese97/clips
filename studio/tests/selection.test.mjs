import assert from 'node:assert/strict'
import test from 'node:test'
import { glossary, correct, parseSubs, highlight, makeCues, total } from '../app/engine.mjs'
import {
  tokensFor,
  selectionRange,
  editRanges,
  findRows,
  transcriptIndex,
  previewOf,
  retainEdits,
  applyEdits,
  captionWords,
} from '../app/selection.mjs'
import { modelInputs, passagesFor, rankPassages } from '../app/semantic.mjs'
const dict = glossary()
const input = `WEBVTT

00:01.000 --> 00:04.000
Vamos a hablar sobre los Cowboys.

00:06.000 --> 00:10.000
Me preguntan por Josh Allen y Patrick Mahomes.

00:11.000 --> 00:15.000
Yo me quedo con Yosh Alen por su volumen de acarreos en la zona roja.

00:20.000 --> 00:24.000
Vamos a abrir el último sobre.

00:28.000 --> 00:33.000
¡No puede ser! ¡Nos salió una carta autografiada de los Cowboys!`
const full = correct(parseSubs(input), dict)
const { lines } = highlight(full, [], 'pack', 36, '', 30)
const { rows, counts, names } = transcriptIndex(lines)
const search = (term, filter = '') => findRows(rows, filter, term, dict)
test('Jugador muestra nombres ordenados y cuenta frases, sin duplicar a dos jugadores en la misma', () => {
  assert.deepEqual(names.Jugador, [
    ['Josh Allen', 2],
    ['Patrick Mahomes', 1],
  ])
  assert.equal(counts.Jugador, 2)
  assert.equal(counts.Equipo, 2)
  assert.equal(search('Allen', 'Jugador').length, 2)
  assert.equal(search('Mahomes').length, 1)
  assert.equal(search('Justin Jefferson').length, 0)
  assert.equal(search('Jonathan').length, 0)
  assert.equal(search('josh allen').at(-1).a, 11)
  assert.match(search('Josh Allen')[1].text, /zona roja/)
  assert.equal(search('yosh alen').length, 2)
  assert.equal(search('Patrick Mahomes\nvaqueros de dallas').length, 3)
})
test('Carta distingue el último sobre de hablar sobre algo y permite aislar la reacción', () => {
  assert.equal(counts.Carta, 2)
  assert.equal(counts.Reacción, 1)
  assert.equal(search('', 'Carta')[0].a, 20)
  assert.equal(search('Cowboys', 'Carta').length, 1)
  assert.equal(search('me quedo con Josh Allen').length, 1)
  assert.equal(search('la zona roja', 'Carta').length, 0)
})
test('Se mantienen tiempos originales de nombres corregidos y los subtítulos respetan un corte dentro del nombre', () => {
  const w = correct(
    [
      [3.1, 3.29, 'Yosh', 1],
      [3.45, 4.14, 'Alen', 1],
    ],
    dict,
  )
  const [j, a] = tokensFor(w[0])
  assert.deepEqual([j.text, j.a, j.b, a.text, a.a, a.b], ['Josh', 3.1, 3.29, 'Allen', 3.45, 4.14])
  assert.deepEqual(selectionRange(a, j, 30), { a: 3.1, b: 4.14 })
  assert.deepEqual(
    makeCues([selectionRange(a, a, 30)], captionWords(w)).map((c) => c.text),
    ['Allen'],
  )
})
test('Dos tramos en orden elegido omiten las palabras del hueco y mantienen los tiempos relativos', () => {
  const part = (row) => selectionRange(row.tokens.at(0), row.tokens.at(-1), 36)
  const a = part(search('Josh Allen')[1]),
    b = part(search('carta autografiada')[0])
  const first = editRanges([{ a: 0, b: 36 }], [a], 'replace', 36)
  const second = editRanges(first.parts, [b], 'append', 36)
  assert.equal(second.index, 1)
  assert.deepEqual(second.parts, [a, b])
  const cues = makeCues(second.parts, captionWords(full))
  assert.ok(cues.every((c) => c.b <= total(second.parts)))
  assert.doesNotMatch(cues.map((c) => c.text).join(' '), /abrir|sobre/)
  assert.match(cues.map((c) => c.text).join(' '), /Josh Allen.+carta autografiada/)
  const one = search('autografiada')[0].tokens.find((t) => t.text === 'autografiada')
  const three = editRanges(second.parts, [one], 'remove', 36)
  assert.equal(three.parts.length, 3)
  assert.doesNotMatch(
    makeCues(three.parts, captionWords(full))
      .map((c) => c.text)
      .join(' '),
    /autografiada/,
  )
  assert.ok(previewOf(rows, { a: a.a, b: b.b }).count > 20)
})
test('Límites al quitar el montaje entero o intentar añadir más de tres minutos', () => {
  const s = [{ a: 0, b: 180 }]
  assert.ok(editRanges(s, s, 'remove', 300).error)
  assert.ok(editRanges(s, [{ a: 194, b: 195 }], 'append', 300).error)
  assert.ok(editRanges(s, [{ a: 200, b: 225 }], 'remove', 300).error)
  assert.equal(editRanges(s, s, 'replace', 300).parts.length, 1)
})
test('La corrección parcial conserva las palabras editadas a ambos lados', () => {
  const e = { a: 0, b: 4, text: 'Este parche es único' }
  const range = { a: 1, b: 2, text: 'sobre' }
  const edits = [...retainEdits([e], range), range]
  const words = applyEdits([[0, 4, 'anterior', 1]], edits, (w) => correct(w, dict))
  assert.equal(words.map((w) => w[2]).join(' '), 'Este sobre es único')
})
test('La búsqueda semántica elige la revelación, reduce el relleno y usa el tiempo de la grabación', () => {
  const chunks = passagesFor(lines)
  const inputs = modelInputs('pack', 'cuando me sorprendo con la firma')
  const rows = chunks.map((c) => [
    c.text.includes('autografiada') ? 0.93 : 0.72,
    ...inputs.labels.slice(1).map(() => 0.8),
    0.71,
    0.68,
    0.65,
  ])
  const results = rankPassages(chunks, rows, lines, inputs, { duration: 36, target: 15 })
  assert.equal(results.length, 1)
  assert.ok(results[0].semantic)
  assert.match(results[0].detail, /autografiada/)
  assert.ok(total(results[0].spans) <= 15)
  assert.ok(results[0].spans[0].b <= 36)
  assert.notDeepEqual(modelInputs('pod', '').probes, modelInputs('nfl', '').probes)
})

test('Cuando la similitud empata, respeta el tema de la carta o el nombre que se pidió', () => {
  const chunks = passagesFor(lines)
  function matched(q) {
    const inputs = modelInputs('pack', q)
    const ties = chunks.map(() => [...inputs.labels.map(() => 0.87), 0.72, 0.7, 0.7])
    return rankPassages(chunks, ties, lines, inputs, { duration: 36, target: 15 })
  }
  const cards = matched('Mi reacción cuando veo la firma en la tarjeta')
  assert.ok(cards.length)
  assert.ok(cards.every((c) => c.reason.includes('Carta') || c.isCard))
  assert.ok(cards.every((c) => !c.detail.includes('Mahomes')))
  const player = matched('La opinión que di sobre Josh Allen')
  assert.ok(player.length)
  assert.ok(player.every((c) => c.detail.includes('Josh Allen')))
})
