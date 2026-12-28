import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { ClipSound } from '../app/playerExport.mjs'
import { exportPlan, samplesPerFrame } from '../app/export.mjs'

test('El sonido del reproductor recorta el arranque, remuestrea y conserva los dos canales', () => {
  for (const hz of [22050, 44100, 48000]) {
    const [part] = exportPlan([{ a: 10.28, b: 11.61 }])
    const pcm = new ClipSound(part, 10)
    let count = 0
    for (let at = 0; at < 1.7 * hz; at += 512) {
      let plane = Float32Array.from({ length: 512 }, (_, i) => (at + i) / hz)
      pcm.push([plane, plane.map((v) => -v)], hz)
      let block
      while ((block = pcm.take())) {
        assert.ok(Math.abs(block[0][0] - (0.28 + count / 48000)) < 0.0001)
        assert.ok(Math.abs(block[0][0] + block[1][0]) < 0.00001)
        count += block[0].length
      }
    }
    assert.equal(count, part.last * samplesPerFrame)
    assert.equal(pcm.take(true), null)
  }
})
test('No se publica un MP4 si el audio desaparece antes del final o cambia de formato', () => {
  const [part] = exportPlan([{ a: 1, b: 5 }])
  const pcm = new ClipSound(part, 1)
  pcm.push([new Float32Array(4800)], 48000)
  assert.throws(() => pcm.take(true), /sonido/)
  assert.throws(() => pcm.push([new Float32Array(512)], 44100), /formato/)
})
const addOn = readFileSync(new URL('../reader/clip.js', import.meta.url), 'utf8')
test('Se ignoran otras páginas, mensajes de otro video y tramos de más de tres minutos', async () => {
  const messages = []
  let handle
  const origin = 'https://editor.example.org'
  const parent = { postMessage: (m, d) => messages.push([m, d]) }
  const window = {
    addEventListener: (_, f) => {
      handle = f
    },
  }
  const ctx = {
    window,
    location: { origin: 'https://www.youtube.com', pathname: '/embed/X_testClip1' },
    parent,
    top: parent,
    HTMLVideoElement: { prototype: { captureStream() {} } },
    MediaStreamTrackProcessor: class {},
    createImageBitmap() {},
    AbortController,
  }
  vm.runInNewContext(addOn.replace('__STUDIO_ORIGIN__', origin), ctx)
  const data = {
    channel: 'clipsese-frames-v1',
    nonce: 'a'.repeat(36),
    kind: 'check',
    id: 'X_testClip1',
  }
  handle({ source: {}, origin, data })
  handle({ source: parent, origin: 'https://another.example.org', data })
  handle({ source: parent, origin, data: { ...data, id: 'different01' } })
  handle({ source: parent, origin, data: { ...data, kind: 'segment', a: 10, b: 201, duration: 300 } })
  assert.equal(messages.length, 0)
  handle({ source: parent, origin, data })
  assert.equal(messages.length, 1)
  assert.equal(messages[0][1], origin)
  assert.equal(messages[0][0].supported, true)
  assert.doesNotMatch(
    addOn,
    /\bfetch\(|XMLHttpRequest|getDisplayMedia|getUserMedia|document\.cookie|localStorage|chrome\.cookies|MediaRecorder/,
  )
})
test('Se detiene ante anuncios, contenido protegido o una fuente distinta', async () => {
  for (const kind of ['ad', 'keys', 'source']) {
    let listener
    const messages = []
    const v = {
      readyState: 4,
      videoWidth: 1280,
      duration: kind === 'source' ? 500 : 200,
      mediaKeys: kind === 'keys' ? {} : null,
      captureStream() {
        throw Error('No debe iniciarse')
      },
    }
    const parent = { postMessage: (m) => messages.push(m) }
    const window = {
      addEventListener: (_, fn) => {
        listener = fn
      },
    }
    const origin = 'https://editor.example.org'
    const document = { querySelector: (q) => (q.includes('.ad-') ? (kind === 'ad' ? {} : null) : v) }
    vm.runInNewContext(addOn.replace('__STUDIO_ORIGIN__', origin), {
      window,
      document,
      location: { origin: 'https://www.youtube.com', pathname: '/embed/X_testClip1' },
      parent,
      top: parent,
      AbortController,
      performance,
    })
    listener({
      source: parent,
      origin,
      data: {
        channel: 'clipsese-frames-v1',
        nonce: 'a'.repeat(36),
        kind: 'segment',
        id: 'X_testClip1',
        a: 5,
        b: 10,
        duration: 200,
      },
    })
    await new Promise((r) => setImmediate(r))
    assert.equal(messages[0]?.kind, 'error')
    assert.match(messages[0].message, /anuncio|no permite|Cambió/)
  }
})
