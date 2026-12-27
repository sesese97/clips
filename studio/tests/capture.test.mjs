import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { intactFrame, isolatePlayer, requestTab, sameTab } from '../app/tab.mjs'
import { StereoRing, timeline, writeParts, frameLimit } from '../app/recordLink.mjs'

test('No estira una línea o un fotograma recortado al desplazar la página', () => {
  for (const [w, h] of [
    [640, 4],
    [960, 0],
    [640, 170],
    [1920, 105],
    [0, 0],
    [54, 32],
    [640, 480],
  ])
    assert.equal(intactFrame(w, h), false)
  assert.ok(intactFrame(667, 375) && intactFrame(1920, 1080))
})
test('Se exige identidad de la pestaña local y sonido en la exportación', async () => {
  const v = {
    getSettings: () => ({ displaySurface: 'browser' }),
    getCaptureHandle: () => ({ handle: 'correcta' }),
    stop() {
      stopped++
    },
  }
  let stopped = 0
  assert.ok(sameTab(v, 'correcta'))
  assert.equal(sameTab({ ...v, getSettings: () => ({ displaySurface: 'monitor' }) }, 'correcta'), false)
  const stream = { getTracks: () => [v], getVideoTracks: () => [v], getAudioTracks: () => [] }
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getDisplayMedia: async (options) => {
        assert.equal(options.systemAudio, 'exclude')
        assert.equal(options.video.cursor, 'never')
        return stream
      },
    },
  })
  try {
    await assert.rejects(requestTab('correcta', true, true), /Compartir audio/)
    assert.equal(stopped, 1)
    await assert.rejects(requestTab('otra', true, true), /ClipSese/)
    assert.equal(stopped, 2)
  } finally {
    delete navigator.mediaDevices
  }
})
test('Se captura el elemento aislado y solo como alternativa su región', async () => {
  const host = {},
    order = []
  globalThis.window = {
    RestrictionTarget: { fromElement: async (e) => e },
    CropTarget: { fromElement: async (e) => e },
  }
  try {
    const track = {
      restrictTo: async (h) => {
        assert.equal(h, host)
        order.push(1)
      },
      cropTo: async (h) => {
        assert.equal(h, host)
        order.push(2)
      },
    }
    assert.equal(await isolatePlayer(track, host), 'element')
    track.restrictTo = async () => {
      throw Error('No disponible')
    }
    assert.equal(await isolatePlayer(track, host), 'region')
    assert.deepEqual(order, [1, 2])
    await assert.rejects(isolatePlayer({}, host), /aislar/)
  } finally {
    delete globalThis.window
  }
})
test('El trabajo de audio de la pestaña produce estéreo sin intercambiar canales', () => {
  const code = readFileSync(new URL('../public/clip-audio.js', import.meta.url), 'utf8')
  let worklet,
    output = []
  vm.runInNewContext(code, {
    sampleRate: 48000,
    AudioWorkletProcessor: class {
      constructor() {
        this.port = { postMessage: (x) => output.push(x) }
      }
    },
    registerProcessor: (name, processor) => {
      assert.equal(name, 'clip-stereo')
      worklet = new processor()
    },
  })
  for (let i = 0; i < 15; i++)
    worklet.process([[new Float32Array(128).fill(0.25), new Float32Array(128).fill(-0.5)]], [[]])
  assert.equal(output.length, 2)
  assert.ok(
    output.every(
      (p) =>
        p.left.length === 960 && p.left.every((x) => x === 0.25) && p.right.every((x) => x === -0.5),
    ),
  )
})
test('Se descartan las muestras de audio antiguas sin perder el orden del fragmento', () => {
  const r = new StereoRing(8)
  for (let i of [0, 3, 6, 9])
    r.push({
      left: new Float32Array([i, i + 1, i + 2]),
      right: new Float32Array([i + 1, i + 2, i + 3]),
    })
  assert.deepEqual(
    r.read(5, 6).map((a) => [...a]),
    [
      [5, 6, 7, 8, 9, 10],
      [6, 7, 8, 9, 10, 11],
    ],
  )
  assert.throws(() => r.read(3, 2), /sincronía/)
  assert.throws(() => r.read(10, 3), /sincronía/)
})

