'use client'
import React, { useState, useRef, useEffect } from 'react'
import { playerPicture } from './playerExport.mjs'
import { intactFrame } from './tab.mjs'
import { Play, Pause, ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { size, draw } from './media.mjs'
import { cropRects, isInside } from './cutting.mjs'
import { clamp, clock, round } from './engine.mjs'

const colors = ['#caff49', '#78d5ff']
function guide() {
  const c = document.createElement('canvas')
  c.width = 960
  c.height = 540
  const g = c.getContext('2d')
  g.fillStyle = '#151d27'
  g.fillRect(0, 0, 960, 540)
  g.strokeStyle = '#324253'
  g.lineWidth = 2
  for (let i = 0; i < 960; i += 60) {
    g.beginPath()
    g.moveTo(i, 0)
    g.lineTo(i, 540)
    g.stroke()
  }
  for (let i = 0; i < 540; i += 60) {
    g.beginPath()
    g.moveTo(0, i)
    g.lineTo(960, i)
    g.stroke()
  }
  g.fillStyle = '#90a3b7'
  g.font = '30px Text, Arial'
  g.textAlign = 'center'
  g.fillText('Izquierda', 210, 285)
  g.fillText('Centro', 480, 285)
  g.fillText('Derecha', 750, 285)
  return c
}
export function Viewfinder({
  file,
  src,
  video,
  shared,
  edit,
  zone,
  setZone,
  move,
  clipTime,
  active,
  pos,
  play,
  playing,
  pause,
  seek,
  length,
  beginShare,
  download,
  downloadLabel,
  frameHost,
  shareOK,
  live,
}) {
  const [clean, Clean] = useState(null)
  useEffect(() => {
    if (!frameHost || file) {
      Clean(null)
      return
    }
    const ac = new AbortController()
    let timer
    const tick = async () => {
      const image = await playerPicture(frameHost.current?.querySelector('iframe'), src.id, ac.signal)
      if (ac.signal.aborted) {
        image?.close()
        return
      }
      if (image?.width) {
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        canvas.getContext('2d').drawImage(image, 0, 0)
        image.close()
        Clean(canvas)
      }
      timer = setTimeout(tick, playing ? 100 : 460)
    }
    tick()
    return () => {
      ac.abort()
      clearTimeout(timer)
    }
  }, [frameHost, file, src?.id, playing])
  const [still, Still] = useState(null),
    [snapshot, Snapshot] = useState('Guía de encuadre')
  const original = useRef(null),
    output = useRef(null),
    frozen = useRef(null),
    [frameLabel, FrameLabel] = useState('')
  const [w, h] = size(edit.aspect, 360)
  const inside = isInside(active, pos)
  const time = inside ? clipTime : Math.max(0, Math.min(clipTime - 0.04, length - 0.04))
  const cue = edit.cues.find((c) => c.a <= time && time < c.b)
  const names = edit.layout === 'pack' ? ['Cara', 'Cartas'] : ['Cámara 1', 'Cámara 2']
  useEffect(() => {
    if (file) return
    let cancelled = false
    Still(guide())
    Snapshot('Guía de encuadre')
    if (src?.type !== 'YouTube') return
    const load = (files) => {
      if (!files.length || cancelled) return
      const pic = new Image()
      pic.referrerPolicy = 'no-referrer'
      const format = files.shift()
      pic.onload = () => {
        if (cancelled) return
        if (pic.naturalWidth < 200) {
          load(files)
          return
        }
        Still(pic)
        Snapshot(format === 'mqdefault' ? 'Portada fija de YouTube' : 'Referencia fija de YouTube')
      }
      pic.onerror = () => load(files)
      pic.src = 'https://i.ytimg.com/vi/' + src.id + '/' + format + '.jpg'
    }
    load(['mq2', 'mqdefault'])
    return () => {
      cancelled = true
    }
  }, [src?.id, file])
  useEffect(() => {
    const a = original.current,
      b = output.current
    if (!a || !b) return
    function paint() {
      let ref = file ? video.current : clean || still
      if (shared && !file) {
        const good = shared.readyState >= 2 && intactFrame(shared.videoWidth, shared.videoHeight)
        if (good && playing) {
          if (!frozen.current)
            frozen.current = Object.assign(document.createElement('canvas'), {
              width: 960,
              height: 540,
            })
          frozen.current.getContext('2d').drawImage(shared, 0, 0, 960, 540)
        }
        // Never stretch a clipped region or replace a playing frame with the paused player UI.
        ref = frozen.current || still
        FrameLabel(
          !frozen.current
            ? 'Reproduce para ver la imagen'
            : !good
              ? 'Último cuadro completo'
              : !playing
                ? 'Último cuadro en reproducción'
                : 'Vista de la pestaña',
        )
      } else frozen.current = null
      if (!ref || ('readyState' in ref && ref.readyState < 2)) return
      const sw = ref.videoWidth || ref.width,
        sh = ref.videoHeight || ref.height
      if (!sw || !sh) return
      const W = 640,
        H = Math.round((W * sh) / sw)
      if (a.width !== W || a.height !== H) {
        a.width = W
        a.height = H
      }
      const ctx = a.getContext('2d')
      ctx.drawImage(ref, 0, 0, W, H)
      const rects = cropRects(W, H, w, h, edit.layout, edit.zones)
      if (edit.layout !== 'fit') {
        ctx.fillStyle = 'rgba(6,8,12,.48)'
        ctx.fillRect(0, 0, W, H)
        rects.forEach(([x, y, cw, ch]) =>
          ctx.drawImage(ref, (x * sw) / W, (y * sh) / H, (cw * sw) / W, (ch * sh) / H, x, y, cw, ch),
        )
        rects.forEach(([x, y, cw, ch], i) => {
          ctx.strokeStyle = colors[i]
          ctx.lineWidth = zone === i ? 8 : 4
          ctx.strokeRect(x + 3, y + 3, cw - 6, ch - 6)
          ctx.fillStyle = colors[i]
          ctx.fillRect(x + 3, y + 3, 43, 40)
          ctx.fillStyle = '#0c1015'
          ctx.font = 'bold 28px Arial'
          ctx.fillText(String(i + 1), x + 16, y + 33)
        })
      }
      draw(b.getContext('2d'), ref, edit, time)
    }
    paint()
    const v = file ? video.current : shared
    v?.addEventListener('seeked', paint)
    v?.addEventListener('loadeddata', paint)
    const timer = shared ? setInterval(paint, 200) : null
    return () => {
      clearInterval(timer)
      v?.removeEventListener('seeked', paint)
      v?.removeEventListener('loadeddata', paint)
    }
  }, [clean, file, video, shared, still, w, h, edit, zone, pos, time, playing])
  function update(e) {
    if (edit.layout === 'fit') return
    const r = e.currentTarget.getBoundingClientRect()
    move(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1))
  }
  return (
    <div className="designPreview">
      <div className="between">
        <strong>Vista previa · {edit.aspect}</strong>
        <small className="mono">
          {clock(time, true)} / {clock(length, true)}
        </small>
      </div>
      <div className="viewPair">
        <div className="reference">
          <canvas
            ref={original}
            aria-label="Zonas de la cámara en el original"
            width="640"
            height="360"
            style={{ touchAction: edit.layout === 'fit' ? 'auto' : 'none' }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              update(e)
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) update(e)
            }}
          />
          {edit.layout !== 'fit' && (
            <div className="legend">
              {names.slice(0, edit.layout === 'single' ? 1 : 2).map((name, i) => (
                <button
                  key={i}
                  aria-pressed={zone === i}
                  onClick={() => setZone(i)}
                  style={{ '--zone': colors[i] }}
                >
                  {i + 1} · {name}
                </button>
              ))}
            </div>
          )}
          <small>
            {file
              ? 'Fotograma del original'
              : shared
                ? frameLabel
                : clean
                  ? 'Imagen del video'
                  : snapshot}
          </small>
        </div>
        <canvas
          className="resultPreview"
          ref={output}
          width={w}
          height={h}
          aria-label="Composición del clip"
        />
      </div>
      <div className="between designTransport">
        <button
          className="icon"
          onClick={playing ? pause : play}
          aria-label={playing ? 'Pausar vista previa' : 'Ver montaje desde el inicio'}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <input
          aria-label="Tiempo de la vista previa"
          type="range"
          min="0"
          max={length}
          step=".05"
          value={time}
          onChange={(e) => seek(+e.target.value)}
        />
        <button className="primary downloadHere" onClick={download} disabled={!length}>
          <Download />
          {downloadLabel}
        </button>
      </div>
      {!file && !shared && !clean && (
        <p>
          La imagen fija sirve para preparar el diseño.{' '}
          {shareOK && !live ? (
            <button className="plain link" onClick={beginShare}>
              Ver con la pestaña
            </button>
          ) : (
            'Vincula el video para ver el cuadro exacto.'
          )}
        </p>
      )}
      {edit.layout !== 'fit' && (
        <p>Selecciona {names[zone]} y arrastra su recuadro en la imagen izquierda.</p>
      )}
      {cue && edit.captions !== 'none' && <span className="currentCue">{cue.text}</span>}
    </div>
  )
}

