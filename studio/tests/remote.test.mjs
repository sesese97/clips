import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mp4Link, fetchBytes, remoteFile, remoteReader } from '../app/remote.mjs'
import { publicVideo } from '../worker/source.ts'
import { readRecipe } from '../app/recipe.mjs'
import { exportPlan } from '../app/export.mjs'
import { total } from '../app/engine.mjs'

const id = 'xTestAudi00'
const candidate = {
  url: 'https://sample.googlevideo.com/videoplayback?sample=1',
  mimeType: 'video/mp4; codecs="avc1.640028, mp4a.40.2"',
  height: 720,
}
const info = {
  videoDetails: { videoId: id },
  playabilityStatus: { status: 'OK' },
  streamingData: { formats: [candidate] },
}
test('Solo se comprueba una fuente explícita y completa del mismo video del enlace', () => {
  assert.equal(publicVideo(info, id, 'es'), candidate.url)
  assert.equal(publicVideo(info, 'cambio12345', 'es'), undefined)
  for (const patch of [
    { signatureCipher: 'x' },
    { drmFamilies: ['x'] },
    { mimeType: 'video/mp4; codecs="avc1"' },
    { url: 'https://example.com/videoplayback' },
    { url: 'https://example.googlevideo.com/otro' },
    { audioTrack: { id: 'ar', audioIsDefault: false } },
  ]) {
    assert.equal(
      publicVideo({ ...info, streamingData: { formats: [{ ...candidate, ...patch }] } }, id, 'es'),
      undefined,
    )
  }
  assert.equal(
    publicVideo({ ...info, playabilityStatus: { status: 'LOGIN_REQUIRED' } }, id, 'es'),
    undefined,
  )
  assert.equal(
    publicVideo({ ...info, streamingData: { adaptiveFormats: [candidate] } }, id, 'es'),
    undefined,
  )
})
test('Un reproductor, una dirección local o una página HTML no cuentan como video conectado', async (t) => {
  assert.equal(mp4Link('https://example.com/largo.mp4?t=123'), 'https://example.com/largo.mp4?t=123')
  for (const url of [
    'https://youtu.be/example',
    'http://example.com/x.mp4',
    'https://127.0.0.1/test.mp4',
    'https://foo:bar@example.com/x.mp4',
    'file:///s.mp4',
    'https://example.com/archivo.txt',
  ])
    assert.equal(mp4Link(url), null)
  const stub = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('ERROR', { headers: { 'Content-Type': 'text/html' } }),
  )
  await assert.rejects(remoteFile('https://example.com/video.mp4'), /leer el MP4/)
  assert.equal(stub.mock.callCount(), 1)
})
test('El lector usa rangos exactos sin enviar cookies y cancela las solicitudes al cerrar', async (t) => {
  let reads = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.credentials, 'omit')
    assert.equal(init.referrerPolicy, 'no-referrer')
    assert.equal(init.redirect, 'error')
    init.signal.throwIfAborted()
    const [, a, b] = init.headers.Range.match(/^bytes=(\d+)-(\d+)$/).map(Number)
    reads.push([a, b])
    let bytes = new Uint8Array(b - a + 1)
    if (!a) bytes.set([102, 116, 121, 112], 4)
    return new Response(bytes, {
      status: 206,
      headers: { 'Content-Range': 'bytes ' + a + '-' + b + '/830000000', 'Content-Type': 'video/mp4' },
    })
  })
  const file = await remoteFile('https://video.example.org/video.mp4')
  const src = remoteReader(file)
  assert.equal(src.getSize(), 830000000)
  assert.equal((await src.read(805000001, 805000010)).length, 9)
  assert.deepEqual(reads, [
    [0, 15],
    [805000001, 805000009],
  ])
  src.dispose()
  await assert.rejects(src.read(298, 308), { name: 'AbortError' })
})
test('Los servidores que omiten el rango o cambian el tamaño no causan una descarga completa', async (t) => {
  const mock = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(new Uint8Array(20), { status: 200, headers: { 'Content-Type': 'video/mp4' } }),
  )
  await assert.rejects(fetchBytes('https://example.com/a.mp4', 0, 20, 25), /leer el MP4/)
  mock.mock.mockImplementation(
    async () =>
      new Response(new Uint8Array(20), {
        status: 206,
        headers: { 'Content-Type': 'video/mp4', 'Content-Range': 'bytes 0-19/26' },
      }),
  )
  await assert.rejects(fetchBytes('https://example.com/a.mp4', 0, 20, 25), /leer el MP4/)
})
test('Un montaje recuperado conserva encuadre y duración y comparte exclusivamente el archivo final', () => {
  const design = {
    layout: 'pack',
    aspect: '9:16',
    quality: 1080,
    zones: [
      { x: 0.8, y: 0.5, z: 1 },
      { x: 0.37, y: 0.55, z: 1 },
    ],
  }
  const item = readRecipe(
    '#yt=' +
      id +
      '&mode=pack&dur=3600&cuts=1250.3-1368.0&design=' +
      encodeURIComponent(JSON.stringify(design)),
  )
  assert.equal(total(item.parts), 117.7)
  assert.equal(exportPlan(item.parts, 2310)[0].last, 3531)
  assert.deepEqual(item.design.zones, design.zones)
  const ui = readFileSync(new URL('../app/page.jsx', import.meta.url), 'utf8')
  assert.match(ui, /navigator\.share\(\{ files: \[result\.downloadable\] \}\)/)
  assert.doesNotMatch(ui, /Elegir video y crear MP4|<Overlay title="Descargar clip"/)
})
