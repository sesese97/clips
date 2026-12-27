// A single output clock for video, captions, overlays and sound. Preserve repeats
// and the order of the edit, even when the source times go backwards.
export const fps = 30
export const rate = 48000
export const samplesPerFrame = rate / fps

export function exportPlan(spans, duration = Infinity) {
  if (!Array.isArray(spans) || !spans.length || spans.length > 60)
    throw Error('Selecciona entre 1 y 60 tramos.')
  let elapsed = 0
  return spans.map(({ a, b }, i) => {
    const start = Math.round(a * 100)
    const end = Math.round(b * 100)
    if (!Number.isFinite(a + b) || a < 0 || end - start < 10)
      throw Error('Revisa los tiempos del tramo ' + (i + 1) + '.')
    if (b > duration + 0.02)
      throw Error(
        'El video termina antes del final del tramo ' +
          (i + 1) +
          '. Elige el video completo. Conservamos tus cortes.',
      )
    const first = Math.round((elapsed * fps) / 100)
    elapsed += end - start
    if (elapsed > 18000) throw Error('El montaje supera los 3 minutos.')
    return { a, b, first, last: Math.round((elapsed * fps) / 100) }
  })
}
export function* batches(parts) {
  for (const { a, b, first, last } of parts) {
    for (let frame = first; frame < last; frame += 75) {
      const stop = Math.min(last, frame + 75)
      const times = Array.from({ length: stop - frame }, (_, i) =>
        Math.min(b - 0.00001, a + (frame - first + i + 0.5) / fps),
      )
      yield {
        frame,
        stop,
        times,
        from: a + (frame - first) / fps,
        to: Math.min(b, a + (stop - first) / fps),
        length: (stop - frame) * samplesPerFrame,
      }
    }
  }
}

export function checkOutput(
  { width, height, duration, videoDuration, audioDuration },
  expected,
  size,
  needsAudio,
) {
  if (width !== size[0] || height !== size[1])
    throw Error('El encuadre del archivo no coincide con tu selección.')
  if (![duration, videoDuration].every((t) => Number.isFinite(t) && Math.abs(t - expected) < 0.15))
    throw Error('El video no contiene toda la duración del montaje.')
  if (needsAudio && (!Number.isFinite(audioDuration) || Math.abs(audioDuration - expected) > 0.15))
    throw Error('No se pudo conservar el audio completo del montaje.')
}

export function clipName(title, ext) {
  const clean = title
    .trim()
    .replace(/[^0-9\p{L} _-]/gu, '')
    .trim()
    .slice(0, 70)
  const reserved = /^(con|prn|aux|nul|com\d|lpt\d)$/i
  return (!clean || reserved.test(clean) ? 'ClipSese' : clean) + '.' + ext
}