export function SelectionBar({
  active,
  index,
  pos,
  seek,
  playing,
  play,
  pause,
  canPlay,
  action,
  reset,
  clipPlaying,
}) {
  const inside = isInside(active, pos),
    end = Math.abs(pos - active.b) < 0.018
  return (
    <div className="rangeInfo">
      <div className="between">
        <b>
          Tramo {index + 1} · {clock(active.b - active.a, true)}
        </b>
        <button
          className="link plain"
          onClick={playing && clipPlaying ? pause : play}
          disabled={!canPlay}
        >
          {playing && clipPlaying ? <Pause /> : <Play />}
          {playing && clipPlaying ? 'Pausar' : 'Probar tramo'}
        </button>
      </div>
      <div className="rangeTimes">
        <button onClick={() => seek(active.a)}>
          <span>Inicio</span>
          {clock(active.a, true)}
        </button>
        <div className="miniTrack">
          <i
            style={{
              width: 100 * clamp((pos - active.a) / Math.max(0.001, active.b - active.a), 0, 1) + '%',
            }}
          />
        </div>
        <button onClick={() => seek(active.b)}>
          <span>Fin</span>
          {clock(active.b, true)}
        </button>
      </div>
      <div className="between trimState">
        <button aria-label="Retroceder una décima" onClick={() => seek(round(pos - 0.1))}>
          <ChevronLeft />
          0.1 s
        </button>
        <div role="status">
          {!inside && !end ? (
            <button className="plain link" onClick={reset}>
              Fuera del tramo · Volver
            </button>
          ) : end ? (
            'Fin del tramo'
          ) : (
            action || 'Cursor dentro del tramo'
          )}
        </div>
        <button aria-label="Avanzar una décima" onClick={() => seek(round(pos + 0.1))}>
          0.1 s<ChevronRight />
        </button>
      </div>
    </div>
  )
}
