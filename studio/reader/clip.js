// This isolated script can only answer the editor that embeds this video.
// It never sends a request to the network or accesses account data.
;(() => {
  const parentOrigin = '__STUDIO_ORIGIN__'
  const channel = 'clipsese-frames-v1'
  const id = location.pathname.match(/^\/embed\/([\w-]{11})$/)?.[1]
  if (window === parent || parent !== top || location.origin !== 'https://www.youtube.com' || !id)
    return
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const video = () =>
    document.querySelector('#movie_player video.html5-main-video, #movie_player video')
  const ad = () => document.querySelector('#movie_player.ad-showing, #movie_player.ad-interrupting')
  const guard = (v, dur) => {
    if (ad()) throw Error('Hay un anuncio. Espera a que termine y vuelve a descargar.')
    if (v.mediaKeys || !v.captureStream) throw Error('El reproductor no permite exportar esta fuente.')
    if (v !== video() || !Number.isFinite(v.duration) || Math.abs(v.duration - dur) > 3)
      throw Error('Cambió la fuente o su duración. El clip se detuvo para no mezclar videos.')
  }
  let owner = null
  window.addEventListener('message', (event) => {
    if (event.source !== parent || event.origin !== parentOrigin) return
    const q = event.data
    if (q?.channel !== channel || q.id !== id || !/^[a-zA-Z0-9-]{24,64}$/.test(q.nonce)) return
    const send = (kind, data = {}, transfer = []) =>
      parent.postMessage({ channel, id, nonce: q.nonce, kind, ...data }, parentOrigin, transfer)
    if (q.kind === 'check') {
      send('ready', {
        supported:
          !!HTMLVideoElement.prototype.captureStream &&
          typeof MediaStreamTrackProcessor === 'function' &&
          typeof createImageBitmap === 'function',
      })
      return
    }
    if (q.kind === 'still' && !owner) {
      const v = video()
      if (!v || v.mediaKeys || v.readyState < 2 || v.seeking || ad()) return send('still')
      createImageBitmap(v, {
        resizeWidth: 800,
        resizeHeight: Math.max(1, Math.round((800 * v.videoHeight) / v.videoWidth)),
      })
        .then((image) => {
          if (ad() || v !== video()) {
            image.close()
            return
          }
          send('still', { image }, [image])
        })
        .catch(() => send('still'))
      return
    }
    if (q.kind === 'stop') {
      if (owner?.nonce === q.nonce) owner.abort()
      return
    }
    if (q.kind !== 'segment') return
    if (owner)
      return send('error', {
        message: 'Ya se está preparando otro tramo. Intenta de nuevo en unos segundos.',
      })
    if (
      ![q.a, q.b, q.duration].every(Number.isFinite) ||
      q.a < 0 ||
      q.b - q.a < 0.095 ||
      q.b > q.duration + 0.025 ||
      q.duration > 86400 ||
      q.b - q.a > 180.001
    )
      return
    const ctl = (owner = new AbortController())
    ctl.nonce = q.nonce
    segment(q, ctl.signal, send)
      .then((result) => {
        if (!ctl.signal.aborted) send('done', result)
      })
      .catch((e) => {
        if (ctl.signal.aborted) return
        send('error', {
          message:
            e.name === 'Error'
              ? e.message
              : 'YouTube no permitió leer el audio y la imagen. Reproduce un segundo del video y vuelve a probar.',
        })
      })
      .finally(() => {
        if (owner === ctl) owner = null
      })
  })
  async function segment({ a, b, duration }, signal, send) {
    const deadline = performance.now() + 10000
    let v = video()
    while (!v || v.readyState < 1 || !v.videoWidth) {
      signal.throwIfAborted()
      if (ad()) throw Error('Primero deja que termine el anuncio de YouTube.')
      if (performance.now() > deadline)
        throw Error('Inicia el video un segundo en YouTube y vuelve a pulsar Descargar MP4.')
      await wait(80)
      v = video()
    }
    guard(v, duration)
    if (b > v.duration + 0.06)
      throw Error('El tramo termina después del video. Ajusta el final del corte.')
    const originTime = v.currentTime,
      originalRate = v.playbackRate
    const from = Math.max(0, a - 0.28),
      to = Math.min(b + 0.13, v.duration)
    let stream,
      reader,
      audioFailure,
      finish = false,
      audioFrames = 0,
      hz = 0
    try {
      v.pause()
      v.playbackRate = 1
      v.currentTime = from
      const readyDeadline = performance.now() + 16000
      while (v.seeking || v.readyState < 2 || Math.abs(v.currentTime - from) > 0.12) {
        signal.throwIfAborted()
        guard(v, duration)
        if (performance.now() > readyDeadline)
          throw Error('El reproductor no llegó al inicio del tramo.')
        await wait(25)
      }
      signal.throwIfAborted()
      guard(v, duration)
      const start = v.currentTime
      // Only the decoded sound of this media element. No mic, screen or tab.
      stream = v.captureStream()
      const track = stream.getAudioTracks()[0]
      if (!track) throw Error('YouTube no entregó la pista de sonido.')
      for (const t of stream.getVideoTracks()) t.stop()
      reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 24 }).readable.getReader()
      send('start', { start })
      const pump = async () => {
        while (!finish && !signal.aborted) {
          const { done, value } = await reader.read()
          if (done) break
          try {
            if (finish || signal.aborted || v.paused || v.seeking) continue
            const n = value.numberOfFrames
            if (hz && hz !== value.sampleRate)
              throw Error('Cambió la frecuencia de audio. Reintenta el corte.')
            hz = value.sampleRate
            const pcm = Array.from({ length: Math.min(2, value.numberOfChannels) }, (_, i) => {
              const samples = new Float32Array(n)
              value.copyTo(samples, { planeIndex: i, format: 'f32-planar' })
              return samples
            })
            audioFrames += n
            if (audioFrames / hz > to - start + 0.4)
              throw Error('Se interrumpió la reproducción. Reintenta con una conexión estable.')
            send(
              'pcm',
              { pcm, hz },
              pcm.map((p) => p.buffer),
            )
          } finally {
            value.close()
          }
        }
      }
      const audio = pump().catch((e) => {
        audioFailure = e
      })
      let last = -1,
        lastTick = performance.now(),
        position = start
      const stop = () => {
        v.pause()
        reader.cancel().catch(() => {})
      }
      signal.addEventListener('abort', stop, { once: true })
      try {
        await v.play()
        while (true) {
          signal.throwIfAborted()
          guard(v, duration)
          if (audioFailure) throw audioFailure
          if (document.hidden) throw Error('Mantén la pestaña del editor activa durante el corte.')
          const t = v.currentTime
          if (v.seeking || t < position - 0.08 || t - position > 0.6 || v.playbackRate !== 1)
            throw Error('El reproductor cambió de posición o velocidad. Intenta otra vez.')
          if (t > position + 0.001) {
            position = t
            lastTick = performance.now()
          }
          if (performance.now() - lastTick > 8500)
            throw Error('El reproductor se detuvo durante el corte.')
          if (t - start > 2 && !audioFrames)
            throw Error('El navegador no entregó audio para el montaje.')
          if (t >= a - 0.065 && t <= b + 0.04 && t - last >= 0.021 && v.readyState >= 2) {
            const image = await createImageBitmap(v)
            if (signal.aborted || ad()) {
              image.close()
              throw Error('Cambió el contenido del reproductor.')
            }
            try {
              send('frame', { t, image }, [image])
            } catch (e) {
              image.close()
              throw e
            }
            last = t
          }
          if (t >= to - 0.008 || v.ended) break
          await wait(9)
        }
      } finally {
        signal.removeEventListener('abort', stop)
        finish = true
        stop()
        await audio
      }
      if (audioFailure) throw audioFailure
      if (!audioFrames || last < b - 0.24)
        throw Error('La imagen o el sonido se interrumpieron antes del final.')
      return { end: position }
    } finally {
      finish = true
      reader?.cancel().catch(() => {})
      for (const t of stream?.getTracks() || []) t.stop()
      if (v === video() && !ad() && !v.mediaKeys) {
        v.pause()
        v.playbackRate = originalRate
        if (Number.isFinite(originTime)) v.currentTime = originTime
      }
    }
  }
})()
