import { draw, size, verify } from './media.mjs'
import { exportPlan, fps, rate, samplesPerFrame } from './export.mjs'
const channel = 'clipsese-frames-v1'
const origin = 'https://www.youtube.com'
function playerWindow(frame, id) {
  if (!frame?.contentWindow || !/^[\w-]{11}$/.test(id)) return null
  const url = new URL(frame.src, location.href)
  return url.origin === origin && url.pathname === '/embed/' + id ? frame.contentWindow : null
}
function accepts(e, source, nonce, id) {
  return (
    e.source === source &&
    e.origin === origin &&
    e.data?.channel === channel &&
    e.data?.id === id &&
    e.data?.nonce === nonce
  )
}
export async function checkPlayer(frame, id, signal) {
  const source = playerWindow(frame, id)
  if (!source || !crypto.randomUUID || signal.aborted) return false
  const nonce = crypto.randomUUID()
  return new Promise((resolve) => {
    const end = (value) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      window.removeEventListener('message', receive)
      resolve(value)
    }
    const abort = () => end(false)
    const receive = (e) => {
      if (accepts(e, source, nonce, id) && e.data.kind === 'ready') end(!!e.data.supported)
    }
    const timer = setTimeout(abort, 650)
    signal.addEventListener('abort', abort, { once: true })
    window.addEventListener('message', receive)
    source.postMessage({ kind: 'check', nonce, channel, id }, origin)
  })
}

// Feed a fixed sample clock. Trim the seek lead, fold mono to stereo, and
// never reuse samples of an adjacent range. Keep at most a few audio blocks.
export class ClipSound {
  constructor(part, start) {
    this.start = start
    this.a = part.a
    this.n = (part.last - part.first) * samplesPerFrame
    this.size = 0
    this.written = 0
    this.hz = 0
    this.peak = 0
    this.chunks = []
  }
  push(pcm, hz) {
    if (
      !Array.isArray(pcm) ||
      ![1, 2].includes(pcm.length) ||
      !Number.isFinite(hz) ||
      hz < 8000 ||
      hz > 192000 ||
      (this.hz && hz !== this.hz) ||
      !pcm.every(
        (p) =>
          p instanceof Float32Array && p.length > 0 && p.length <= hz && p.length === pcm[0].length,
      )
    )
      throw Error('La pista de sonido cambió de formato.')
    this.hz = hz
    this.chunks.push({ base: this.size, pcm })
    this.size += pcm[0].length
  }
  take(final = false) {
    const length = Math.min(12000, this.n - this.written)
    if (!length || !this.hz) return null
    const pos = (i) => Math.round((this.a - this.start + (this.written + i) / rate) * this.hz)
    if (!final && pos(length) >= this.size) return null
    if (final && pos(length) - this.size > this.hz * 0.12)
      throw Error('YouTube dejó de entregar el sonido. No se creó un archivo incompleto.')
    const out = [new Float32Array(length), new Float32Array(length)]
    for (let i = 0; i < length; i++) {
      const ix = pos(i)
      while (this.chunks.length > 1 && this.chunks[1].base <= ix) this.chunks.shift()
      const { base, pcm } = this.chunks[0]
      const sample = ix - base
      out[0][i] = pcm[0][sample] || 0
      out[1][i] = pcm.at(-1)[sample] || 0
      this.peak = Math.max(this.peak, Math.abs(out[0][i]), Math.abs(out[1][i]))
    }
    this.written += length
    return out
  }
}
async function consume(source, id, duration, part, sig, onMessage) {
  const nonce = crypto.randomUUID(),
    { a, b } = part
  return new Promise((resolve, reject) => {
    let timer,
      finished = false,
      queue = Promise.resolve(),
      pending = 0
    const reset = (ms) => {
      clearTimeout(timer)
      timer = setTimeout(
        () => end(Error('El reproductor no respondió. Dale play un segundo y vuelve a intentarlo.')),
        ms,
      )
    }
    function end(err) {
      if (finished) return
      finished = true
      clearTimeout(timer)
      window.removeEventListener('message', receive)
      sig.removeEventListener('abort', abort)
      if (err) {
        source.postMessage({ channel, kind: 'stop', id, nonce }, origin)
        reject(err)
      } else resolve()
    }
    const abort = () => end(new DOMException('Cancelado', 'AbortError'))
    function receive(e) {
      if (finished || !accepts(e, source, nonce, id)) return
      const msg = e.data
      if (msg.kind === 'error') return end(Error(String(msg.message).slice(0, 240)))
      if (!['start', 'frame', 'pcm', 'done'].includes(msg.kind)) return
      reset(15000)
      if (msg.kind === 'frame' && ++pending > 12) {
        msg.image?.close()
        return end(
          Error(
            'El dispositivo no alcanza a procesar el video. Prueba 720p y cierra las demás pestañas.',
          ),
        )
      }
      queue = queue
        .then(async () => {
          try {
            if (finished) return
            await onMessage(msg)
            if (msg.kind === 'done') end()
          } finally {
            if (msg.kind === 'frame') {
              pending--
              msg.image?.close()
            }
          }
        })
        .catch(end)
    }
    sig.throwIfAborted()
    reset(28500)
    sig.addEventListener('abort', abort, { once: true })
    window.addEventListener('message', receive)
    source.postMessage({ channel, id, nonce, kind: 'segment', a, b, duration }, origin)
  })
}

