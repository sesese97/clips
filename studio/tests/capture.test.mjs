import test from 'node:test'
import assert from 'node:assert/strict'
import { intactFrame, isolatePlayer, requestTab, sameTab } from '../app/tab.mjs'
import { exportPlan } from '../app/export.mjs'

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
test('Se exige identidad de la pestaña local y sonido para transcribir', async () => {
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
    await assert.rejects(requestTab('correcta', true), /Compartir audio/)
    assert.equal(stopped, 1)
    await assert.rejects(requestTab('otra', true), /ClipSese/)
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
import { readRecipe } from '../app/recipe.mjs'
test('Se reabre un enlace de cortes anterior y se respetan los tiempos y el título', () => {
  const x = readRecipe(
    '#yt=X_testClip1&dur=2311&cuts=6-33,7-32,8-33,9-34&mode=pack&title=HIT+DE+PRUEBA',
  )
  assert.equal(x.parts.length, 4)
  assert.equal(exportPlan(x.parts).at(-1).last, 3060)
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
