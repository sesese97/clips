import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeTrack, inlineTranscript, safeTrack, sortedTracks, readSource } from '../worker/source.ts'
import { panelWords } from '../app/linkReader.mjs'
import { makeBuffer, alignSpeech, mergeWords, connectTab } from '../app/live.mjs'
import { cropRects, trimAt, splitAt, boundedCursor, currentRange, seekState } from '../app/cutting.mjs'
import { total, subtract, makeCues, highlight, correct, glossary } from '../app/engine.mjs'
import { transcriptIndex, findRows } from '../app/selection.mjs'
const id = 'X_testClip1'
const info = JSON.stringify({
  videoDetails: { lengthSeconds: '2311', title: 'Demo' },
  captions: {
    playerCaptionsTracklistRenderer: {
      captionTracks: [
        {
          languageCode: 'es',
          kind: 'asr',
          baseUrl: 'https://www.youtube.com/api/timedtext?v=' + id + '&lang=es',
        },
      ],
    },
  },
})
const xml = '<transcript><text start="347" dur="2.0">Cuatro cinco seis.</text></transcript>'
const data = {
  events: [
    {
      tStartMs: 346000,
      dDurationMs: 3000,
      segs: [
        { utf8: 'La' },
        { utf8: 'carta', tOffsetMs: 400 },
        { utf8: 'de', tOffsetMs: 1000 },
        { utf8: 'Josh Allen', tOffsetMs: 1300 },
      ],
    },
    { tStartMs: 348500, dDurationMs: 1200, segs: [{ utf8: '¡Qué locura!' }] },
  ],
}
test('YouTube automático en JSON3 alimenta texto, glosario, reacción, tiempo y subtítulos', () => {
  const words = decodeTrack(JSON.stringify(data), 2311)
  assert.equal(words.length, 7)
  assert.deepEqual(words[1], [346.4, 347, 'carta', 1])
  const dict = glossary()
  const { rows, counts } = transcriptIndex(highlight(correct(words, dict), [], 'pack', 2311).lines)
  assert.equal(counts.Jugador, 1)
  assert.equal(counts.Carta, 1)
  assert.equal(counts.Reacción, 1)
  assert.equal(findRows(rows, 'Jugador', 'Josh Allen', dict).length, 1)
  const captions = makeCues([{ a: 346, b: 350 }], words)
  assert.match(captions.map((c) => c.text).join(' '), /Josh Allen/)
  assert.equal(captions[0].a, 0)
})
test('Admite pistas XML, SRV3 y VTT y extrae frases incluidas en el panel inicial', () => {
  for (const raw of [
    xml,
    '<timedtext><body><p t="347000" d="2000"><s>Cuatro</s><s>cinco</s><s>seis.</s></p></body></timedtext>',
    'WEBVTT\n\n00:05:47.000 --> 00:05:49.000\nCuatro cinco seis.',
  ]) {
    const w = decodeTrack(raw)
    assert.equal(w[0][0], 347)
    assert.equal(w[2][1], 349)
    assert.equal(w.map((x) => x[2]).join(' '), 'Cuatro cinco seis.')
  }
  const html = JSON.stringify({
    transcriptSegmentRenderer: {
      startMs: '347000',
      endMs: '349000',
      snippet: { runs: [{ text: 'Un parche' }] },
    },
  })
  assert.equal(inlineTranscript(html).at(-1)[2], 'parche')
})
test('Lee pistas en orden de idioma y prioriza las manuales sobre las automáticas', () => {
  const t = sortedTracks(
    [
      { baseUrl: 'a', languageCode: 'en' },
      { baseUrl: 'b', languageCode: 'es', kind: 'asr' },
      { baseUrl: 'c', languageCode: 'es-MX' },
    ],
    'es',
  )
  assert.deepEqual(
    t.map((t) => t.baseUrl),
    ['c', 'b', 'a'],
  )
  assert.ok(safeTrack('https://www.youtube.com/api/timedtext?v=' + id, id))
  for (const u of [
    'https://www.youtube.com.invalid/api/timedtext?v=' + id,
    'https://www.youtube.com/api/timedtext?v=otro',
    'https://malicious.invalid/',
  ])
    assert.equal(safeTrack(u, id), null)
})
test('Recupera la versión original de la pista si falla el JSON solicitado', async (t) => {
  const f = t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.includes('watch?')) return new Response('ytInitialPlayerResponse = ' + info + ';')
    return new Response(url.includes('fmt=json3') ? '' : xml)
  })
  const r = await readSource({ type: 'YouTube', id, lang: 'es' })
  assert.equal(r.status, 'captions')
  assert.equal(r.duration, 2311)
  assert.equal(r.words.length, 3)
  assert.equal(f.mock.callCount(), 3)
})
test('Distingue un límite de plataforma y no insiste cuando YouTube responde 429', async (t) => {
  const f = t.mock.method(globalThis, 'fetch', async (url) =>
    url.includes('watch?')
      ? new Response('ytInitialPlayerResponse = ' + info + ';')
      : new Response('', { status: 429 }),
  )
  const r = await readSource({ type: 'YouTube', id, lang: 'es' })
  assert.equal(r.status, 'rate')
  assert.equal(f.mock.callCount(), 2)
  assert.deepEqual(r.words, [])
})
test('El lector ordena las líneas visibles y asigna tiempos estimados a cada palabra', () => {
  const w = panelWords(
    [
      { a: 347, text: 'Uno dos' },
      { a: 348, text: 'cuatro cinco seis' },
      { a: 350, text: '¡Ánimo!' },
    ],
    2311,
  )
  assert.equal(w[2][0], 348)
  assert.equal(w.at(-1)[2], '¡Ánimo!')
  assert.ok(w.every((x, i) => x[1] > x[0] && (!i || w[i - 1][1] <= x[0])))
  assert.deepEqual(
    panelWords(
      [
        { a: 34, text: 'a' },
        { a: 32, text: 'b' },
      ],
      2311,
    ),
    [],
  )
})
test('El recorte de 05:32.60 a 05:47.60 puede extenderse hasta 05:48.53 sin mover el inicio', () => {
  const { parts } = trimAt([{ a: 0, b: 15 }], 0, 'a', 332.6, 2311)
  assert.deepEqual(parts, [{ a: 332.6, b: 347.6 }])
  assert.equal(currentRange(parts, 0, 348.53), -1)
  assert.deepEqual(boundedCursor(parts, 0, 348.53), [0, 332.6])
  const second = trimAt(parts, 0, 'b', 348.53, 2311)
  assert.deepEqual(second.parts, [{ a: 332.6, b: 348.53 }])
  assert.equal(total(second.parts), 15.93)
  assert.ok(trimAt(second.parts, 0, 'b', 332.6, 2311).error)
  assert.ok(trimAt(second.parts, 0, 'b', 554, 2311).error)
  assert.equal(splitAt(parts, 0, 348.53), null)
  const split = splitAt(second.parts, 0, 340)
  assert.deepEqual(split, [
    { a: 332.6, b: 340 },
    { a: 340, b: 348.53 },
  ])
  assert.equal(total(split), 15.93)
  assert.equal(total(subtract(split, [{ a: 339, b: 341 }])), 13.93)
})
test('Descarta la posición atrasada de un salto del reproductor', () => {
  const item = { when: 1000, time: 332.6, play: true }
  assert.equal(seekState(item, 348.53, true, 1360), 'wait')
  assert.equal(seekState(item, 332.62, true, 1710), 'ready')
  assert.equal(seekState(item, 348.53, false, 12100), 'timeout')
  assert.equal(seekState({ ...item, play: false }, 332.6, false, 1220), 'keep')
})
test('El recuadro seleccionado y la exportación usan la misma geometría en todos los formatos', () => {
  for (const layout of ['pack', 'pod', 'single', 'fit'])
    for (const [w, h] of [
      [720, 1280],
      [1280, 720],
      [720, 720],
    ]) {
      const zones = [
        { x: 0.84, y: 0.46, z: 1.52 },
        { x: 0.36, y: 0.53, z: 1.06 },
      ]
      const regions = cropRects(1920, 1080, w, h, layout, zones),
        preview = cropRects(640, 360, w / 2, h / 2, layout, zones)
      for (const [i, [x, y, sw, sh, X, Y, W, H]] of regions.entries()) {
        assert.ok(x >= 0 && y >= 0 && x + sw <= 1920.001 && y + sh <= 1080.001)
        assert.ok(X >= 0 && Y >= 0 && X + W <= w + 0.001 && Y + H <= h + 0.001)
        assert.ok(Math.abs(preview[i][0] * 3 - x) < 0.001 && Math.abs(preview[i][1] * 3 - y) < 0.001)
        assert.ok(Math.abs(sw / sh - W / H) < 0.00001)
      }
    }
})
test('El audio de la pestaña se divide al saltar, al pausar y al llegar a 12 segundos', () => {
  const batches = [],
    buffer = makeBuffer((x) => batches.push(x))
  const pcm = new Float32Array(4000)
  for (let i = 1; i <= 48; i++) buffer.feed(pcm, 330 + i / 4, true)
  buffer.feed(pcm, 342.25, true)
  buffer.feed(pcm, 342.5, true)
  buffer.feed(pcm, 417.25, true)
  buffer.feed(pcm, 417.5, true)
  buffer.feed(pcm, 417.5, false)
  assert.deepEqual(
    batches.map((x) => [x.a, x.b]),
    [
      [330, 342],
      [342, 342.5],
      [417, 417.5],
    ],
  )
  assert.equal(batches[0].pcm.length, 192000)
  const words = alignSpeech({ a: 330, b: 342, samples: 192000 }, [
    [0.25, 0.74, 'Vienen'],
    [1, 1.51, 'cartas'],
  ])
  assert.equal(words[1][0], 331)
  assert.equal(
    mergeWords(
      [
        [2, 3, 'antes'],
        [330, 331, 'anterior'],
        [500, 502, 'después'],
      ],
      { a: 330, b: 342, words },
    ).length,
    4,
  )
})
test('Cierra una pestaña distinta antes de que se analice cualquier audio', async (t) => {
  let stopped = false,
    ended = false,
    message = ''
  const track = {
    getSettings: () => ({ displaySurface: 'browser' }),
    getCaptureHandle: () => ({ handle: 'otra' }),
    stop: () => {
      stopped = true
    },
  }
  const stream = { getVideoTracks: () => [track], getTracks: () => [track] }
  if (!navigator.mediaDevices)
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getDisplayMedia: async () => stream },
    })
  try {
    await connectTab({
      host: null,
      identity: 'correcta',
      signal: new AbortController().signal,
      done: () => {
        ended = true
      },
      error: (s) => {
        message = s
      },
    })
    assert.ok(stopped && ended)
    assert.match(message, /ClipSese/)
  } finally {
    delete navigator.mediaDevices
  }
})

