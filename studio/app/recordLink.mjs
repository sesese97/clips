import { clock, total } from './engine.mjs'
import { draw, size } from './media.mjs'
import { requestTab, stopTracks, isolatePlayer, intactFrame, visiblePlayer, sameTab } from './tab.mjs'

const fps = 30,
  hz = 48000,
  samplesPerFrame = hz / fps
const delay = (ms) => new Promise((r) => setTimeout(r, ms))
const aborted = () => new DOMException('Cancelado', 'AbortError')
export function timeline(spans) {
  let seconds = 0,
    first = 0
  return spans.map(({ a, b }) => {
    seconds += b - a
    const last = Math.round(seconds * fps)
    const part = { a, b, lead: Math.max(0, a - 4.5), first, last }
    first = last
    return part
  })
}
export function frameLimit(part, time) {
  return Math.min(part.last, part.first + Math.max(0, Math.floor((time - part.a) * fps + 1e-6)))
}
// Only the last three seconds of uncompressed audio are needed. Each cut gets
// a new origin. Seeking or pre-roll must not be audible between two clips.
export class StereoRing {
  constructor(capacity = hz * 3) {
    this.capacity = capacity
    this.planes = [new Float32Array(capacity), new Float32Array(capacity)]
    this.end = 0
  }
  push({ left, right }) {
    const p = this.end % this.capacity
    const first = Math.min(this.capacity - p, left.length)
    for (const [i, src] of [left, right].entries()) {
      this.planes[i].set(src.subarray(0, first), p)
      if (first < src.length) this.planes[i].set(src.subarray(first), 0)
    }
    this.end += left.length
  }
  read(start, n) {
    if (start < Math.max(0, this.end - this.capacity) || start + n > this.end)
      throw Error('Se perdió la sincronía de audio. Reintenta a 720p sin cambiar de pestaña.')
    const p = start % this.capacity,
      first = Math.min(this.capacity - p, n)
    return this.planes.map((arr) => {
      const out = new Float32Array(n)
      out.set(arr.subarray(p, p + first))
      if (first < n) out.set(arr.subarray(0, n - first), first)
      return out
    })
  }
}
export async function createEncoder(edit) {
  const m = await import('./mediabunny.mjs')
  const [width, height] = size(edit.aspect, edit.quality)
  const bitrate = edit.quality === 1080 ? 8000000 : 4300000
  const vconfig = { width, height, bitrate, frameRate: fps },
    aconfig = { sampleRate: hz, numberOfChannels: 2, bitrate: 160000 }
  let mp4 = await m.canEncodeVideo('avc', vconfig)
  if (mp4 && !(await m.canEncodeAudio('aac', aconfig))) {
    try {
      ;(await import('./aac.mjs')).registerAacEncoder()
    } catch {}
    mp4 = await m.canEncodeAudio('aac', aconfig)
  }
  if (!mp4 && (!(await m.canEncodeVideo('vp8', vconfig)) || !(await m.canEncodeAudio('opus', aconfig))))
    throw Error(
      'Este navegador no puede codificar el video. Prueba Chrome de escritorio a 720p o vincula el original.',
    )
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const ctx = canvas.getContext('2d', { alpha: false })
  const frames = new m.CanvasSource(canvas, {
    codec: mp4 ? 'avc' : 'vp8',
    bitrate,
    keyFrameInterval: 2,
    latencyMode: 'realtime',
  })
  const sound = new m.AudioBufferSource({ codec: mp4 ? 'aac' : 'opus', bitrate: 160000 })
  const target = new m.BufferTarget()
  const output = new m.Output({
    target,
    format: mp4 ? new m.Mp4OutputFormat({ fastStart: 'in-memory' }) : new m.WebMOutputFormat(),
  })
  output.addVideoTrack(frames, { frameRate: fps })
  output.addAudioTrack(sound)
  let started = false,
    closed = false
  return {
    async start() {
      await output.start()
      started = true
    },
    async frame(video, k) {
      draw(ctx, video, edit, k / fps)
      await frames.add(k / fps, 1 / fps)
    },
    async audio(planes) {
      const buffer = new AudioBuffer({ length: planes[0].length, numberOfChannels: 2, sampleRate: hz })
      planes.forEach((p, i) => buffer.copyToChannel(p, i))
      await sound.add(buffer)
    },
    async finish() {
      frames.close()
      sound.close()
      await output.finalize()
      closed = true
      return new Blob([target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' })
    },
    async cancel() {
      if (started && !closed) await output.cancel().catch(() => {})
    },
  }
}
function timeout(p, ms, msg) {
  let timer
  return Promise.race([
    p,
    new Promise((_, fail) => {
      timer = setTimeout(() => fail(Error(msg)), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}
// The player, not the wall clock, tells us when to begin each chosen range.
// Accumulate the frame boundaries globally to avoid rounding drift on montages.
export async function writeParts({
  parts,
  player,
  video,
  encoder,
  ring,
  check,
  status,
  progress,
  tick = () => delay(10),
  now = () => performance.now(),
}) {
  let audible = false,
    frame = 0
  for (const [index, part] of parts.entries()) {
    check()
    const { a, b, first, last, lead } = part
    const label = 'Tramo ' + (index + 1) + ' de ' + parts.length
    status(label + ' · Preparando ' + clock(a, true))
    player.pause()
    player.seek(lead)
    player.play()
    let seen = false,
      origin = null,
      audioFrame = first,
      previous = null,
      wall = now(),
      lastMove = wall
    let validSince = null
    while (frame < last) {
      check()
      const s = player.sample()
      const elapsed = now() - wall
      if (elapsed > 1000 * (b - lead) + 23000 || now() - lastMove > 16000)
        throw Error(
          'El reproductor no avanzó hasta ' +
            clock(a) +
            '. Inicia el video, espera a que cargue y vuelve a intentar.',
        )
      if (!s || !Number.isFinite(s.time) || (!s.playing && !s.ended)) {
        if (origin !== null && now() - lastMove > 450)
          throw Error('La reproducción se pausó. Vuelve a intentar con el video cargado.')
        await tick()
        continue
      }
      const time = s.time
      if (!seen) {
        // Ignore samples from before the seek, including a stale "ended".
        if (!s.playing || time < lead - 0.32 || time > lead + Math.min(1.8, elapsed / 1000 + 0.35)) {
          await tick()
          continue
        }
        seen = true
      }
      if (time > (previous ?? -1) + 0.001) lastMove = now()
      if (previous !== null && (time < previous - 0.2 || time > previous + 0.95))
        throw Error('El reproductor saltó de tiempo. Deja que avance sin mover el cursor.')
      previous = time
      const intact = intactFrame(video.videoWidth, video.videoHeight) && video.readyState >= 2
      if (!intact) validSince = null
      else if (validSince === null) validSince = now()
      if (time < a - 0.001 && !s.ended) {
        await tick()
        continue
      }
      if (!intact || (validSince !== null && now() - validSince < 80 && a - lead > 0.3))
        throw Error(
          'Se perdió parte de la imagen del reproductor. Amplía la ventana y vuelve a intentar.',
        )
      if (s.ended && time < b - 0.11) throw Error('El video terminó antes del último corte.')
      if (origin === null) {
        if (time - a > 0.42)
          throw Error('El reproductor se saltó el inicio del tramo. Reintenta con el video cargado.')
        if (s.muted) throw Error('Activa el sonido del reproductor antes de grabar el clip.')
        origin = Math.max(0, ring.end - Math.round(Math.max(0, time - a) * hz))
        status(label + ' · Grabando ' + clock(a, true) + ' – ' + clock(b, true))
      }
      if (Math.abs((ring.end - origin) / hz - (time - a)) > 0.5)
        throw Error('El audio y el video se desincronizaron. Reintenta sin pausar el reproductor.')
      const end = s.ended || time >= b - 0.002 ? last : frameLimit(part, time)
      if (end - frame > 15) throw Error('El equipo no alcanzó a procesar la imagen. Prueba a 720p.')
      while (frame < end) {
        check()
        await encoder.frame(video, frame++)
        if (frame % 5 === 0) progress(Math.min(99, Math.floor((100 * frame) / parts.at(-1).last)))
      }
      if (frame === last) player.pause()
      if (frame - audioFrame >= 12 || frame === last) {
        const at = origin + (audioFrame - first) * samplesPerFrame
        const n = (frame - audioFrame) * samplesPerFrame
        const wait = now()
        while (ring.end < at + n) {
          check()
          if (now() - wait > 650)
            throw Error('La pestaña dejó de enviar audio. Activa Compartir audio e inténtalo de nuevo.')
          await tick()
        }
        const planes = ring.read(at, n)
        if (!audible) audible = planes.some((p) => p.some((v) => Math.abs(v) > 0.0001))
        await encoder.audio(planes)
        audioFrame = frame
      }
      if (frame < last) await tick()
    }
  }
  if (!audible)
    throw Error(
      'No llegó sonido al clip. Activa el volumen del reproductor y comparte esta pestaña con audio.',
    )
  return frame
}

export async function recordLink({ edit, signal, identity, host, player, status, progress }) {
  if (!player || !host || !identity || !total(edit.spans))
    throw Error('Inicia primero el reproductor para sincronizar los cortes.')
  let stream,
    video,
    ctx,
    input,
    processor,
    encoder,
    restore,
    issue = '',
    videoFrameId,
    started = false
  let lastFrame = 0
  const ring = new StereoRing()
  const fail = (message) => {
    if (!issue) issue = message
    stopTracks(stream)
  }
  const hide = () => {
    if (document.hidden && started)
      fail('Se interrumpió la grabación al salir de la pestaña. Tus cortes se conservan.')
  }
  const cancel = () => {
    stopTracks(stream)
    player.pause()
  }
  const check = () => {
    if (signal.aborted) throw aborted()
    if (issue) throw Error(issue)
    if (started && (!visiblePlayer(host) || document.hidden))
      throw Error('El reproductor salió de la vista. Mantén esta pestaña abierta y amplía la ventana.')
    if (started && lastFrame && performance.now() - lastFrame > 3200 && player.sample()?.playing)
      throw Error(
        'La imagen dejó de avanzar. Prueba otra vez con la pestaña abierta o usa el original.',
      )
  }
  const ping = () => {
    lastFrame = performance.now()
    videoFrameId = video.requestVideoFrameCallback(ping)
  }
  try {
    signal.addEventListener('abort', cancel, { once: true })
    document.addEventListener('visibilitychange', hide)
    // getDisplayMedia must be invoked directly from the click, before any await.
    stream = await requestTab(identity, true, true)
    check()
    const track = stream.getVideoTracks()[0]
    for (const t of stream.getTracks())
      t.onended = () => fail('Dejaste de compartir antes de terminar. Se conservaron los cortes.')
    track.oncapturehandlechange = () => {
      if (!sameTab(track, identity)) fail('La pestaña compartida cambió. Se canceló la grabación.')
    }
    status('Preparando imagen y sonido…')
    const method = await timeout(
      isolatePlayer(track, host),
      6000,
      'No se pudo aislar la imagen. Vuelve a intentarlo con Chrome de escritorio.',
    )
    if (method === 'region' && !visiblePlayer(host))
      throw Error('Amplía la ventana para que se vea el reproductor completo.')
    check()
    video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.srcObject = new MediaStream([track])
    await timeout(
      video.play(),
      7000,
      'La pestaña no entregó imagen. Revisa el reproductor o vincula el original.',
    )
    ctx = new AudioContext({ sampleRate: hz })
    await timeout(
      ctx.resume(),
      5000,
      'El navegador detuvo el audio. Inicia el reproductor y vuelve a intentar.',
    )
    await ctx.audioWorklet.addModule('/clip-audio.js')
    check()
    input = ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()))
    processor = new AudioWorkletNode(ctx, 'clip-stereo', { outputChannelCount: [1] })
    processor.port.onmessage = ({ data }) => ring.push(data)
    processor.onprocessorerror = () => fail('El navegador dejó de enviar audio.')
    input.connect(processor).connect(ctx.destination)
    encoder = await createEncoder(edit)
    await encoder.start()
    check()
    const ready = performance.now()
    while (
      !intactFrame(video.videoWidth, video.videoHeight) ||
      video.readyState < 2 ||
      ring.end < hz * 0.14
    ) {
      check()
      if (performance.now() - ready > 5000)
        throw Error(
          'Falta imagen o audio. Comprueba el tamaño del reproductor y activa Compartir audio.',
        )
      await delay(30)
    }
    if (video.requestVideoFrameCallback) ping()
    restore = player.forRecording?.()
    started = true
    await writeParts({
      parts: timeline(edit.spans),
      player,
      video,
      encoder,
      ring,
      check,
      status,
      progress,
    })
    check()
    started = false
    stopTracks(stream)
    status('Preparando la descarga…')
    const blob = await encoder.finish()
    check()
    return blob
  } catch (e) {
    if (signal.aborted) throw aborted()
    if (issue) throw Error(issue)
    if (e.name === 'NotAllowedError' || e.name === 'AbortError')
      throw Error(
        'No se compartió la pestaña. Pulsa Descargar clip y selecciona esta pestaña con audio.',
      )
    if (e.name === 'NotSupportedError')
      throw Error(
        'Este navegador no permite grabar el enlace. Prueba en Chrome de escritorio o vincula tu grabación.',
      )
    throw e
  } finally {
    started = false
    document.removeEventListener('visibilitychange', hide)
    signal.removeEventListener('abort', cancel)
    stopTracks(stream)
    try {
      player.pause()
      restore?.()
    } catch {}
    if (video) {
      if (videoFrameId != null) video.cancelVideoFrameCallback?.(videoFrameId)
      video.pause()
      video.srcObject = null
    }
    if (processor) {
      processor.port.onmessage = null
      processor.disconnect()
    }
    input?.disconnect()
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {})
    await encoder?.cancel()
  }
}