async function simulate({
  spans = [
    { a: 12, b: 14 },
    { a: 5, b: 6 },
  ],
  silent = false,
  muted = false,
  interrupt = Infinity,
  videoWidth = 1280,
  videoHeight = 720,
} = {}) {
  const ring = new StereoRing()
  let t = 0,
    time = 0,
    playing = false,
    frames = [],
    samples = 0,
    sections = [],
    max = 0,
    k = 0
  const player = {
    sample: () => ({ playing, time, muted }),
    pause: () => {
      playing = false
    },
    play: () => {
      playing = true
    },
    seek: (v) => {
      time = v
      k++
    },
  }
  const tick = () => {
    t += 10
    const active = playing && spans[k - 1]?.a <= time + 0.00001 && time < spans[k - 1]?.b - 0.00001
    const value = silent ? 0 : active ? k : -1
    const left = new Float32Array(480).fill(value)
    ring.push({ left, right: left })
    if (playing) time = Math.round((time + 0.01) * 1000) / 1000
  }
  const encoder = {
    frame: async (_, i) => {
      assert.equal(i, frames.length)
      frames.push(time)
    },
    audio: async ([l, r]) => {
      samples += l.length
      assert.equal(l.length, r.length)
      for (const v of l) {
        if (sections.at(-1) !== v) sections.push(v)
        max = Math.max(max, v)
      }
    },
  }
  const count = await writeParts({
    player,
    ring,
    encoder,
    video: { videoWidth, videoHeight, readyState: 4 },
    parts: timeline(spans),
    check: () => {
      if (t >= interrupt) throw new Error('cancelada')
    },
    progress: () => {},
    status: () => {},
    now: () => t,
    tick,
  })
  return { count, frames, samples, max, sections }
}
test('Se unen cortes en orden inverso y se omite el audio previo a cada inicio', async () => {
  const out = await simulate()
  assert.equal(out.count, 90)
  assert.equal(out.samples, 3 * 48000)
  assert.deepEqual(out.sections, [1, 2])
  assert.ok(out.frames.slice(0, 60).every((t) => t >= 12 && t <= 14))
  assert.ok(out.frames.slice(60).every((t) => t >= 5 && t <= 6))
})
test('El montaje de 1:42 produce 3060 cuadros y 102 s de audio con cuatro tramos', async () => {
  const out = await simulate({
    spans: [
      { a: 6, b: 33 },
      { a: 7, b: 32 },
      { a: 8, b: 33 },
      { a: 9, b: 34 },
    ],
  })
  assert.equal(out.count, 3060)
  assert.equal(out.samples, 102 * 48000)
  assert.deepEqual(out.sections, [1, 2, 3, 4])
})
test('Los cuadros se redondean sobre el montaje entero, sin acumular error en 60 cortes', () => {
  const parts = timeline(Array.from({ length: 60 }, (_, i) => ({ a: i, b: i + 0.115 })))
  assert.equal(parts.at(-1).last, 207)
  assert.equal(parts[0].lead, 0)
  assert.equal(frameLimit(parts[19], 18), parts[19].first)
  assert.equal(frameLimit(parts[19], 22), parts[19].last)
})
test('No se ofrece una descarga sin sonido, sin imagen completa o cancelada', async () => {
  await assert.rejects(simulate({ silent: true }), /No llegó sonido/)
  await assert.rejects(simulate({ muted: true }), /Activa el sonido/)
  await assert.rejects(simulate({ videoHeight: 15 }), /imagen/)
  await assert.rejects(simulate({ interrupt: 5200 }), /cancelada/)
})

import { readRecipe } from '../app/recipe.mjs'
test('Se reabre un enlace de cortes anterior y se respetan los tiempos y el título', () => {
  const x = readRecipe(
    '#yt=X_testClip1&dur=2311&cuts=6-33,7-32,8-33,9-34&mode=pack&title=HIT+DE+PRUEBA',
  )
  assert.equal(x.parts.length, 4)
  assert.equal(timeline(x.parts).at(-1).last, 3060)
  assert.equal(x.title, 'HIT DE PRUEBA')
  assert.equal(x.design, undefined)
  assert.equal(readRecipe('#tw=1234&cuts=0-184'), null)
  assert.equal(readRecipe('#yt=incorrecto&cuts=0-45'), null)
})
test('Los nuevos enlaces conservan el encuadre y formato, sin imágenes ni texto privado', () => {
  const design = {
    layout: 'pack',
    aspect: '9:16',
    quality: 1080,
    cap: 'white',
    zones: [
      { x: 0.33, y: 0.55, z: 1.4 },
      { x: 0.72, y: 0.2, z: 2 },
    ],
    imgs: ['prueba'],
    raw: 'uno',
  }
  const item = readRecipe(
    '#tw=999000&mode=pack&dur=160&cuts=4-18&design=' + encodeURIComponent(JSON.stringify(design)),
  )
  assert.deepEqual(item.design.zones, design.zones)
  assert.equal(item.design.quality, 1080)
  assert.equal(item.design.cap, 'white')
  assert.equal(item.design.imgs, undefined)
  assert.equal(item.design.raw, undefined)
})
