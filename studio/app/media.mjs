import { remoteReader } from './remote.mjs'
import { batches, exportPlan, fps, rate, checkOutput } from './export.mjs'
import { cropRects } from './cutting.mjs'
import { clamp, round } from './engine.mjs'
const media = () => import('./mediabunny.mjs')
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })
export function size(aspect, q) {
  return aspect === '9:16' ? [q, (q * 16) / 9] : aspect === '16:9' ? [(q * 16) / 9, q] : [q, q]
}
export function titleImage(title, style, aspect, q) {
  if (!title.trim()) return null
  let [w, h] = size(aspect, q),
    bw = Math.round(w * 0.88),
    font = Math.round(Math.min(w, h) * 0.079)
  const tmp = canvas(1, 1).getContext('2d')
  let parts = title.trim().toUpperCase().split(/\s+/),
    rows
  while (font > 10) {
    tmp.font = '800 ' + font + 'px Strong, Impact, sans-serif'
    rows = ['']
    for (const t of parts) {
      let l = rows.length - 1
      if (rows[l] && tmp.measureText(rows[l] + ' ' + t).width > bw * 0.9) rows.push(t)
      else rows[l] = (rows[l] + ' ' + t).trim()
    }
    if (rows.length <= 2 && rows.every((t) => tmp.measureText(t).width <= bw * 0.9)) break
    font -= 2
  }
  const bh = Math.round((rows.length + 0.62) * font),
    img = canvas(bw, bh),
    c = img.getContext('2d')
  c.fillStyle = style === 'stamp' ? '#caff49' : style === 'glass' ? '#101829b5' : '#080b0ef0'
  c.beginPath()
  c.roundRect(0, 0, bw, bh, font * 0.17)
  c.fill()
  c.fillStyle = '#caff49'
  if (style === 'broadcast') c.fillRect(0, 0, font * 0.17, bh)
  if (style === 'line') c.fillRect(0, bh - font * 0.1, bw, font * 0.1)
  c.fillStyle = style === 'stamp' ? '#080b0e' : '#fff'
  c.textBaseline = 'middle'
  c.font = tmp.font
  c.textAlign = 'center'
  rows.forEach((t, i) =>
    c.fillText(t, bw / 2, bh / 2 + (i - (rows.length - 1) / 2) * font - font * 0.03, bw * 0.91),
  )
  return img
}
export function draw(c, source, edit, time) {
  const w = c.canvas.width,
    h = c.canvas.height,
    sw = source.videoWidth || source.width,
    sh = source.videoHeight || source.height
  if (!sw || !sh) return
  c.fillStyle = '#0b0e13'
  c.fillRect(0, 0, w, h)
  for (const rect of cropRects(sw, sh, w, h, edit.layout, edit.zones)) c.drawImage(source, ...rect)
  for (const im of edit.images) {
    if (time + 1e-6 < im.a || time >= im.b || !im.img) continue
    let iw = w * im.w,
      ih = (iw * im.img.height) / im.img.width
    c.drawImage(im.img, w * im.x - iw / 2, h * im.y - ih / 2, iw, ih)
  }
  if (edit.captions === 'none') return
  const cue = edit.cues.find((u) => time >= u.a && time < u.b)
  if (!cue) return
  let font = Math.floor(Math.min(w, h) * 0.061),
    rows = ['']
  c.font = '900 ' + font + 'px Text, Arial, sans-serif'
  let txt = edit.captions === 'pop' ? cue.text.toUpperCase() : cue.text
  for (const word of txt.split(/\s+/)) {
    if (rows.at(-1) && c.measureText(rows.at(-1) + ' ' + word).width > w * 0.84) rows.push(word)
    else rows[rows.length - 1] = (rows.at(-1) + ' ' + word).trim()
  }
  c.fillStyle = edit.captions === 'pop' ? '#caff49' : 'white'
  c.strokeStyle = '#050709'
  c.lineWidth = font * 0.13
  c.lineJoin = 'round'
  c.textBaseline = 'middle'
  c.textAlign = 'center'
  rows.forEach((row, i) => {
    const y = h * edit.capY + (i - (rows.length - 1) / 2) * font * 1.08
    c.strokeText(row, w / 2, y, w * 0.89)
    c.fillText(row, w / 2, y, w * 0.89)
  })
}
function check(sig) {
  if (sig.aborted) throw new DOMException('Cancelado', 'AbortError')
}
async function load(file, signal) {
  const m = await media()
  const source = file.remote ? new m.CustomSource(remoteReader(file, signal)) : new m.BlobSource(file)
  const input = new m.Input({ source, formats: file.remote ? [m.MP4, m.QTFF] : m.ALL_FORMATS })
  try {
    const audio = await input.getPrimaryAudioTrack(),
      video = await input.getPrimaryVideoTrack()
    return { input, m, audio, video }
  } catch (err) {
    input.dispose()
    throw err
  }
}
async function samples(sink, a, b, hz, channels, sig) {
  let count = Math.max(1, Math.round((b - a) * hz)),
    planes = Array.from({ length: channels }, () => new Float32Array(count))
  if (!sink) return planes
  for await (const { buffer, timestamp } of sink.buffers(a, b)) {
    check(sig)
    const lo = Math.max(0, Math.round((timestamp - a) * hz)),
      hi = Math.min(count, Math.round((timestamp - a + buffer.duration) * hz))
    const source = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, k) =>
      buffer.getChannelData(k),
    )
    for (let i = lo; i < hi; i++) {
      const j = clamp(Math.round((a + i / hz - timestamp) * buffer.sampleRate), 0, buffer.length - 1)
      if (channels === 1) planes[0][i] = (source[0][j] + source.at(-1)[j]) * 0.5
      else {
        planes[0][i] = source[0][j]
        planes[1][i] = source.at(-1)[j]
      }
    }
  }
  return planes
}
const level = (pcm) => {
  let env = []
  for (let i = 0; i < pcm.length; i += 4000) {
    let p = 0,
      n = Math.min(pcm.length - i, 4000)
    for (let j = i; j < i + n; j++) p += pcm[j] * pcm[j]
    env.push(clamp(Math.round((10 * Math.log10(p / n + 1e-10) + 55) * 2), 0, 100))
  }
  return env
}
export async function analyzeFile(
  file,
  duration,
  language,
  sig,
  emit,
  onlyWave = false,
  ranges = [{ a: 0, b: duration }],
) {
  let worker, input
  try {
    const data = await load(file, sig)
    input = data.input
    if (!data.audio || !(await data.audio.canDecode()))
      throw Error('Este navegador no puede leer el audio. Prueba la grabación en MP4 con audio AAC.')
    const sink = new data.m.AudioBufferSink(data.audio)
    const call = (data, transfers = []) =>
      new Promise((ok, fail) => {
        const stop = () => {
          worker.terminate()
          fail(new DOMException('Cancelado', 'AbortError'))
        }
        const done = (x) => {
          sig.removeEventListener('abort', stop)
          x.error ? fail(Error(x.error)) : ok(x)
        }
        sig.addEventListener('abort', stop, { once: true })
        worker.onmessage = (e) => (e.data.stage ? emit({ stage: e.data.stage }) : done(e.data))
        worker.onerror = () =>
          done({ error: 'No se pudo abrir Whisper. Revisa tu conexión y pulsa Transcribir video.' })
        worker.postMessage(data, transfers)
      })
    if (!onlyWave) {
      check(sig)
      emit({ stage: 'Preparando Whisper en el dispositivo' })
      worker = new Worker('/speech.mjs', { type: 'module' })
      await call({ init: true })
    }
    const step = onlyWave ? 60 : 26
    for (const range of ranges)
      for (let pos = range.a; pos < range.b; pos += step) {
        check(sig)
        let stop = Math.min(range.b, pos + step),
          a = Math.max(0, pos - (onlyWave ? 0 : 1)),
          b = Math.min(duration, stop + (onlyWave ? 0 : 1))
        let [pcm] = await samples(sink, a, b, 16000, 1, sig)
        const energy = level(
          pcm.subarray(Math.round((pos - a) * 16000), Math.round((stop - a) * 16000)),
        )
        let words = []
        if (!onlyWave && Math.max(...energy) > 17) {
          emit({ stage: 'Transcribiendo en el dispositivo' })
          let r = await call({ pcm, lang: language }, [pcm.buffer])
          words = r.words
            .map(([x, y, t]) => [
              round(a + (x || 0)),
              round(Math.min(b, a + (y ?? (x || 0) + 0.55))),
              t,
              1,
            ])
            .filter(([x, y, t]) => t && y > x && (x + y) / 2 >= pos && (x + y) / 2 < stop)
        }
        check(sig)
        emit({ words, energy, energyAt: Math.floor(pos * 4), a: pos, b: stop })
      }
  } finally {
    worker?.terminate()
    input?.dispose()
  }
}