// Render clean decoded frames and sound, never pixels from the browser window.
export async function renderPlayer(frame, id, duration, edit, signal, progress, status) {
  const plan = exportPlan(edit.spans, duration)
  const source = playerWindow(frame, id)
  if (!source || !(await checkPlayer(frame, id, signal)))
    throw Error('No hay acceso al reproductor. Revisa la extensión de ClipSese en Chrome.')
  const m = await import('./mediabunny.mjs')
  const [width, height] = size(edit.aspect, edit.quality)
  const bitrate = edit.quality === 1080 ? 8100000 : 4300000
  const sound = { sampleRate: rate, numberOfChannels: 2, bitrate: 160000 }
  if (!(await m.canEncodeAudio('aac', sound))) (await import('./aac.mjs')).registerAacEncoder()
  if (
    !(await m.canEncodeVideo('avc', { width, height, bitrate, frameRate: fps })) ||
    !(await m.canEncodeAudio('aac', sound))
  )
    throw Error('Este navegador no tiene un codificador MP4 disponible. Prueba una resolución menor.')
  signal.throwIfAborted()
  const c = Object.assign(document.createElement('canvas'), { width, height })
  const ctx = c.getContext('2d', { alpha: false })
  const target = new m.BufferTarget()
  const output = new m.Output({ target, format: new m.Mp4OutputFormat({ fastStart: 'in-memory' }) })
  const frames = new m.CanvasSource(c, {
    codec: 'avc',
    bitrate,
    latencyMode: 'realtime',
    keyFrameInterval: 2,
  })
  const audio = new m.AudioBufferSource({ codec: 'aac', bitrate: sound.bitrate })
  output.addVideoTrack(frames, { frameRate: fps })
  output.addAudioTrack(audio)
  const count = plan.at(-1).last
  let peak = 0,
    finalized = false
  try {
    await output.start()
    await document.fonts.ready
    for (const [i, part] of plan.entries()) {
      signal.throwIfAborted()
      status('Exportando tramo ' + (i + 1) + ' de ' + plan.length)
      let at = part.first,
        pcm,
        last = -1,
        image,
        received = 0
      const writeVideo = async (limit) => {
        while (at < limit && at < part.last) {
          signal.throwIfAborted()
          draw(ctx, image, edit, at / fps)
          await frames.add(at / fps, 1 / fps)
          ++at
          if (at % 5 === 0) progress(Math.min(99, Math.round((at * 100) / count)))
        }
      }
      const writeSound = async (final) => {
        let block
        while ((block = pcm.take(final))) {
          signal.throwIfAborted()
          const out = new AudioBuffer({
            sampleRate: rate,
            numberOfChannels: 2,
            length: block[0].length,
          })
          block.forEach((p, j) => out.copyToChannel(p, j))
          await audio.add(out)
        }
      }
      const original = document.createElement('canvas')
      const g = original.getContext('2d', { alpha: false })
      await consume(source, id, duration, part, signal, async (msg) => {
        if (msg.kind === 'start') {
          if (
            pcm ||
            !Number.isFinite(msg.start) ||
            msg.start > part.a + 0.03 ||
            msg.start < part.a - 0.45
          )
            throw Error('El reproductor no inició en el corte.')
          pcm = new ClipSound(part, msg.start)
          return
        }
        if (!pcm) throw Error('No se recibió el inicio del tramo.')
        if (msg.kind === 'pcm') {
          pcm.push(msg.pcm, msg.hz)
          await writeSound(false)
          return
        }
        if (msg.kind === 'frame') {
          const { t, image: bitmap } = msg
          if (
            !Number.isFinite(t) ||
            t < part.a - 0.12 ||
            t > part.b + 0.12 ||
            !bitmap?.width ||
            !bitmap?.height
          )
            throw Error('Fotograma incompleto.')
          if (t - (last < 0 ? part.a : last) > 0.36)
            throw Error('Faltan imágenes en el tramo. Reintenta con la pestaña activa.')
          if (t <= last) return
          const ix = part.first + Math.max(0, Math.round((t - part.a) * fps))
          if (image) await writeVideo(ix)
          if (original.width !== bitmap.width || original.height !== bitmap.height) {
            original.width = bitmap.width
            original.height = bitmap.height
          }
          g.drawImage(bitmap, 0, 0)
          image = original
          last = t
          received++
          return
        }
        if (!image || last < part.b - 0.25 || received < Math.floor((part.b - part.a) * 7))
          throw Error('El navegador perdió la imagen. No se creó un clip congelado.')
        if (!pcm.hz || Math.abs(pcm.size / pcm.hz - (msg.end - pcm.start)) > 0.24)
          throw Error('El audio no coincide con el tramo. Reintenta sin cambiar de pestaña.')
        await writeVideo(part.last)
        await writeSound(true)
        if (pcm.written !== pcm.n) throw Error('La pista de audio está incompleta.')
        peak = Math.max(peak, pcm.peak)
      })
    }
    if (peak < 0.00001)
      throw Error(
        'El video no entregó sonido. Reproduce un segundo con el audio activado y vuelve a probar.',
      )
    signal.throwIfAborted()
    frames.close()
    audio.close()
    status('Revisando duración, imagen y sonido')
    await output.finalize()
    finalized = true
    const blob = new Blob([target.buffer], { type: 'video/mp4' })
    await verify(blob, count / fps, [width, height], true)
    signal.throwIfAborted()
    return { blob, hasAudio: true }
  } finally {
    if (!finalized) await output.cancel().catch(() => {})
  }
}

export async function playerPicture(frame, id, signal) {
  const source = playerWindow(frame, id)
  if (!source || signal.aborted) return null
  const nonce = crypto.randomUUID()
  return new Promise((resolve) => {
    function end(image) {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
      window.removeEventListener('message', receive)
      resolve(image)
    }
    const abort = () => end(null)
    const receive = (e) => {
      if (accepts(e, source, nonce, id) && e.data.kind === 'still') end(e.data.image)
    }
    const timer = setTimeout(abort, 900)
    window.addEventListener('message', receive)
    signal.addEventListener('abort', abort, { once: true })
    source.postMessage({ channel, kind: 'still', id, nonce }, origin)
  })
}
