import { clamp, total, round } from './engine.mjs'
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
  function zone(x, y, W, H, z) {
    const scale = Math.min(sw / W, sh / H) / z.z,
      cw = W * scale,
      ch = H * scale
    c.drawImage(
      source,
      clamp(z.x * sw - cw / 2, 0, sw - cw),
      clamp(z.y * sh - ch / 2, 0, sh - ch),
      cw,
      ch,
      x,
      y,
      W,
      H,
    )
  }
  if (edit.layout === 'fit') {
    const f = Math.min(w / sw, h / sh)
    c.drawImage(source, (w - sw * f) / 2, (h - sh * f) / 2, sw * f, sh * f)
  } else if (edit.layout === 'single') zone(0, 0, w, h, edit.zones[0])
  else {
    const r = edit.layout === 'pack' ? 0.4 : 0.5
    if (w > h) {
      zone(0, 0, w * r, h, edit.zones[0])
      zone(w * r, 0, w * (1 - r), h, edit.zones[1])
    } else {
      zone(0, 0, w, h * r, edit.zones[0])
      zone(0, h * r, w, h * (1 - r), edit.zones[1])
    }
  }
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
async function load(file) {
  const m = await media()
  const input = new m.Input({ source: new m.BlobSource(file), formats: m.ALL_FORMATS })
  const audio = await input.getPrimaryAudioTrack(),
    video = await input.getPrimaryVideoTrack()
  return { input, m, audio, video }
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
    const data = await load(file)
    input = data.input
    if (!data.audio || !(await data.audio.canDecode()))
      throw Error('Este navegador no puede decodificar la pista de audio. Puedes importar SRT o VTT.')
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
        worker.onerror = () => done({ error: 'No se pudo abrir Whisper. Puedes trabajar con un SRT.' })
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
export async function encode(file, edit, sig, progress) {
  let { input, m, audio, video } = await load(file)
  let output
  try {
    const [width, height] = size(edit.aspect, edit.quality)
    const bitrate = edit.quality === 1080 ? 8100000 : 4300000
    if (!(await m.canEncodeAudio('aac', { sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 }))) {
      const { registerAacEncoder } = await import('./aac.mjs')
      registerAacEncoder()
    }
    if (
      !video ||
      !(await video.canDecode()) ||
      !(await m.canEncodeVideo('avc', { width, height, bitrate, frameRate: 30 })) ||
      !(await m.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 160000 })) ||
      (audio && !(await audio.canDecode()))
    )
      throw Error('Este navegador no tiene codificador MP4 compatible.')
    const c = canvas(width, height),
      ctx = c.getContext('2d', { alpha: false })
    const sink = new m.CanvasSink(video, { poolSize: 2 }),
      snd = audio ? new m.AudioBufferSink(audio) : null
    const frames = new m.CanvasSource(c, {
      codec: 'avc',
      bitrate,
      keyFrameInterval: 2,
      latencyMode: 'quality',
    })
    const ab = new m.AudioBufferSource({ codec: 'aac', bitrate: 160000 })
    const target = new m.BufferTarget()
    output = new m.Output({ target, format: new m.Mp4OutputFormat({ fastStart: 'in-memory' }) })
    output.addVideoTrack(frames, { frameRate: 30 })
    output.addAudioTrack(ab)
    await output.start()
    let offset = 0,
      frame = 0,
      painted = 0
    for (const { a, b } of edit.spans) {
      let end = Math.round((offset + b - a) * 30)
      while (frame < end) {
        check(sig)
        let stop = Math.min(end, frame + 75),
          start = frame
        let times = Array.from({ length: stop - start }, (_, i) =>
          clamp(a + (start + i + 0.5) / 30 - offset, a, b - 0.00001),
        )
        const first = clamp(a + start / 30 - offset, a, b),
          last = Math.min(b, a + stop / 30 - offset)
        const pcm = await samples(snd, first, last, 48000, 2, sig)
        const buffer = new AudioBuffer({
          sampleRate: 48000,
          numberOfChannels: 2,
          length: (stop - start) * 1600,
        })
        pcm.forEach((p, i) => buffer.copyToChannel(p.subarray(0, buffer.length), i))
        let count = 0
        for await (const result of sink.canvasesAtTimestamps(times)) {
          check(sig)
          if (result) {
            draw(ctx, result.canvas, edit, frame / 30)
            painted++
            count++
          } else if (!count && frame < end - 1) throw Error('No se pudo leer un fotograma.')
          await frames.add(frame / 30, 1 / 30)
          frame++
          if (frame % 5 === 0)
            progress(Math.min(99, Math.round((frame / 30 / total(edit.spans)) * 100)))
        }
        if (frame !== stop) throw Error('Faltan fotogramas.')
        await ab.add(buffer)
      }
      offset += b - a
    }
    if (painted < frame * 0.95) throw Error('Faltan imágenes en el video.')
    frames.close()
    ab.close()
    check(sig)
    await output.finalize()
    output = null
    return new Blob([target.buffer], { type: 'video/mp4' })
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
export async function fileMeta(file) {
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
export async function verify(blob, duration) {
  if (!blob?.size) throw Error('El clip está vacío.')
  const info = await fileMeta(blob)
  if (!info.width || Math.abs(info.duration - duration) > Math.max(1.4, duration * 0.04))
    throw Error('Revisa la duración y el formato del video.')
}
export async function record(file, edit, sig, progress) {
  const type = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ].find((t) => window.MediaRecorder?.isTypeSupported(t))
  if (!type) throw Error('Este navegador no puede grabar el clip. Prueba otro navegador.')
  const ac = new AudioContext(),
    v = document.createElement('video'),
    url = URL.createObjectURL(file)
  const c = canvas(...size(edit.aspect, edit.quality)),
    ctx = c.getContext('2d'),
    stream = c.captureStream(30)
  let rec
  try {
    v.playsInline = true
    v.preload = 'auto'
    const sound = ac.createMediaStreamDestination()
    ac.createMediaElementSource(v).connect(sound)
    stream.addTrack(sound.stream.getAudioTracks()[0])
    const chunks = []
    rec = new MediaRecorder(stream, {
      mimeType: type,
      videoBitsPerSecond: 4400000,
      audioBitsPerSecond: 160000,
    })
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    await ac.resume()
    v.src = url
    await once(v, 'loadeddata', sig)
    let offset = 0
    for (const { a, b } of edit.spans) {
      check(sig)
      if (Math.abs(v.currentTime - a) > 0.001) {
        v.currentTime = a
        await once(v, 'seeked', sig)
      }
      draw(ctx, v, edit, offset)
      if (rec.state === 'inactive') rec.start(500)
      else rec.resume()
      await v.play()
      while (v.currentTime < b && !v.ended) {
        check(sig)
        draw(ctx, v, edit, offset + v.currentTime - a)
        progress(Math.min(99, Math.round(((offset + v.currentTime - a) / total(edit.spans)) * 100)))
        await new Promise((resolve) => requestAnimationFrame(resolve))
      }
      v.pause()
      rec.pause()
      offset += b - a
    }
    const finished = once(rec, 'stop', sig)
    rec.stop()
    await finished
    return new Blob(chunks, { type: type.split(';')[0] })
  } finally {
    if (rec?.state === 'recording' || rec?.state === 'paused') rec.stop()
    stream.getTracks().forEach((t) => t.stop())
    v.pause()
    v.removeAttribute('src')
    v.load()
    URL.revokeObjectURL(url)
    ac.close()
  }
}