import { readFileSync } from 'node:fs'
import vm from 'node:vm'
test('El lector del panel reconoce la descripción contraída, el botón y las líneas visibles en una página simulada', async () => {
  const code = readFileSync(new URL('../reader/background.js', import.meta.url), 'utf8')
  let expanded = false,
    panel = false,
    paused = false
  const lines = ['5:48\nCuatro, cinco, seis.', '5:50\n¡Ánimo!', '5:50\n¡Ánimo!']
  const fakeButton = {
    getClientRects: () => [1],
    getAttribute: () => null,
    textContent: 'Mostrar transcripción',
    click: () => {
      panel = true
    },
  }
  const scope = {
    chrome: { runtime: { onMessage: { addListener() {} } } },
    URL,
    location: new URL('https://www.youtube.com/watch?v=' + id),
    setTimeout: (fn) => fn(),
    document: {
      querySelector: (s) =>
        s.includes('#expand')
          ? {
              ...fakeButton,
              click: () => {
                expanded = true
              },
            }
          : s === '#movie_player video'
            ? {
                pause: () => {
                  paused = true
                },
              }
            : null,
      querySelectorAll: (s) =>
        s.includes('button')
          ? expanded
            ? [fakeButton]
            : []
          : panel
            ? lines.map((innerText) => ({ innerText, querySelector: () => null }))
            : [],
    },
  }
  vm.runInNewContext(code, scope)
  const result = await scope.collectTranscript(id)
  assert.equal(result.rows.length, 2)
  assert.equal(result.rows[0].a, 348)
  assert.equal(result.rows[1].text, '¡Ánimo!')
  assert.ok(paused && expanded && panel)
  assert.match((await scope.collectTranscript('Y_testClip1')).message, /Cambió/)
})
test('El capturador de audio simulado convierte un cuarto de segundo de estéreo a 4000 muestras mono', () => {
  const code = readFileSync(new URL('../public/voice-buffer.js', import.meta.url), 'utf8')
  for (const sampleRate of [48000, 44100]) {
    let worklet,
      output = []
    const scope = {
      sampleRate,
      AudioWorkletProcessor: class {
        constructor() {
          this.port = { postMessage: (x) => output.push(x) }
        }
      },
      registerProcessor: (name, processor) => {
        assert.equal(name, 'tab-speech')
        worklet = new processor()
      },
    }
    vm.runInNewContext(code, scope)
    const left = new Float32Array(sampleRate / 4).fill(0.25),
      right = new Float32Array(sampleRate / 4).fill(0.75)
    for (let i = 0; i < left.length; i += 128)
      worklet.process([[left.slice(i, i + 128), right.slice(i, i + 128)]])
    assert.equal(output.length, 1)
    assert.equal(output[0].length, 4000)
    assert.equal(
      output[0].every((x) => Math.abs(x - 0.5) < 0.0001),
      true,
    )
  }
})
