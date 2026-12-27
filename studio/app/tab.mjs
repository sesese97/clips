// Tab sharing is requested only from a user gesture. Validate the capture handle
// before attaching either track to a video or a Web Audio node.
export function supportsPlayerCapture() {
  return !!(window.RestrictionTarget?.fromElement || window.CropTarget?.fromElement)
}
export function sameTab(track, identity) {
  return Boolean(
    identity &&
    track?.getSettings().displaySurface === 'browser' &&
    track.getCaptureHandle?.()?.handle === identity,
  )
}
export function stopTracks(stream) {
  for (const t of stream?.getTracks() || []) t.stop()
}
export async function requestTab(identity, audio, exporting = false) {
  if (!identity) throw Error('Para compartir esta pestaña usa Chrome de escritorio.')
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: {
      displaySurface: 'browser',
      frameRate: { ideal: exporting ? 30 : 20, max: 30 },
      cursor: 'never',
    },
    audio: audio
      ? {
          suppressLocalAudioPlayback: false,
          autoGainControl: false,
          echoCancellation: false,
          noiseSuppression: false,
        }
      : false,
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    systemAudio: 'exclude',
    surfaceSwitching: 'exclude',
    monitorTypeSurfaces: 'exclude',
  })
  try {
    if (!sameTab(stream.getVideoTracks()[0], identity))
      throw Error('Selecciona esta pestaña de ClipSese Studio. Se cerró la otra selección.')
    if (audio && !stream.getAudioTracks().length)
      throw Error('Activa «Compartir audio de la pestaña» y vuelve a intentar.')
    return stream
  } catch (e) {
    stopTracks(stream)
    throw e
  }
}
export async function isolatePlayer(track, host) {
  if (!host) throw Error('No se encontró el reproductor.')
  if (window.RestrictionTarget?.fromElement && track.restrictTo) {
    try {
      await track.restrictTo(await window.RestrictionTarget.fromElement(host))
      return 'element'
    } catch {
      // Older implementations may support region capture only.
    }
  }
  if (window.CropTarget?.fromElement && track.cropTo) {
    await track.cropTo(await window.CropTarget.fromElement(host))
    return 'region'
  }
  throw Error(
    'El navegador no permite aislar el reproductor. Usa Chrome de escritorio o vincula tu grabación.',
  )
}
export function intactFrame(width, height, ratio = 16 / 9) {
  return (
    width >= 240 &&
    height >= 130 &&
    Number.isFinite(ratio) &&
    Math.abs(width / height / ratio - 1) < 0.035
  )
}
export function visiblePlayer(el) {
  if (!el) return false
  const r = el.getBoundingClientRect()
  return (
    r.top >= -1 &&
    r.left >= -1 &&
    r.bottom <= window.innerHeight + 1 &&
    r.right <= window.innerWidth + 1 &&
    intactFrame(r.width, r.height)
  )
}
