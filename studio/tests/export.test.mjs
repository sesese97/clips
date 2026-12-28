import test from 'node:test'
import assert from 'node:assert/strict'
import { exportPlan, batches, checkOutput, rate, fps, clipName } from '../app/export.mjs'
import { readRecipe } from '../app/recipe.mjs'
import { readFileSync } from 'node:fs'

test('Tres cortes discontinuos de 1:42 generan 3060 cuadros y 102 segundos de audio', () => {
  const item = readRecipe(
    '#yt=X_testClip1&dur=139&cuts=3.5-31.5,45-83,99-135&mode=pack&title=HIT+DE+PRUEBA',
  )
  const parts = exportPlan(item.parts, 139)
  assert.deepEqual(
    parts.map((p) => [p.first, p.last]),
    [
      [0, 840],
      [840, 1980],
      [1980, 3060],
    ],
  )
  const blocks = [...batches(parts)]
  const frames = blocks.flatMap((x) => x.times)
  assert.equal(frames.length, 102 * fps)
  assert.equal(
    blocks.reduce((n, b) => n + b.length, 0),
    102 * rate,
  )
  for (const { a, b, first, last } of parts) {
    assert.ok(frames.slice(first, last).every((t) => t >= a && t < b))
    assert.ok(
      blocks
        .filter((v) => v.frame >= first && v.frame < last)
        .every((v) => v.from >= a && v.to <= b && v.length <= 120000),
    )
  }
})

test('El exportador respeta el orden elegido y la repetición de un tramo sin unir los huecos', () => {
  const parts = exportPlan([
    { a: 78, b: 79 },
    { a: 12, b: 14 },
    { a: 78, b: 79 },
  ])
  assert.deepEqual(
    [...batches(parts)].map((b) => [b.from, b.to, b.frame, b.stop]),
    [
      [78, 79, 0, 30],
      [12, 14, 30, 90],
      [78, 79, 90, 120],
    ],
  )
})

test('60 fragmentos redondean sus límites en conjunto, manteniendo sincronía con el audio', () => {
  const parts = exportPlan(Array.from({ length: 60 }, (_, i) => ({ a: 5 * i, b: 5 * i + 0.12 })))
  const blocks = [...batches(parts)]
  assert.equal(blocks.at(-1).stop, 216)
  assert.equal(
    blocks.reduce((sum, x) => sum + x.length, 0),
    345600,
  )
  assert.ok(blocks.every(({ frame, stop }, i) => stop > frame && (!i || frame === blocks[i - 1].stop)))
})

test('Un archivo más corto, un tiempo inválido o un montaje de más de tres minutos no sustituyen el original', () => {
  const ok = [
    { a: 7, b: 15 },
    { a: 70, b: 90 },
  ]
  assert.throws(() => exportPlan(ok, 85), /tramo 2/)
  assert.equal(exportPlan(ok, 90).length, 2)
  assert.throws(() => exportPlan([{ a: 0, b: 180.01 }]), /3 minutos/)
  for (const spans of [
    [],
    [{ a: -1, b: 20 }],
    [{ a: 3, b: 3 }],
    [{ a: NaN, b: 23 }],
    Array(61).fill({ a: 3, b: 4 }),
  ])
    assert.throws(() => exportPlan(spans))
})

test('Se comprueban el formato, la duración del video y la pista de audio antes de descargar', () => {
  const info = { width: 720, height: 1280, duration: 102.02, videoDuration: 102, audioDuration: 102.03 }
  const run = (patch = {}) => checkOutput({ ...info, ...patch }, 102, [720, 1280], true)
  run()
  assert.throws(() => run({ height: 720 }), /encuadre/)
  assert.throws(() => run({ videoDuration: 101.7 }), /duración/)
  assert.throws(() => run({ audioDuration: undefined }), /audio/)
  assert.throws(() => run({ audioDuration: 48 }), /audio/)
  checkOutput({ ...info, audioDuration: undefined }, 102, [720, 1280], false)
})
test('El archivo final usa el título y una sola extensión', () => {
  assert.equal(clipName('¿HIT de Josh Allen?', 'mp4'), 'HIT de Josh Allen.mp4')
  assert.equal(clipName('###', 'mp4'), 'ClipSese.mp4')
  assert.equal(clipName('CON', 'mp4'), 'ClipSese.mp4')
})

test('Elegir y exportar un archivo nunca invoca el grabador de pantalla ni el reproductor de la plataforma', () => {
  const ui = readFileSync(new URL('../app/page.jsx', import.meta.url), 'utf8')
  const media = readFileSync(new URL('../app/media.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(
    ui + media,
    /recordLink|MediaRecorder|getDisplayMedia|captureStream|Grabar con audio/,
  )
  assert.match(ui, /if \(textDuration\)/)
  assert.match(ui, /const ranges = union\(spans\)/)
  assert.match(ui, /Omitir subtítulos y crear MP4/)
  assert.match(
    ui,
    /if \(exportNow && dur\) await exportClip\(f, 'mp4', missingText && makeText \? m.duration : 0\)/,
  )
  assert.match(ui, /await encode\(sourceFile, renderEdit, sig, P, ext\)/)
})
