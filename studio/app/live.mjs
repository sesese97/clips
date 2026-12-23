import { round, clamp, clock } from './engine.mjs'
// Match tab time with original time. A seek should never join unrelated audio in the same batch.
export function makeBuffer(deliver) {
  let parts = [],
    a = null,
    b = null
  const flush = () => {
    if (parts.length >= 2 && b - a > 0.25) {
      const pcm = new Float32Array(parts.length * 4000)
      parts.forEach((p, i) => pcm.set(p, i * 4000))
      deliver({ pcm, a: round(a), b: round(b) })
    }
    parts = []
    a = null
    b = null
  }
  return {
    flush,
    feed(pcm, current, playing) {
      if (!playing || !Number.isFinite(current)) {
        flush()
        return
      }
      if (b !== null && (current < b - 0.12 || current > b + 0.65)) {
        flush()
      }
      if (b !== null && current <= b + 0.025) return
      if (a === null) a = Math.max(0, current - 0.25)
      b = current
      parts.push(pcm)
      if (parts.length === 48) flush()
    },
  }
}
export function alignSpeech(x, words) {
  const rate = (x.b - x.a) / (x.samples / 16000)
  return words
    .map(([a, b, t]) => [
      round(clamp(x.a + rate * (a || 0), x.a, x.b)),
      round(clamp(x.a + rate * (b ?? (a || 0) + 0.45), x.a, x.b)),
      t,
      1,
    ])
    .filter((w) => w[1] > w[0] && w[2])
}
export function mergeWords(old, update) {
  const { a, b, words } = update
  if (!words?.length) return old
  const kept = old.filter(([s, e]) => (s + e) / 2 < a || (s + e) / 2 >= b)
  return [...kept, ...words].sort((x, y) => x[0] - y[0])
}
export function setTabIdentity() {
  const dev = navigator.mediaDevices
  if (
    !dev?.getDisplayMedia ||
    !dev?.setCaptureHandleConfig ||
    !window.AudioWorkletNode ||
    !window.isSecureContext
  )
    return null
  try {
    const handle = crypto.randomUUID()
    dev.setCaptureHandleConfig({ exposeOrigin: false, handle, permittedOrigins: [location.origin] })
    return handle
  } catch {
    return null
  }
}
async function waitForMedia(start, message) {
  let timer
  try {
    await Promise.race([
      start,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error(message)), 4000)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
export async function connectTab({
  identity,
  host,
  signal,
  player,
  lang,
  status,
  add,
  done,
  error,
  show,
  listen = true,
}) {
  let stream,
    ctx,
    processor,
    source,
    video,
    worker,
    finished = false,
    ending = false,
    ready = false,
    busy = null,
    silent = 0
  const queue = []
  const halt = () => {
    if (stream) for (const t of stream.getTracks()) t.stop()
    if (video) {
      video.pause()
      video.srcObject = null
      video = null
    }
    if (processor) {
      processor.port.onmessage = null
      processor.disconnect()
      processor = null
    }
    source?.disconnect()
    if (ctx?.state !== 'closed') ctx?.close().catch(() => {})
  }
  function close() {
    if (finished) return
    finished = true
    halt()
    worker?.terminate()
    queue.length = 0
    signal.removeEventListener('abort', close)
    done()
  }
  const fail = (s) => {
    if (!finished) {
      close()
      error(s)
    }
  }
  signal.addEventListener('abort', close, { once: true })
  function pump() {
    if (finished || busy) return
    if (ending && queue.length === 0) {
      close()
      return
    }
    if (!ready) return
    if (!queue.length) {
      status(
        silent >= 2
          ? 'Sin sonido. Revisa el volumen del reproductor.'
          : 'Escuchando la pestaña · las frases aparecen por bloques',
      )
      return
    }
    const x = queue.shift(),
      pcm = x.pcm
    busy = { a: x.a, b: x.b, samples: pcm.length }
    status(
      'Transcribiendo ' +
        clock(x.a) +
        ' – ' +
        clock(x.b) +
        (queue.length ? ' · ' + queue.length + ' pendientes' : ''),
    )
    worker.postMessage({ pcm, lang }, [pcm.buffer])
  }
  const buffer = makeBuffer((x) => {
    if (finished) return
    let max = 0
    for (const y of x.pcm) max = Math.max(max, Math.abs(y))
    if (max < 0.003) {
      silent++
      if (ready && !busy) pump()
      return
    }
    silent = 0
    if (queue.length >= 10) {
      finish()
      error(
        'La transcripción necesita ponerse al día. Pausa el video hasta que terminen los bloques pendientes.',
      )
      return
    }
    queue.push(x)
    pump()
  })
  function finish() {
    if (ending || finished) return
    ending = true
    halt()
    show(null)
    buffer.flush()
    if (!finished) {
      status('Terminando las últimas frases…')
      pump()
    }
  }
  try {
    const devices = navigator.mediaDevices
    if (!identity) throw Error('Usa Chrome de escritorio para compartir solo esta pestaña.')
    const pending = devices.getDisplayMedia({
      video: { displaySurface: 'browser', frameRate: { ideal: 15, max: 30 } },
      audio: listen ? { suppressLocalAudioPlayback: false } : false,
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
      systemAudio: 'exclude',
      surfaceSwitching: 'exclude',
      monitorTypeSurfaces: 'exclude',
    })
    stream = await pending
    if (signal.aborted) {
      halt()
      return
    }
    const track = stream.getVideoTracks()[0]
    if (
      !track ||
      track.getSettings().displaySurface !== 'browser' ||
      track.getCaptureHandle?.()?.handle !== identity
    )
      throw Error(
        'Selecciona la pestaña de ClipSese Studio, donde está el reproductor. Se cerró la otra selección.',
      )
    if (listen && !stream.getAudioTracks().length)
      throw Error('Activa «Compartir audio de la pestaña» y vuelve a intentar.')
    track.onended = finish
    track.oncapturehandlechange = () => {
      if (track.getCaptureHandle()?.handle !== identity) finish()
    }
    if (listen) {
      ctx = new AudioContext()
      await waitForMedia(
        ctx.resume(),
        'El navegador pausó el audio. Inicia el reproductor y vuelve a compartir esta pestaña.',
      )
      if (finished || ending) return
      await ctx.audioWorklet.addModule('/voice-buffer.js')
      if (finished || ending) return
      worker = new Worker('/speech.mjs', { type: 'module' })
      worker.onerror = () => fail('No se pudo iniciar el reconocimiento de voz en este navegador.')
      worker.onmessage = ({ data }) => {
        if (finished) return
        if (data.error)
          return fail('No se pudo iniciar Whisper. Revisa la conexión para descargar el modelo de voz.')
        if (data.stage) {
          status(data.stage)
          return
        }
        if (data.ready) {
          ready = true
          pump()
          return
        }
        if (busy && data.words) {
          const words = alignSpeech(busy, data.words)
          add({ a: busy.a, b: busy.b, words })
          busy = null
          pump()
        }
      }
      worker.postMessage({ init: true })
      source = ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()))
      processor = new AudioWorkletNode(ctx, 'tab-speech', {
        numberOfOutputs: 1,
        outputChannelCount: [1],
      })
      processor.port.onmessage = ({ data }) => {
        if (ending || finished) return
        const playback = player()
        buffer.feed(data, playback?.time, playback?.playing)
      }
      // The worklet emits no samples to the output. Keep the graph running without an audio loop.
      source.connect(processor).connect(ctx.destination)
    }
    if (window.CropTarget && typeof track.cropTo === 'function' && host) {
      try {
        const target = await window.CropTarget.fromElement(host)
        await track.cropTo(target)
        if (finished || ending) return
        video = document.createElement('video')
        video.muted = true
        video.playsInline = true
        video.srcObject = new MediaStream([track])
        await waitForMedia(video.play(), 'La imagen tardó demasiado en iniciar.')
        if (!finished && !ending) show(video)
      } catch {
        if (video) {
          video.pause()
          video.srcObject = null
          video = null
        }
        if (!listen)
          throw Error(
            'No fue posible aislar el reproductor. Usa la guía de encuadre o vincula el video.',
          )
      }
    } else if (!listen) throw Error('Este navegador no permite aislar el reproductor.')
    if (finished || ending) return
    return { finish }
  } catch (e) {
    if (e.name === 'NotAllowedError' || e.name === 'AbortError')
      fail('No se compartió ninguna pestaña. Tus cortes se conservan.')
    else fail(e.message || 'No se pudo abrir la pestaña.')
  }
}
