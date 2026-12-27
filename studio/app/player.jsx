'use client'
import React, { useRef, useEffect } from 'react'
const loading = {}
function load(kind) {
  const test = () => (kind === 'YouTube' ? window.YT?.Player : window.Twitch?.Player)
  if (test()) return Promise.resolve(test())
  if (!loading[kind])
    loading[kind] = new Promise((ok, no) => {
      const script = document.createElement('script')
      let timer,
        tries = 0
      const fail = () => {
        clearInterval(timer)
        no(Error('Reproductor no disponible.'))
        delete loading[kind]
      }
      script.src =
        kind === 'YouTube'
          ? 'https://www.youtube.com/iframe_api'
          : 'https://player.twitch.tv/js/embed/v1.js'
      script.onerror = fail
      document.head.append(script)
      timer = setInterval(() => {
        if (test()) {
          clearInterval(timer)
          ok(test())
        } else if (++tries > 100) fail()
      }, 120)
    })
  return loading[kind]
}
export function PlatformPlayer({ src, start, handle, report, failed }) {
  const host = useRef(null),
    state = useRef({ report, failed })
  state.current = { report, failed }
  useEffect(() => {
    let active = true,
      inst = null,
      timer,
      wrapper = host.current
    const yt = src.type === 'YouTube'
    const t =
      Math.floor(start / 3600) +
      'h' +
      Math.floor((start % 3600) / 60) +
      'm' +
      Math.floor(start % 60) +
      's'
    const backup = yt
      ? `https://www.youtube.com/embed/${src.id}?playsinline=1&start=${Math.floor(start)}`
      : `https://player.twitch.tv/?video=${src.id}&parent=${location.hostname}&autoplay=false&time=${t}`
    const fail = () => {
      if (!active) return
      handle.current = null
      clearInterval(timer)
      const frame = document.createElement('iframe')
      frame.src = backup
      frame.title = 'Video original'
      frame.allowFullscreen = true
      frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'
      wrapper.replaceChildren(frame)
      state.current.failed()
    }
    function ready() {
      if (!active) return
      handle.current = {
        sample() {
          if (!active || !inst) return null
          try {
            return {
              time: Number(inst.getCurrentTime()),
              playing: yt ? inst.getPlayerState() === 1 : !inst.isPaused(),
              ended: yt
                ? inst.getPlayerState() === 0
                : inst.getDuration() > 0 && inst.getCurrentTime() >= inst.getDuration() - 0.035,
              muted: !!(yt ? inst.isMuted?.() : inst.getMuted?.()) || inst.getVolume?.() === 0,
            }
          } catch {
            return null
          }
        },
        forRecording() {
          const muted = yt ? inst.isMuted?.() : inst.getMuted?.()
          const volume = inst.getVolume?.()
          const rate = inst.getPlaybackRate?.()
          if (rate && rate !== 1) inst.setPlaybackRate?.(1)
          if (muted) {
            if (yt) inst.unMute?.()
            else inst.setMuted?.(false)
          }
          if (volume === 0) inst.setVolume?.(yt ? 70 : 0.7)
          return () => {
            if (!active) return
            if (muted) {
              if (yt) inst.mute?.()
              else inst.setMuted?.(true)
            }
            if (volume === 0) inst.setVolume?.(0)
            if (rate && rate !== 1) inst.setPlaybackRate?.(rate)
          }
        },
        play() {
          if (yt) inst.playVideo()
          else inst.play()
        },
        pause() {
          if (yt) inst.pauseVideo()
          else inst.pause()
        },
        seek(n) {
          if (yt) inst.seekTo(n, true)
          else inst.seek(n)
        },
      }
      clearInterval(timer)
      timer = setInterval(() => {
        if (!active) return
        try {
          const duration = Number(inst.getDuration()),
            pos = Number(inst.getCurrentTime())
          const playing = yt ? inst.getPlayerState() === 1 : !inst.isPaused()
          state.current.report({
            duration,
            pos,
            playing,
            title: yt ? inst.getVideoData()?.title : null,
            ended: yt ? inst.getPlayerState() === 0 : duration > 0 && pos >= duration - 0.04,
          })
        } catch {}
      }, 55)
    }
    load(src.type)
      .then((Player) => {
        if (!active) return
        const root = document.createElement('div')
        root.id = 'source-play'
        wrapper.replaceChildren(root)
        if (yt)
          inst = new Player(root, {
            width: '100%',
            height: '100%',
            videoId: src.id,
            playerVars: {
              autoplay: 0,
              origin: location.origin,
              start: Math.floor(start),
              playsinline: 1,
            },
            events: { onReady: ready, onError: fail },
          })
        else {
          inst = new Player(root.id, {
            video: src.id,
            width: '100%',
            height: '100%',
            parent: [location.hostname],
            autoplay: false,
            time: t,
          })
          inst.addEventListener(Player.READY, ready)
        }
      })
      .catch(fail)
    return () => {
      active = false
      clearInterval(timer)
      handle.current = null
      inst?.destroy?.()
      wrapper?.replaceChildren()
    }
  }, [src.type, src.id])
  return <div ref={host} className="platformplayer" />
}