// Only consume the chosen file. No screen, microphone, player or tab streams.
export async function encode(file, edit, sig, progress, format = 'mp4') {
  const plan = exportPlan(edit.spans)
  const count = plan.at(-1).last
  const { input, m, audio, video } = await load(file, sig)
  const mp4 = format === 'mp4'
  const videoCodec = mp4 ? 'avc' : 'vp8'
  const audioCodec = mp4 ? 'aac' : 'opus'
  let output
  try {
    check(sig)
    const [width, height] = size(edit.aspect, edit.quality)
    const bitrate = edit.quality === 1080 ? 8100000 : 4300000
    const audioSettings = { sampleRate: rate, numberOfChannels: 2, bitrate: 160000 }
    if (!video || !(await video.canDecode()) || (audio && !(await audio.canDecode())))
      throw Error(
        'El navegador no pudo leer el video o el audio. Prueba el MP4 de YouTube Studio en Chrome o Safari actualizado.',
      )
    if (mp4 && audio && !(await m.canEncodeAudio('aac', audioSettings))) {
      const { registerAacEncoder } = await import('./aac.mjs')
      registerAacEncoder()
    }
    const canWrite = async (v, a) =>
      (await m.canEncodeVideo(v, { width, height, bitrate, frameRate: fps })) &&
      (!audio || (await m.canEncodeAudio(a, audioSettings)))
    if (!(await canWrite(videoCodec, audioCodec))) {
      const err = Error(
        'Tu navegador no puede generar ' +
          format.toUpperCase() +
          ' con esta resolución. Prueba en Chrome o Safari actualizado.',
      )
      err.webm = mp4 && (await canWrite('vp8', 'opus'))
      throw err
    }
    const c = canvas(width, height),
      ctx = c.getContext('2d', { alpha: false })
    const sink = new m.CanvasSink(video, { poolSize: 2 }),
      snd = audio ? new m.AudioBufferSink(audio) : null
    const frames = new m.CanvasSource(c, {
      codec: videoCodec,
      bitrate,
      keyFrameInterval: 2,
      latencyMode: 'quality',
    })
    const ab = snd ? new m.AudioBufferSource({ codec: audioCodec, bitrate: 160000 }) : null
    const target = new m.BufferTarget()
    output = new m.Output({
      target,
      format: mp4 ? new m.Mp4OutputFormat({ fastStart: 'in-memory' }) : new m.WebMOutputFormat(),
    })
    output.addVideoTrack(frames, { frameRate: fps })
    if (ab) output.addAudioTrack(ab)
    await output.start()
    // Keep a single decoder pass per cut, including clips with long intervals
    // between key frames. Limit working audio buffers to 2.5 seconds.
    const firstImage = await video.getFirstTimestamp()
    for (const part of plan) {
      check(sig)
      const blocks = Array.from(batches([part]))
      const times = blocks.flatMap((block) => block.times)
      // Some MP4s begin with a small audio lead before the first image.
      if (firstImage > times[0] && firstImage - part.a <= 0.15 && firstImage < part.b) {
        for (let i = 0; i < times.length && times[i] < firstImage; i++) times[i] = firstImage
      }
      let frame = part.first,
        index = 0
      for await (const result of sink.canvasesAtTimestamps(times)) {
        check(sig)
        if (!result || !result.canvas.width || !result.canvas.height)
          throw Error('Falta imagen en un tramo. Comprueba que el MP4 esté completo.')
        draw(ctx, result.canvas, edit, frame / fps)
        await frames.add(frame / fps, 1 / fps)
        frame++
        if (frame % 5 === 0) progress(Math.min(99, Math.round((frame / count) * 100)))
        const batch = blocks[index]
        if (frame === batch.stop) {
          if (ab) {
            const pcm = await samples(snd, batch.from, batch.to, rate, 2, sig)
            const buffer = new AudioBuffer({
              sampleRate: rate,
              numberOfChannels: 2,
              length: batch.length,
            })
            pcm.forEach((p, i) => buffer.copyToChannel(p.subarray(0, buffer.length), i))
            await ab.add(buffer)
          }
          index++
        }
      }
      if (frame !== part.last) throw Error('Faltan fotogramas en el tramo.')
    }
    frames.close()
    ab?.close()
    check(sig)
    await output.finalize()
    output = null
    check(sig)
    const blob = new Blob([target.buffer], { type: 'video/' + format })
    await verify(blob, count / fps, [width, height], !!audio)
    check(sig)
    return { blob, hasAudio: !!audio }
  } finally {
    if (output) await output.cancel().catch(() => {})
    input.dispose()
  }
}
function once(v, type, sig, ms = 30000) {
  return new Promise((ok, fail) => {
    const finish = (e) => {
      clearTimeout(timer)
      v.removeEventListener(type, finish)
      v.removeEventListener('error', err)
      sig?.removeEventListener('abort', err)
      e === true ? fail(Error('No se pudo leer el video.')) : ok()
    }
    const err = () => finish(true),
      timer = setTimeout(err, ms)
    v.addEventListener(type, finish, { once: true })
    v.addEventListener('error', err, { once: true })
    sig?.addEventListener('abort', err, { once: true })
  })
}
export async function fileMeta(file, signal) {
  if (file.remote) {
    const { input, video, audio } = await load(file, signal)
    try {
      if (!video || !(await video.canDecode()))
        throw Error('Este navegador no pudo abrir la imagen del MP4.')
      if (!audio || !(await audio.canDecode()))
        throw Error('El enlace no aporta una pista de audio compatible.')
      const duration = (await input.getDurationFromMetadata()) ?? (await input.computeDuration())
      const width = await video.getDisplayWidth(),
        height = await video.getDisplayHeight()
      if (!Number.isFinite(duration) || duration <= 0 || !width || !height)
        throw Error('No se pudo comprobar la duración del video.')
      return { width, height, duration }
    } finally {
      input.dispose()
    }
  }
  const obj = URL.createObjectURL(file),
    v = document.createElement('video')
  try {
    v.preload = 'metadata'
    v.playsInline = true
    v.src = obj
    await once(v, 'loadedmetadata')
    if (!Number.isFinite(v.duration) || !v.videoWidth) throw Error('Prueba un MP4 con H.264 y AAC.')
    return { duration: v.duration, width: v.videoWidth, height: v.videoHeight }
  } finally {
    v.removeAttribute('src')
    v.load()
    URL.revokeObjectURL(obj)
  }
}
export async function verify(blob, duration, dimensions, needsAudio) {
  if (!blob?.size) throw Error('El clip está vacío.')
  const info = await fileMeta(blob)
  const { input, video, audio } = await load(blob)
  try {
    const videoDuration = await video?.computeDuration()
    const audioDuration = await audio?.computeDuration()
    checkOutput({ ...info, videoDuration, audioDuration }, duration, dimensions, needsAudio)
  } finally {
    input.dispose()
  }
}
