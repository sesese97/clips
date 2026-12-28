'use client'
import React, { useState as state, useRef, useEffect, useMemo } from 'react'
import {
  BookOpen,
  HelpCircle,
  Plus,
  Search,
  Upload,
  Scissors,
  Play,
  Pause,
  Trash2,
  RefreshCw,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  AudioLines,
  Mic2,
  ImagePlus,
  X,
  FileVideo,
  Copy,
  ShieldCheck,
  SlidersHorizontal,
  PenLine,
  Link2,
  LoaderCircle,
  ExternalLink,
  CirclePlay,
  Info,
  Share2,
  FileUp,
  AlignLeft,
  Undo2,
  Sparkles,
} from 'lucide-react'
import { MomentFinder, TextCutter, NoTranscript, Applied } from './finder.jsx'
import { transcriptIndex, editRanges, applyEdits, retainEdits, captionWords } from './selection.mjs'
import { trimAt, splitAt, isInside, currentRange, boundedCursor, seekState } from './cutting.mjs'
import { connectTab, setTabIdentity, mergeWords } from './live.mjs'
import { readRecipe } from './recipe.mjs'
import { mp4Link, remoteFile } from './remote.mjs'
import { renderPlayer, checkPlayer } from './playerExport.mjs'
import { exportPlan, clipName } from './export.mjs'
import { supportsPlayerCapture } from './tab.mjs'
import { askReader, panelWords } from './linkReader.mjs'
import { Viewfinder, SelectionBar } from './viewfinder.jsx'
import { PlatformPlayer } from './player.jsx'
import { roster, teams, variants } from './nfl.mjs'
import {
  profiles,
  correct,
  highlight,
  parseSubs,
  fromLink,
  makeCues,
  glossary,
  norm,
  round,
  clamp,
  clock,
  seconds,
  subtract,
  total,
  pauses,
  union,
  srt,
  locate,
  clipClock,
} from './engine.mjs'
import { titleImage, draw, size, fileMeta, analyzeFile, encode } from './media.mjs'
const dicKey = 'clipsese-nombres-2'
const presets = {
  single: [{ x: 0.5, y: 0.5, z: 1 }],
  fit: [{ x: 0.5, y: 0.5, z: 1 }],
  pack: [
    { x: 0.84, y: 0.46, z: 1.52 },
    { x: 0.36, y: 0.53, z: 1.06 },
  ],
  pod: [
    { x: 0.25, y: 0.5, z: 1.16 },
    { x: 0.75, y: 0.5, z: 1.16 },
  ],
}
function Flag() {
  return (
    <svg viewBox="0 0 36 32" className="symbol" aria-hidden="true">
      <path d="M8 2h5L7 30H2zm9 0 19 14-25 14z" fill="currentColor" />
      <path d="m20 10 8 6-11 6z" fill="#090a0d" />
    </svg>
  )
}
function Platform({ twitch }) {
  return twitch ? (
    <svg viewBox="0 0 24 24" fill="#aa71ff">
      <path d="M4 1 1 5v16h6v3h3l3-3h5l5-5V1z" />
      <path fill="#fff" d="M6 3h15v11l-4 4h-5l-3 3v-3H6z" />
      <path stroke="#9146ff" strokeWidth="2" d="M12 7v5m5-5v5" />
    </svg>
  ) : (
    <svg viewBox="0 0 28 22">
      <rect x="0" y="1" rx="6" width="28" height="20" fill="#ff2438" />
      <path d="M11 6l9 5-9 5z" fill="white" />
    </svg>
  )
}
function ProfileIcon({ kind }) {
  if (kind === 'pod') return <Mic2 />
  if (kind === 'pack')
    return (
      <svg
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      >
        <rect width="16" height="22" rx="2.5" x="12" y="5" transform="rotate(12 20 16)" />
        <path d="M10 7 6 6Q4 6 4 8L2 25Q2 27 5 27L9 28M20 9l1 4 4 2-4 1-2 4-1-4-4-2 4-1-1-4Z" />
      </svg>
    )
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
      <g transform="rotate(-40 16 16)">
        <path d="M1 16Q8 1 25 8Q30 11 31 16Q16 34 1 16Z" transform="translate(0 0)" />
        <path d="M7 10v12m18-12v12M10 16h12m-9-2v4m3-4v4m3-4v4" />
      </g>
    </svg>
  )
}
function saveText(name, txt) {
  const u = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }))
  const l = document.createElement('a')
  l.download = name
  l.href = u
  l.click()
  setTimeout(() => URL.revokeObjectURL(u), 30000)
}
function Time({ value, change, label }) {
  const [v, set] = state(clock(value, true)),
    focus = useRef(false)
  useEffect(() => {
    if (!focus.current) set(clock(value, true))
  }, [value])
  return (
    <input
      className="time"
      aria-label={label}
      value={v}
      onFocus={(e) => {
        focus.current = true
        e.target.select()
      }}
      onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.target.blur()
      }}
      onBlur={() => {
        focus.current = false
        let n = seconds(v)
        set(clock(value, true))
        if (Number.isFinite(n) && n !== value) change(n)
      }}
    />
  )
}
function Overlay({ title, children, close }) {
  useEffect(() => {
    const esc = (e) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [close])
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section role="dialog" aria-label={title} className="modal">
        <div className="between">
          <h2>{title}</h2>
          <button aria-label="Cerrar" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  )
}
function Dictionary({ custom, set, close, pick, inEditor }) {
  const [find, F] = state(''),
    [a, A] = state(''),
    [b, B] = state(''),
    [error, E] = state(''),
    [limit, L] = state(70)
  const items = useMemo(
    () => [
      ...Object.entries(custom).map(([q, v]) => [v, q, 'Aprendido']),
      ...teams.map(([n, ...t]) => [n, t.join(' · '), 'Equipo']),
      ...roster.map((n) => [n, variants[n]?.split('|').join(' · '), 'Jugador']),
      ...Object.entries(variants)
        .filter(([n]) => !roster.includes(n))
        .map(([n, v]) => [n, v.split('|').join(' · '), 'Término']),
    ],
    [custom],
  )
  const list = useMemo(() => items.filter((v) => norm(v.join(' ')).includes(norm(find))), [items, find])
  function persist(next) {
    set(next)
    try {
      localStorage.setItem(dicKey, JSON.stringify(next))
      E('')
    } catch {
      E('El navegador solo conservará los cambios en esta sesión.')
    }
  }
  return (
    <Overlay title="Diccionario NFL" close={close}>
      <p>
        {roster.length.toLocaleString('es-MX')} nombres y {teams.length} equipos. Las correcciones se
        aplican a todos los subtítulos y se guardan en este navegador.
      </p>
      <p className="dictHint">
        {inEditor
          ? 'Elige un nombre para localizar sus menciones en este video.'
          : 'Elige un nombre para añadirlo a las palabras clave de tu siguiente análisis.'}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!norm(a) || !norm(b)) return
          persist({ ...custom, [a.trim()]: b.trim() })
          F('')
          A('')
          B('')
        }}
        className="pairs"
      >
        <input
          required
          placeholder="Lo que se escuchó"
          maxLength={65}
          value={a}
          onChange={(e) => A(e.target.value)}
        />
        <input
          required
          placeholder="Nombre correcto"
          maxLength={65}
          value={b}
          onChange={(e) => B(e.target.value)}
        />
        <button className="primary">Añadir</button>
      </form>
      <div className="between">
        <label className="link">
          <FileUp />
          Importar CSV
          <input
            type="file"
            hidden
            accept=".csv,.txt"
            onChange={async (e) => {
              const f = e.target.files[0]
              if (!f) return
              if (f.size > 200000) return E('Usa un CSV de hasta 200 KB.')
              const rows = (await f.text())
                .split(/\r?\n/)
                .map((l) => l.split(/[,\t;]/).map((q) => q.trim().slice(0, 65)))
                .filter(([x, y]) => norm(x) && norm(y))
              if (!rows.length) return E('Usa dos columnas separadas por coma, variante y nombre.')
              persist({ ...custom, ...Object.fromEntries(rows) })
            }}
          />
        </label>
        <button
          className="plain"
          disabled={!Object.keys(custom).length}
          onClick={() =>
            saveText(
              'Mi-diccionario.csv',
              Object.entries(custom)
                .map((row) =>
                  row.map((x) => x.replace(/[,;\r\n]/g, ' ').replace(/^[=+@-]/, "'")).join(','),
                )
                .join('\n'),
            )
          }
        >
          Descargar mis términos
        </button>
      </div>
      {error && <p>{error}</p>}
      <div className="find">
        <Search />
        <input
          placeholder="Buscar equipo, jugador o término"
          value={find}
          onChange={(e) => {
            F(e.target.value)
            L(70)
          }}
        />
      </div>
      <div className="dictionary">
        {list.slice(0, limit).map(([n, a, k], i) => (
          <div key={i} className="between">
            <button
              type="button"
              className="dictPick"
              aria-label={(inEditor ? 'Buscar en el video · ' : 'Añadir a palabras clave · ') + n}
              onClick={() => pick(n)}
            >
              <span>
                <b>{n}</b>
                <small>{a}</small>
              </span>
              <span>
                {inEditor ? <Search /> : <Plus />}
                {inEditor ? 'Buscar' : 'Añadir'}
              </span>
            </button>
            {k === 'Aprendido' && (
              <button
                title="Borrar corrección"
                onClick={() => {
                  let next = { ...custom }
                  delete next[a]
                  persist(next)
                }}
              >
                <Trash2 />
              </button>
            )}
          </div>
        ))}
        {!list.length && <p>Sin coincidencias. Puedes agregar una corrección arriba.</p>}
        {list.length > limit && <button onClick={() => L(limit + 100)}>Ver más</button>}
      </div>
    </Overlay>
  )
}
function Help({ close }) {
  return (
    <Overlay title="Cómo recortar" close={close}>
      <h3>1. Abre tu material</h3>
      <p>
        Pega el enlace de un video publicado o elige tu archivo. Selecciona un perfil y escribe nombres
        si buscas una jugada o una carta concreta.
      </p>
      <h3>2. Obtén la transcripción</h3>
      <p>
        Los enlaces de YouTube buscan texto al abrirse. Si la plataforma no entrega las frases, en
        Cortar por texto pulsa Transcribir desde aquí. En Chrome de escritorio elige la misma pestaña
        con audio y reproduce el video. El reconocimiento es local, por bloques, y procesa lo que
        escuchas. Detén la captura al terminar. También puedes vincular la grabación en cualquier
        dispositivo compatible. No hace falta un SRT.
      </p>
      <h3>3. Busca en Momentos</h3>
      <p>
        La detección rápida combina pistas de la voz, los nombres y el volumen. Pulsa Buscar con IA para
        ordenar los fragmentos por lo que se dice. Puedes describir una escena o dejar la búsqueda
        vacía. El análisis utiliza un modelo multilingüe local. No interpreta la imagen de las cartas.
      </p>
      <h3>4. Corta con las palabras</h3>
      <p>
        En Cortar por texto, busca el nombre del jugador, su apellido o un apodo. Los filtros cuentan
        frases. Jugador muestra los nombres detectados en la grabación. Carta busca menciones de sobres,
        firmas y cartas. Toca el tiempo para escuchar la frase. Si hay varias, usa las flechas para ir a
        la siguiente. Pulsa la primera y la última palabra o elige una frase. Crear clip inicia un
        montaje con la selección. Añadir une otro fragmento aunque venga de otro minuto. Quitar omite
        ese intervalo y conserva el resto.
      </p>
      <p>
        Puedes regresar con Deshacer y revisar con Ver clip. El límite es de tres minutos en total. Los
        subtítulos externos son opcionales. Si el video es largo, puedes elegir tiempos y transcribir
        solo el montaje en Más opciones.
      </p>
      <h3>5. Revisa tus cortes</h3>
      <p>
        Recorre el original y pulsa Fijar inicio. Muévete al último segundo que quieres y pulsa Fijar
        fin. Con Probar tramo escuchas esa parte. Con Ver montaje revisas todos los cortes. Dividir
        separa el tramo y conserva las dos partes. Para eliminar la pausa entre dos tiempos usa Marcar
        inicio del hueco y Quitar de … a aquí.
      </p>
      <h3>6. Diseño y descarga</h3>
      <p>
        Elige una cámara y arrastra su recuadro. El panel derecho muestra la composición. En un enlace
        sin acceso al fotograma, se indica que la referencia es fija. Vincula la misma grabación para
        ver el fotograma exacto y exportar el MP4.
      </p>
      <p>
        Para exportar tus propios videos de YouTube en Chrome de escritorio puedes usar Activar
        descarga. La extensión procesa los tramos seleccionados durante la reproducción sin compartir tu
        pantalla. En móvil necesitas el video o un enlace directo a un MP4 que admita lectura parcial.
      </p>
      <p>
        Con el video disponible, pulsa Descargar MP4. En iPhone o iPad, elige Compartir y después
        Guardar video para abrir tu clip en TikTok desde Fotos. El editor no publica en tu cuenta.
      </p>
      <h3>Privacidad</h3>
      <p>
        Los archivos se procesan en este dispositivo. Whisper descarga el modelo de voz al transcribir
        por primera vez. Buscar con IA descarga otro modelo para comparar frases. El navegador puede
        guardar los modelos en caché. Al pegar un enlace se consulta la plataforma. El editor solo
        guarda tus términos personalizados. Si recargas, pierdes la edición. Descarga antes de salir.
      </p>
    </Overlay>
  )
}
const demoSubs = `1
00:00:00,000 --> 00:00:02,720
¿A quién alinearías esta semana en fantasy?

2
00:00:03,100 --> 00:00:07,650
Si tienes a los Vaqueros de Dallas, ojo con el partido del domingo.

3
00:00:10,000 --> 00:00:13,030
Me preguntan por Josh Allen y por Patrick Mahomes.

4
00:00:13,410 --> 00:00:17,950
Yo me quedo con Josh Allen por su volumen de acarreos en la zona roja.

5
00:00:20,300 --> 00:00:24,640
Ahora sí, vamos a abrir el último sobre de cartas de la NFL.

6
00:00:26,990 --> 00:00:31,580
¡No puede ser! ¡Nos salió una carta autografiada de los Cowboys!

7
00:00:31,960 --> 00:00:35,210
Es el mejor sobre que hemos abierto en todo el año.`

export default function Studio() {
  const [mode, Mode] = state('pack'),
    [lang, Lang] = state('es'),
    [focus, Focus] = state(''),
    [target, Target] = state(45),
    [link, Link] = state(''),
    [picked, Pick] = state(null)
  const [session, Session] = state(null),
    [busy, Busy] = state(''),
    [warning, Warn] = state(''),
    [modal, Modal] = state(''),
    [custom, Custom] = state({}),
    [auto, Auto] = state(true),
    [drag, Drag] = state(false)
  const active = useRef(null),
    choose = useRef(null),
    prefill = useRef(null),
    dictionaryTarget = useRef(null),
    keywordInput = useRef(null)
  useEffect(() => {
    try {
      Custom(JSON.parse(localStorage.getItem(dicKey) || '{}'))
    } catch {}
    if (restoreRecipe(location.hash)) history.replaceState(null, '', location.pathname)
    return () => active.current?.abort()
  }, [])
  function restoreRecipe(hash) {
    const item = readRecipe(hash)
    if (!item) return false
    prefill.current = item
    Link(item.url)
    if (item.mode) Mode(item.mode)
    return true
  }
  function pasteLink(value) {
    try {
      const u = new URL(value.trim())
      if (u.origin === location.origin && u.pathname === location.pathname && restoreRecipe(u.hash))
        return
    } catch {}
    if (prefill.current?.url !== value.trim()) prefill.current = null
    Link(value)
  }
  async function begin(example = false) {
    if (busy) return
    const source = fromLink(link),
      recipe = !example && source && prefill.current?.url === source.url ? prefill.current : null
    const direct = !example && !picked && !source && mp4Link(link, location.origin)
    if (!example && !picked && !source && !direct) {
      Warn('Pega el enlace de YouTube, de Twitch o de un MP4, o selecciona un video.')
      return
    }
    Warn('')
    const control = (active.current = new AbortController()),
      signal = control.signal
    try {
      Busy('Abriendo video…')
      let file = example
        ? new File([await (await fetch('/ejemplo.mp4', { signal })).blob()], 'Ejemplo.mp4', {
            type: 'video/mp4',
          })
        : picked || (direct ? await remoteFile(direct, signal) : null)
      let meta,
        transcriptStatus = '',
        trackLanguage = '',
        label,
        words = [],
        src = file && !recipe ? null : source
      if (file) {
        meta = await fileMeta(file, signal)
        if (recipe && Math.max(...recipe.parts.map((s) => s.b)) > meta.duration + 0.02)
          throw Error('El archivo es más corto que los tramos elegidos.')
        label = example ? 'Ejemplo · Fantasy y pack opening' : file.name
        if (example) words = parseSubs(demoSubs)
      } else {
        Busy('Comprobando video y subtítulos…')
        const info = await fetch('/engine/source', {
          method: 'POST',
          body: JSON.stringify({ type: src.type, id: src.id, lang }),
          signal,
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
        })
          .then((r) => r.json())
          .catch(() => ({}))
        meta = {
          duration: Math.max(
            info.duration || 0,
            recipe?.duration || 0,
            ...(recipe?.parts.map((v) => v.b) || [0]),
          ),
          width: 1920,
          height: 1080,
        }
        label = info.title || src.type
        words = Array.isArray(info.words) ? info.words : []
        transcriptStatus = info.status || 'unavailable'
        trackLanguage = info.language || ''
        if (info.media && !signal.aborted) {
          Busy('Comprobando imagen y audio…')
          try {
            const candidate = await remoteFile(info.media, signal)
            const sourceMeta = await fileMeta(candidate, signal)
            if (recipe) exportPlan(recipe.parts, sourceMeta.duration)
            if (!meta.duration || Math.abs(sourceMeta.duration - meta.duration) <= 3) {
              file = candidate
              meta = sourceMeta
            }
          } catch {
            // The platform may expose a player without an accessible file.
            // Keep the playable embed, transcript and editing timeline.
          }
        }
      }
      if (signal.aborted) return
      Session({
        meta,
        label,
        transcriptStatus,
        trackLanguage,
        file,
        src,
        words,
        recipe,
        mode,
        lang,
        focus,
        target,
        auto: auto && !words.length,
        example,
      })
      window.scrollTo(0, 0)
    } catch (e) {
      if (!signal.aborted) Warn(e.message)
    } finally {
      if (active.current === control) Busy('')
    }
  }
  function end() {
    active.current?.abort()
    Session(null)
    Pick(null)
    Link('')
    Warn('')
    Modal('')
    prefill.current = null
  }
  const fileHandler = (f) => {
    if (f) {
      Pick(f)
      if (prefill.current?.url !== link) Link('')
      Warn('')
    }
  }
  const close = () => Modal('')
  return (
    <>
      <nav>
        <div className="navbody">
          <div className="brand">
            <Flag />
            <b>
              CLIP<span>SESE</span>
            </b>
            <i /> <em>STUDIO</em>
          </div>
          <div className="actions">
            <button className="plain" onClick={() => Modal('dic')}>
              <BookOpen />
              Diccionario NFL
            </button>
            <button className="plain help" aria-label="Ayuda" onClick={() => Modal('help')}>
              <HelpCircle />
              <span>Ayuda</span>
            </button>
            {session && (
              <button onClick={() => Modal('end')} className="smallBtn">
                <X />
                Cerrar
              </button>
            )}
          </div>
        </div>
      </nav>
      {!session ? (
        <main
          className={'home' + (drag ? ' drag' : '')}
          onDragOver={(e) => {
            e.preventDefault()
            Drag(true)
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) Drag(false)
          }}
          onDrop={(e) => {
            e.preventDefault()
            Drag(false)
            fileHandler(e.dataTransfer.files[0])
          }}
        >
          <div className="hero">
            <div className="art" />
            <div className="glow" />
            <div className="heroInner">
              <div className="kicker">
                <span className="slashes" /> ESTUDIO DE CLIPS
              </div>
              <h1>
                Del directo <span>al clip.</span>
              </h1>
              <p>Encuentra los mejores momentos de tu stream o podcast.</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  begin()
                }}
              >
                <div className="sourcebox">
                  {picked ? (
                    <>
                      <FileVideo />
                      <b>{picked.name}</b>
                      <button type="button" className="icon" title="Quitar" onClick={() => Pick(null)}>
                        <X />
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="platforms">
                        <Platform />
                        <Platform twitch />
                      </div>
                      <input
                        aria-label="Enlace del video"
                        type="text"
                        inputMode="url"
                        autoComplete="off"
                        placeholder="YouTube, Twitch, MP4 o enlace de tus cortes"
                        value={link}
                        onChange={(e) => {
                          pasteLink(e.target.value)
                          Warn('')
                        }}
                      />
                    </>
                  )}
                  <button className="primary analyze" disabled={!!busy}>
                    {busy ? <LoaderCircle className="spin" /> : <Sparkles />}
                    {busy ||
                      (prefill.current?.url === link
                        ? 'Abrir montaje'
                        : auto
                          ? 'Analizar'
                          : 'Abrir video')}
                  </button>
                </div>
                {!picked && fromLink(link) && (
                  <p className="sourceRequirement">
                    <Info />
                    {fromLink(link).type === 'YouTube'
                      ? 'Para descargar desde el reproductor se necesita la extensión de ClipSese en Chrome de escritorio. En móvil usa un MP4.'
                      : 'Para exportar un VOD de Twitch necesitas el video o su MP4 directo.'}
                  </p>
                )}
                {prefill.current?.url === link && (
                  <p className="note">
                    <Check />
                    {prefill.current.parts.length}{' '}
                    {prefill.current.parts.length === 1 ? 'tramo' : 'tramos'} ·{' '}
                    {clock(total(prefill.current.parts), true)} ·{' '}
                    {prefill.current.design?.aspect || 'Encuadre guardado'} · Cortes recuperados
                  </p>
                )}
                <div className="sourcealt">
                  <button className="plain link" type="button" onClick={() => choose.current.click()}>
                    <Upload />
                    {picked ? 'Cambiar video' : 'Elegir video'}
                  </button>
                  <input
                    ref={choose}
                    type="file"
                    accept="video/*"
                    hidden
                    onChange={(e) => {
                      fileHandler(e.target.files[0])
                      e.target.value = ''
                    }}
                  />
                  {busy && (
                    <button
                      type="button"
                      onClick={() => {
                        active.current?.abort()
                        Busy('')
                      }}
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </form>
            </div>
          </div>
          {warning && (
            <div className="notice amber" role="alert">
              {warning}
            </div>
          )}
          <div className="sectionhead">
            <h2>Tipo de contenido</h2>
            <small>Elige cómo detectar y encuadrar los momentos</small>
          </div>
          <div className="profiles">
            {Object.entries(profiles).map(([k, m]) => (
              <button
                key={k}
                className={'profile ' + (mode === k ? 'on' : '')}
                aria-pressed={mode === k}
                onClick={() => Mode(k)}
              >
                <span className="bigicon">
                  <ProfileIcon kind={k} />
                </span>
                <div>
                  <b>{m.name}</b>
                  <small>{m.desc}</small>
                </div>
                <i className="circle">{mode === k && <Check size={12} strokeWidth={3.4} />}</i>
              </button>
            ))}
          </div>
          <div className="settings">
            <label>
              <span>Idioma principal</span>
              <select value={lang} onChange={(e) => Lang(e.target.value)}>
                <option value="es">Español (México)</option>
                <option value="en">English</option>
                <option value="auto">Automático</option>
              </select>
            </label>
            <label>
              <span>Duración objetivo</span>
              <select value={target} onChange={(e) => Target(+e.target.value)}>
                {[15, 30, 45, 60, 90, 120, 180].map((t) => (
                  <option value={t} key={t}>
                    {t >= 120 ? t / 60 + ' minutos' : t + ' segundos'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>
                Palabras clave <small>Opcional</small>
              </span>
              <input
                ref={keywordInput}
                value={focus}
                maxLength={180}
                onChange={(e) => Focus(e.target.value)}
                placeholder="Ej. Cowboys, JSN, parche, rookie card…"
              />
            </label>
          </div>
          <div className="between bottom">
            <label className="check">
              <input type="checkbox" checked={auto} onChange={(e) => Auto(e.target.checked)} />
              Transcribir automáticamente los archivos de video
            </label>
            <small>
              <ShieldCheck /> Sesión privada
            </small>
          </div>
          <p className="explain">
            Los enlaces de YouTube y Twitch pueden abrir solo el reproductor. Para crear un MP4
            necesitas acceso al video y al audio. También puedes usar un enlace directo al MP4 con
            lectura por partes. Los cortes se procesan en tu dispositivo.
          </p>
        </main>
      ) : (
        <Editor {...{ session, custom, dictionaryTarget }} dictOpen={() => Modal('dic')} />
      )}
      {modal === 'dic' && (
        <Dictionary
          custom={custom}
          set={Custom}
          close={close}
          inEditor={!!session}
          pick={(name) => {
            close()
            if (session) dictionaryTarget.current?.({ query: name })
            else {
              const terms = focus
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
              if (!terms.some((t) => norm(t) === norm(name))) terms.push(name)
              if (terms.join(', ').length <= 180) {
                Focus(terms.join(', '))
                Warn('')
              } else Warn('Quita alguna palabra clave para añadir otro nombre.')
              requestAnimationFrame(() => {
                keywordInput.current?.scrollIntoView({ block: 'center' })
                keywordInput.current?.focus({ preventScroll: true })
              })
            }
          }}
        />
      )}
      {modal === 'help' && <Help close={close} />}
      {modal === 'end' && (
        <Overlay title="Cerrar sesión" close={close}>
          <p>
            Se perderán los cortes, la transcripción y las imágenes de esta sesión. Tus descargas y el
            diccionario se conservarán.
          </p>
          <div className="actions">
            <button onClick={close}>Volver</button>
            <button className="primary" onClick={end}>
              Cerrar sesión
            </button>
          </div>
        </Overlay>
      )}
    </>
  )
}

function Wave({ dur, env, spans, pos, seek, gaps }) {
  const c = useRef(null),
    [zoom, Z] = state(0)
  const view = zoom ? Math.min(dur, zoom) : dur
  const lo = clamp(pos - view / 2, 0, dur - view)
  useEffect(() => {
    let ctx = c.current.getContext('2d'),
      w = 1400,
      h = 106
    ctx.clearRect(0, 0, w, h)
    const xpos = (t) => ((t - lo) / view) * w
    ctx.fillStyle = '#202329'
    ctx.fillRect(0, 0, w, h)
    for (let g of gaps) {
      ctx.fillStyle = '#101216'
      ctx.fillRect(xpos(g.a), 0, xpos(g.b) - xpos(g.a), h)
    }
    for (let s of spans) {
      ctx.fillStyle = '#bffa4922'
      ctx.fillRect(xpos(s.a), 0, xpos(s.b) - xpos(s.a), h)
    }
    for (let i = 0; i < w; i += 6) {
      const t = lo + (i / w) * view,
        idx = Math.floor(t * 4)
      let y = 0
      if (env.length) {
        for (let j = idx; j <= idx + Math.floor((24 * view) / w); j++) y = Math.max(y, env[j] || 0)
      } else y = i % 60 === 0 ? 27 : 9
      ctx.fillStyle = spans.some((s) => t >= s.a && t < s.b) ? '#caff49' : '#687282'
      ctx.fillRect(i, (100 - y) / 2, 3, Math.max(3, y))
    }
    ctx.fillStyle = 'white'
    ctx.fillRect(clamp(xpos(pos), 0, w - 4), 0, 4, h)
  }, [pos, env, spans, view, lo, gaps])
  const pointer = (e) => {
    let r = e.currentTarget.getBoundingClientRect()
    seek(clamp(lo + ((e.clientX - r.left) / r.width) * view, 0, dur))
  }
  return (
    <div className="wave">
      <div className="between">
        <small>
          {env.length ? 'Nivel de audio' : 'Línea del original'} · {clock(lo)} – {clock(lo + view)}
        </small>
        <div className="chips">
          {[
            [0, 'Todo'],
            [300, '5 min'],
            [60, '1 min'],
            [15, '15 s'],
          ]
            .filter(([n]) => n < dur)
            .map(([n, t]) => (
              <button className={zoom === n ? 'active' : ''} key={n} onClick={() => Z(n)}>
                {t}
              </button>
            ))}
        </div>
      </div>
      <canvas
        aria-label="Pulsa para moverte por la grabación"
        ref={c}
        width="1400"
        height="106"
        onPointerDown={pointer}
      />
    </div>
  )
}
function Slide({ label, value, change, min = 0, max = 1, step = 0.01 }) {
  return (
    <label className="slide">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => change(+e.target.value)}
      />
      <small>{round(value)}</small>
    </label>
  )
}
function Chips({ options, value, change }) {
  return (
    <div className="chips">
      {options.map(([k, label]) => (
        <button key={k} onClick={() => change(k)} className={k === value ? 'active' : ''}>
          {label}
        </button>
      ))}
    </div>
  )
}
function Editor({ session, custom, dictOpen, dictionaryTarget }) {
  const { src, example, mode, focus, target, recipe, lang } = session
  const [file, File] = state(session.file),
    [meta, Meta] = state(session.meta),
    [label, Label] = state(session.label)
  const dur = meta.duration
  const [raw, Raw] = state(session.words),
    [energy, Energy] = state([]),
    [coverage, Coverage] = state(session.words.length ? null : []),
    [stage, Stage] = state('')
  const external = useRef(null),
    pending = useRef(null),
    tabIdentity = useRef(null),
    liveJob = useRef(null),
    chooserJob = useRef(null),
    [checking, Checking] = state(false),
    [playerAccess, PlayerAccess] = state(false),
    [retryBridge, RetryBridge] = state(0),
    [probing, Probing] = state(false),
    [makeText, MakeText] = state(false),
    [captioning, Captioning] = state(false),
    captionTask = useRef(null),
    [mediaUrl, MediaUrl] = state(''),
    [shareHint, ShareHint] = state(''),
    [dragVideo, DragVideo] = state(false),
    [exportError, ExportError] = state(''),
    sourceJob = useRef(null),
    [captionsState, CaptionsState] = state(session.transcriptStatus),
    [languageTrack, TrackLanguage] = state(session.trackLanguage),
    [hasReader, HasReader] = state(false),
    [reading, Reading] = state(false),
    [readerMsg, ReaderMsg] = state(''),
    [canCapture, CanCapture] = state(false),
    [live, Live] = state(false),
    [liveMessage, LiveMessage] = state(''),
    [shared, Shared] = state(null),
    [refreshing, Refreshing] = state(false),
    [viewMode, ViewMode] = state('source'),
    [connected, Connected] = state(false),
    [failed, Failure] = state(false)
  const design = recipe && recipe.mode === mode ? recipe.design : null
  const presetCuts = recipe?.parts
  const [spans, Spans] = state(presetCuts?.length ? presetCuts : [{ a: 0, b: Math.min(target, dur) }]),
    [history, History] = state([]),
    [index, Index] = state(0),
    [pos, Pos] = state(presetCuts?.[0]?.a || 0)
  const [layout, Layout] = state(design?.layout ?? (example ? 'fit' : profiles[mode].layout)),
    [zones, Zones] = state(design?.zones ?? presets[layout]),
    [zone, Zone] = state(0),
    [aspect, Aspect] = state(design?.aspect ?? (example ? '16:9' : '9:16')),
    [quality, Q] = state(design?.quality ?? 720)
  const [tab, Tab] = state(src && !session.words.length && !session.file ? 'text' : 'ideas'),
    [request, Request] = state(null),
    [cutAction, Action] = state(''),
    [original, Original] = state(false),
    [title, Title] = state(recipe?.title || ''),
    [style, Style] = state(design?.style ?? 'broadcast'),
    [titleA, TA] = state(design?.titleA ?? 0),
    [titleDur, TD] = state(design?.titleDur ?? 4),
    [titleY, TY] = state(design?.titleY ?? 0.14),
    [imgs, Imgs] = state([]),
    [selected, Sel] = state(0),
    [cap, Cap] = state(design?.cap ?? 'pop'),
    [capY, CY] = state(design?.capY ?? 0.75)
  const [err, Err] = state(''),
    [edits, Edits] = state([]),
    [making, Making] = state(''),
    [progress, P] = state(0),
    [result, Result] = state(null),
    [playing, Playing] = state(false),
    [waiting, Waiting] = state(false),
    [embedStart, ES] = state(Math.floor(pos)),
    [modal, Modal] = state(''),
    [mark, Mark] = state(null),
    [queryT, QueryT] = state(''),
    [selection, Selection] = state(null),
    [copied, Copied] = state(false)
  const video = useRef(null),
    screen = useRef(null),
    attachInput = useRef(null),
    proc = useRef(null),
    run = useRef(false),
    last = useRef(null),
    timer = useRef(0),
    scrub = useRef(null),
    chosen = useRef(false),
    asr = useRef(null),
    clip = useRef(false),
    onFrame = useRef(null),
    audition = useRef(null),
    side = useRef(null),
    sideBody = useRef(null),
    monitor = useRef(null)
  const length = total(spans)
  const active = spans[index] || { a: 0, b: 0 }
  const clipTime = clipClock(spans, index, pos)
  const dictionary = useMemo(() => glossary(custom), [custom])
  const fixed = useMemo(() => correct(raw, dictionary), [raw, dictionary])
  const words = useMemo(
    () => applyEdits(fixed, edits, (items) => correct(items, dictionary)),
    [fixed, edits, dictionary],
  )
  const { lines, clips } = useMemo(
    () => highlight(words, energy, mode, dur, focus, target),
    [words, energy, mode, dur, focus, target],
  )
  const lookup = useMemo(() => transcriptIndex(lines), [lines])
  const spokenWords = useMemo(() => captionWords(words), [words])
  const cues = useMemo(() => makeCues(spans, spokenWords), [spans, spokenWords])
  const gaps = useMemo(() => pauses(words, energy, dur, 0.95, coverage), [words, energy, dur, coverage])
  const titleCanvas = useMemo(
    () => (title ? titleImage(title, style, aspect, quality) : null),
    [title, style, aspect, quality],
  )
  const edit = useMemo(
    () => ({
      spans,
      layout,
      zones,
      aspect,
      quality,
      captions: cap,
      capY,
      cues,
      images: [
        ...imgs,
        ...(titleCanvas
          ? [{ img: titleCanvas, a: titleA, b: round(titleA + titleDur), x: 0.5, y: titleY, w: 0.88 }]
          : []),
      ],
    }),
    [
      spans,
      layout,
      zones,
      aspect,
      quality,
      cap,
      capY,
      cues,
      imgs,
      titleCanvas,
      titleA,
      titleDur,
      titleY,
    ],
  )
  const cutOpen =
    src &&
    src.url +
      (src.type === 'YouTube'
        ? '&t=' + Math.floor(pos) + 's'
        : '?t=' +
          Math.floor(pos / 3600) +
          'h' +
          Math.floor((pos / 60) % 60) +
          'm' +
          Math.floor(pos % 60) +
          's')
  const recipeLink =
    src &&
    typeof location !== 'undefined' &&
    location.origin +
      location.pathname +
      '#' +
      new URLSearchParams({
        [src.type === 'YouTube' ? 'yt' : 'tw']: src.id,
        dur: String(dur),
        cuts: spans.map((s) => s.a + '-' + s.b).join(','),
        mode,
        title,
        design: JSON.stringify(
          { layout, zones, aspect, quality, style, titleA, titleDur, titleY, cap, capY },
          (_, v) => (typeof v === 'number' ? round(v) : v),
        ),
      }).toString()
  function error(x) {
    Err(x)
    clearTimeout(timer.current)
    if (x) timer.current = setTimeout(() => Err(''), 11000)
  }
  useEffect(() => {
    const leaving = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', leaving)
    return () => {
      window.removeEventListener('beforeunload', leaving)
    }
  }, [])
  function pause() {
    pending.current = null
    audition.current = null
    run.current = false
    video.current?.pause()
    external.current?.pause()
    Playing(false)
  }
  function paint(t = pos) {
    const v = video.current,
      c = screen.current
    if (!c || !v || v.readyState < 2) return
    const ctx = c.getContext('2d', { alpha: false })
    if (original) ctx.drawImage(v, 0, 0, c.width, c.height)
    else draw(ctx, v, edit, clipClock(spans, index, t))
  }
  function go(t, play = false, i = index, montage = false, previewing = false) {
    if (!previewing) audition.current = null
    t = round(clamp(t, 0, dur))
    Index(i)
    Pos(t)
    ViewMode(montage ? 'clip' : previewing ? 'selection' : 'source')
    clip.current = montage
    run.current = play
    if (!file) {
      clearTimeout(scrub.current)
      pending.current = { time: t, play, when: Date.now() }
      if (external.current) {
        if (!play) {
          external.current.pause()
          Playing(false)
        }
        external.current.seek(t)
        if (play) {
          external.current.play()
          Playing(true)
        }
      } else scrub.current = setTimeout(() => ES(t), 350)
      return
    }
    const v = video.current
    if (!v) return
    if (!play) {
      v.pause()
      Playing(false)
    }
    if (v.readyState > 0) v.currentTime = Math.min(t, Math.max(0, v.duration - 0.001))
    if (play)
      v.play()
        .then(() => Playing(true))
        .catch((e) => {
          if (e.name !== 'AbortError') {
            pause()
            error('Pulsa reproducir otra vez para iniciar el video.')
          }
        })
  }
  function showSide(tabId) {
    if (tabId === 'visual') {
      Original(false)
      if (!isInside(active, pos)) {
        go(active.a, false, index, true)
      }
    }
    Tab(tabId)
    if (sideBody.current) sideBody.current.scrollTop = 0
    requestAnimationFrame(() => {
      const el = side.current
      if (
        el &&
        (window.innerWidth <= 800 ||
          el.getBoundingClientRect().top < 0 ||
          el.getBoundingClientRect().top > window.innerHeight * 0.55)
      )
        el.scrollIntoView({ block: 'start' })
    })
  }
  function openText(params = {}) {
    Request({ ...params })
    showSide('text')
  }
  dictionaryTarget.current = openText
  function focusPlayer() {
    if (!monitor.current) return
    const rect = monitor.current.getBoundingClientRect()
    if (rect.top < 0 || rect.bottom > window.innerHeight)
      monitor.current.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  function seekText(time) {
    seekOriginal(time)
  }
  function preview(parts) {
    if (!parts.length) return
    if (!file && !external.current) {
      go(parts[0].a)
      error('Marqué el inicio. Usa el reproductor de la plataforma para escuchar el original.')
      focusPlayer()
      return
    }
    Original(true)
    audition.current = { parts, i: 0 }
    go(parts[0].a, true, index, false, true)
    focusPlayer()
  }
  function checkPreview(t, margin) {
    const state = audition.current
    if (!state || !run.current || t < state.parts[state.i].b - margin) return false
    if (++state.i < state.parts.length) go(state.parts[state.i].a, true, index, false, true)
    else {
      pause()
      go(state.parts.at(-1).b)
      ViewMode('endPreview')
    }
    return true
  }
  function apply(parts, how) {
    const result = editRanges(spans, parts, how, dur)
    if (result.error) {
      error(result.error)
      return false
    }
    if (!setCuts(result.parts, result.index)) return false
    Original(false)
    clip.current = true
    ViewMode('clip')
    Action(how === 'append' ? 'Tramo añadido' : how === 'remove' ? 'Corte aplicado' : 'Clip creado')
    return true
  }
  function next() {
    if (audition.current) {
      checkPreview(Infinity, 0)
      return
    }
    if (index + 1 < spans.length) go(spans[index + 1].a, true, index + 1, true)
    else {
      pause()
      go(spans.at(-1).b, false, spans.length - 1, true)
      ViewMode('end')
    }
  }
  function onPlatform({ pos: t, duration, playing: on, title: trackTitle, ended }) {
    if (chooserJob.current || proc.current || file) return
    if (!connected) Connected(true)
    if (!dur && duration > 0.1 && Number.isFinite(duration)) {
      Meta({ ...meta, duration })
      Spans([{ a: 0, b: Math.min(duration, target) }])
    }
    if (captionsState === 'reader' && dur && duration > dur + 0.5 && Number.isFinite(duration))
      Meta({ ...meta, duration })
    if (trackTitle && trackTitle !== label) Label(trackTitle)
    if (!Number.isFinite(t) || t < 0) return
    const status = seekState(pending.current, t, on, Date.now())
    if (status === 'keep') {
      pending.current = null
      return
    }
    if (status === 'wait') return
    pending.current = null
    if (status === 'timeout') {
      pause()
      if (liveJob.current?.listen) liveJob.current?.controller.abort()
      error('El reproductor no llegó al punto elegido. Inicia el video y vuelve a pulsar Ver clip.')
      return
    }
    if (on || (ended && run.current)) {
      if (checkPreview(t, 0.028)) return
      if (run.current && clip.current && (ended || t >= active.b - 0.045)) {
        next()
        return
      }
      if (!run.current && on) {
        run.current = true
        clip.current = false
        ViewMode('source')
      }
      if (playing !== on) Playing(on)
      if (ended) run.current = false
      if (Math.abs(t - pos) > 0.038) Pos(round(t))
      if (ended && liveJob.current?.listen) liveJob.current?.finish?.()
    } else {
      if (playing) Playing(false)
      // A paused embedded player may keep returning the previous keyframe. The editor owns the paused cursor.
    }
  }
  useEffect(() => {
    if (!file) return
    const v = video.current,
      url = file.remote ? file.url : URL.createObjectURL(file)
    if (file.remote) v.crossOrigin = 'anonymous'
    else v.removeAttribute('crossorigin')
    v.src = url
    v.load()
    Waiting(true)
    return () => {
      v.pause()
      v.removeAttribute('src')
      v.load()
      if (!file.remote) URL.revokeObjectURL(url)
    }
  }, [file])
  onFrame.current = () => {
    const v = video.current
    if (!v || v.readyState < 2 || v.seeking || v.paused) return
    if (checkPreview(v.currentTime, 0.012)) return
    if (clip.current && v.currentTime >= active.b - 0.018 && run.current) {
      next()
      return
    }
    paint(v.currentTime)
    if (Math.abs(v.currentTime - pos) > 0.06) Pos(v.currentTime)
  }
  useEffect(() => {
    if (!playing || !file) return
    let anim
    const tick = () => {
      onFrame.current()
      anim = requestAnimationFrame(tick)
    }
    anim = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(anim)
  }, [playing, file])
  useEffect(() => {
    paint()
  }, [pos, edit, original, file, index])
  function stopASR() {
    asr.current?.abort()
    Stage('')
  }
  async function analyze(f, duration, parts, onlyWave = false) {
    asr.current?.abort()
    Request(null)
    const control = (asr.current = new AbortController()),
      signal = control.signal,
      ranges = parts ? union(parts) : [{ a: 0, b: duration }]
    let done = 0
    Stage('Leyendo el audio')
    try {
      await analyzeFile(
        f,
        duration,
        lang,
        signal,
        (x) => {
          if (signal.aborted) return
          if (x.stage) {
            Stage(x.stage)
            return
          }
          done += x.b - x.a
          Stage(
            (onlyWave ? 'Leyendo audio' : parts ? 'Transcribiendo solo el montaje' : 'Transcribiendo') +
              ' · ' +
              clock(done) +
              ' / ' +
              clock(total(ranges)),
          )
          Energy((old) => {
            const next = [...old]
            x.energy.forEach((v, i) => (next[x.energyAt + i] = v))
            return next
          })
          if (!onlyWave) Coverage((old) => (old === null ? null : union([...old, { a: x.a, b: x.b }])))
          if (!onlyWave && x.words?.length) {
            Raw((old) =>
              [...old.filter(([a, b]) => (a + b) / 2 < x.a || (a + b) / 2 >= x.b), ...x.words].sort(
                (a, b) => a[0] - b[0],
              ),
            )
            Edits((old) => retainEdits(old, x))
          }
        },
        onlyWave,
        ranges,
      )
    } catch (e) {
      if (!signal.aborted) error(e.message)
    } finally {
      if (asr.current === control) Stage('')
    }
  }
  useEffect(() => {
    if (!session.file) {
      tabIdentity.current = setTabIdentity()
      CanCapture(!!tabIdentity.current)
      if (src?.type === 'YouTube' && !session.words.length) {
        const ctl = (sourceJob.current = new AbortController())
        askReader('check', src.id, ctl.signal).then((found) => {
          if (!found || ctl.signal.aborted || sourceJob.current !== ctl || liveJob.current) return
          HasReader(true)
          readPanel()
        })
      }
    }
    if (
      session.file &&
      (!session.file.remote || (session.auto && !session.words.length && recipe?.parts))
    )
      analyze(session.file, dur, recipe?.parts, example || !session.auto)
    return () => {
      clearTimeout(timer.current)
      clearTimeout(scrub.current)
      proc.current?.abort()
      chooserJob.current?.abort()
      chooserJob.current = null
      sourceJob.current?.abort()
      liveJob.current?.controller.abort()
      asr.current?.abort()
      if (last.current) URL.revokeObjectURL(last.current)
    }
  }, [])
  function setCuts(parts, i = 0, t = parts[i]?.a) {
    if (
      !parts.length ||
      parts.some((s) => s.a < 0 || s.b > dur + 0.01 || s.b - s.a < 0.099 || !Number.isFinite(s.a + s.b))
    )
      return error(
        'Ajusta los tiempos. Cada tramo requiere al menos una décima de segundo dentro del original.',
      )
    if (total(parts) > 180 || parts.length > 60)
      return error(
        'El montaje admite hasta 3 minutos en 60 tramos. Acorta alguno antes de añadir otro.',
      )
    chosen.current = true
    pause()
    History((h) => [...h.slice(-39), { spans, index }])
    Spans(parts)
    go(t, false, i, true)
    Original(false)
    Mark(null)
    Action('')
    error('')
    return true
  }
  function seekOriginal(t) {
    const at = round(clamp(t, 0, dur))
    const found = currentRange(spans, index, at)
    Original(true)
    go(at, false, found < 0 ? index : found)
  }
  function seekClip(sec) {
    const [i, t] = locate(spans, sec)
    Original(false)
    go(t, false, i, true)
  }
  function change(values, i = index) {
    const edge = values.a != null ? 'a' : 'b'
    const out = trimAt(spans, i, edge, values[edge], dur)
    if (out.error) return error(out.error)
    if (setCuts(out.parts, i, edge === 'a' ? out.a : out.b)) {
      Action(out.moved ? 'Tramo reubicado' : edge === 'a' ? 'Inicio fijado' : 'Fin fijado')
      Original(false)
      clip.current = true
      ViewMode('clip')
    }
  }
  function add(a = pos, b = pos + Math.min(15, 180 - length)) {
    if (setCuts([...spans, { a: round(Math.max(0, a)), b: round(Math.min(dur, b)) }], spans.length))
      Action('Tramo añadido')
  }
  function reorder(i, j) {
    let x = [...spans]
    ;[x[j], x[i]] = [x[i], x[j]]
    setCuts(x, j)
  }
  function undo() {
    const prior = history.at(-1)
    if (!prior) return
    pause()
    Spans(prior.spans)
    Action('Corte deshecho')
    History(history.slice(0, -1))
    go(prior.spans[prior.index].a, false, prior.index, true)
  }
  function split() {
    const i = currentRange(spans, index, pos)
    const parts = i < 0 ? null : splitAt(spans, i, pos)
    if (!parts)
      return error(
        'Mueve el cursor dentro del tramo. Para empezar un tramo en este punto, pulsa Fijar inicio.',
      )
    if (setCuts(parts, i + 1)) {
      Action('Dividido en dos')
      Original(false)
      ViewMode('clip')
      clip.current = true
    }
  }
  function playClip() {
    if (!file && !external.current) {
      error('Reproduce el original para conectar los controles de la plataforma.')
      return
    }
    Original(false)
    go(spans[0].a, true, 0, true)
  }
  function playOne() {
    if (!file && !external.current) return error('Primero inicia el reproductor de la plataforma.')
    Original(false)
    audition.current = { parts: [active], i: 0 }
    go(active.a, true, index, false, true)
  }
  function toggle() {
    if (playing) {
      pause()
      return
    }
    if (viewMode === 'endPreview' || viewMode === 'selection') return playOne()
    if (viewMode === 'end' || (viewMode === 'clip' && pos >= active.b - 0.001)) return playClip()
    if (viewMode === 'clip' || clip.current) {
      const [i, t] = boundedCursor(spans, index, pos)
      go(t, true, i, true)
    } else go(pos >= dur - 0.02 ? 0 : pos, true, index, false)
  }
  function stopLive() {
    const job = liveJob.current
    if (!job) return
    if (job.finish && job.listen) {
      pause()
      job.finish()
      job.finish = null
    } else job.controller.abort()
  }
  async function beginShare(listen = true, at = pos) {
    if (liveJob.current || !src || !tabIdentity.current) return
    if (listen && !external.current)
      return error('Inicia primero el reproductor para poder sincronizar las frases.')
    const controller = new AbortController()
    const job = (liveJob.current = { controller, listen })
    const current = () => liveJob.current === job
    sourceJob.current?.abort()
    Reading(false)
    Refreshing(false)
    if (listen) pause()
    focusPlayer()
    Live(true)
    LiveMessage('Selecciona esta pestaña de ClipSese' + (listen ? ' y activa su audio.' : '.'))
    const handle = await connectTab({
      identity: tabIdentity.current,
      host: monitor.current,
      signal: controller.signal,
      listen,
      lang,
      player: () => external.current?.sample(),
      status: (m) => {
        if (current()) LiveMessage(m)
      },
      show: (v) => {
        if (current()) Shared(v)
      },
      add: (x) => {
        if (!current() || controller.signal.aborted) return
        Coverage((old) => (old === null ? null : union([...old, { a: x.a, b: x.b }])))
        if (x.words.length) {
          Raw((old) => mergeWords(old, x))
          CaptionsState('voice')
        }
      },
      done: () => {
        if (!current()) return
        liveJob.current = null
        Live(false)
        Shared(null)
        LiveMessage('')
      },
      error: (m) => error(m),
    })
    if (!handle || !current()) return
    job.finish = handle.finish
    if (listen) {
      LiveMessage('Escuchando el video · activa el sonido del reproductor')
      go(at, true, index, false)
    } else LiveMessage('Vista de la pestaña activa')
    focusPlayer()
  }
  async function readPanel() {
    if (!src || src.type !== 'YouTube' || liveJob.current || reading) return
    sourceJob.current?.abort()
    const ctl = (sourceJob.current = new AbortController())
    Reading(true)
    ReaderMsg('')
    const data = await askReader('transcript', src.id, ctl.signal)
    if (!ctl.signal.aborted) {
      const words = panelWords(data?.rows, dur)
      if (words.length) {
        const inferred = words.at(-1)[1]
        if (!dur && inferred > 0) {
          Meta((m) => (m.duration ? m : { ...m, duration: inferred }))
          Spans((s) => (s[0]?.b ? s : [{ a: 0, b: Math.min(target, inferred) }]))
        }
        Raw(words)
        CaptionsState('reader')
        Coverage(dur && inferred < dur * 0.8 ? [{ a: words[0][0], b: inferred }] : null)
        TrackLanguage('')
      } else
        ReaderMsg(
          data?.message || 'No se obtuvo el texto del panel de YouTube. El audio sigue disponible.',
        )
    }
    if (sourceJob.current === ctl) Reading(false)
  }
  async function retryText() {
    if (refreshing || !src || liveJob.current) return
    sourceJob.current?.abort()
    const ctl = (sourceJob.current = new AbortController())
    Refreshing(true)
    try {
      const response = await fetch('/engine/source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: src.type, id: src.id, lang }),
        signal: ctl.signal,
        cache: 'no-store',
      })
      if (!response.ok) throw Error()
      const data = await response.json()
      if (ctl.signal.aborted) return
      CaptionsState(data.status || 'unavailable')
      if (data.words?.length) {
        Raw(data.words)
        Coverage(null)
        TrackLanguage(data.language || '')
        if (!dur && data.duration) {
          Meta({ ...meta, duration: data.duration })
          Spans([{ a: 0, b: Math.min(target, data.duration) }])
        }
      } else error('YouTube no entregó el texto. Puedes transcribir el audio aquí.')
    } catch {
      if (!ctl.signal.aborted) error('No se pudo leer la pista de YouTube.')
    } finally {
      if (sourceJob.current === ctl) Refreshing(false)
    }
  }
  function adjust(key, val) {
    Zones((old) => old.map((z, k) => (k === zone ? { ...z, [key]: val } : z)))
  }
  function chooseLayout(l) {
    Zone(0)
    Layout(l)
    Zones(presets[l])
    Original(false)
  }
  async function addImage(e) {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    if (imgs.length >= 9) return error('Admite hasta nueve imágenes y un título.')
    try {
      const pic = await createImageBitmap(f)
      const scale = Math.min(1, 1600 / Math.max(pic.width, pic.height))
      let c = document.createElement('canvas')
      c.width = pic.width * scale
      c.height = pic.height * scale
      c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height)
      pic.close()
      const at = round(Math.max(0, Math.min(clipTime, length - 0.2)))
      Sel(imgs.length)
      Imgs([...imgs, { a: at, b: round(Math.min(length, at + 3)), img: c, x: 0.5, y: 0.5, w: 0.4 }])
      Original(false)
    } catch {
      error('No se pudo leer la imagen. Usa JPG, PNG o WebP.')
    }
  }
  function changeImg(k, v) {
    Imgs((xs) => xs.map((x, i) => (selected === i ? { ...x, [k]: v } : x)))
  }
  const sel = imgs[selected]
  function addFile(e) {
    const f = e.target.files[0]
    e.target.value = ''
    if (f) attachVideo(f, modal === 'attach')
  }
  const missingText = cap !== 'none' && !cues.length && dur > 0
  async function attachVideo(f, exportNow) {
    if (chooserJob.current || proc.current) return
    const job = (chooserJob.current = new AbortController())
    Checking(true)
    ExportError('')
    try {
      if (typeof f === 'string') {
        const direct = mp4Link(f, location.origin)
        if (!direct) throw Error('Pega el enlace HTTPS directo al archivo .mp4, .mov o .m4v.')
        f = await remoteFile(direct, job.signal)
      }
      if (!f?.size || (!f.type.startsWith('video/') && !/\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name)))
        throw Error('Elige el archivo de video completo. El enlace por sí solo no contiene el MP4.')
      const m = await fileMeta(f, job.signal)
      if (job !== chooserJob.current) return
      if (dur) exportPlan(spans, m.duration)
      if (
        dur &&
        Math.abs(m.duration - dur) > 3 &&
        !window.confirm(
          'Este archivo dura ' +
            clock(m.duration) +
            ' y el enlace marca ' +
            clock(dur) +
            '. Los tiempos podrían cambiar. ¿Quieres usarlo de todos modos?',
        )
      )
        return
      pause()
      liveJob.current?.controller.abort()
      sourceJob.current?.abort()
      Reading(false)
      Refreshing(false)
      if (!dur) Spans([{ a: 0, b: Math.min(m.duration, target) }])
      stopASR()
      MediaUrl('')
      File(f)
      Meta(m)
      if (!f.remote || !src) Label(f.name)
      Modal('')
      // The first export must use the File from this event. React has not yet
      // committed the change from the embedded player to the local video.
      if (exportNow && dur) await exportClip(f, 'mp4', missingText && makeText ? m.duration : 0)
      else if (!f.remote) analyze(f, m.duration, null, !!words.length && !coverage)
    } catch (ex) {
      if (job === chooserJob.current) {
        if (exportNow) ExportError(ex.message)
        else error(ex.message)
      }
    } finally {
      if (job === chooserJob.current) {
        chooserJob.current = null
        Checking(false)
      }
    }
  }
  async function subtitles(e) {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    if (f.size > 10000000) return error('El archivo de texto excede 10 MB.')
    const list = parseSubs(await f.text())
    if (!list.length) return error('No encontré tiempos válidos. Usa un archivo SRT o VTT.')
    if (!dur) {
      Meta({ ...meta, duration: list.at(-1)[1] })
      Spans([{ a: 0, b: Math.min(target, list.at(-1)[1]) }])
    }
    stopASR()
    liveJob.current?.controller.abort()
    sourceJob.current?.abort()
    Reading(false)
    Refreshing(false)
    CaptionsState('imported')
    Raw(list)
    Edits([])
    Request({})
    Coverage(null)
    error('')
  }
  function saveWord(l, q) {
    Edits((old) => [...retainEdits(old, l), { a: l.a, b: l.b, text: q.trim() }])
    Selection(null)
  }
  const canPreview = !!(canCapture && supportsPlayerCapture())
  const onAppleMobile =
    typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
  const desktopYT =
    !file &&
    src?.type === 'YouTube' &&
    !onAppleMobile &&
    typeof navigator !== 'undefined' &&
    !/Android|Mobi/i.test(navigator.userAgent)
  const canExport = !!file || playerAccess
  const downloadLabel = canExport ? 'Descargar MP4' : desktopYT ? 'Activar descarga' : 'Opciones de MP4'
  useEffect(() => {
    if (!desktopYT) {
      PlayerAccess(false)
      Probing(false)
      return
    }
    const controller = new AbortController()
    const signal = controller.signal
    let timer,
      tries = 0
    Probing(true)
    async function probe() {
      const ok = await checkPlayer(monitor.current?.querySelector('iframe'), src.id, signal)
      if (signal.aborted) return
      PlayerAccess(ok)
      if (ok || ++tries >= 10) {
        Probing(false)
        if (ok) Modal((name) => (name === 'activate' ? '' : name))
        return
      }
      timer = setTimeout(probe, 420)
    }
    probe()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [desktopYT, src?.id, retryBridge, connected])
  function openDownload() {
    if (making || checking) return
    ExportError('')
    pause()
    if (!file) {
      liveJob.current?.controller.abort()
      DragVideo(false)
      if (playerAccess && dur && length) {
        focusPlayer()
        exportClip(null)
      } else Modal(desktopYT ? 'activate' : 'attach')
    } else if (dur && length) exportClip(file)
  }
  async function exportClip(sourceFile, ext = 'mp4', textDuration = 0) {
    if ((!sourceFile && !playerAccess) || proc.current) return
    pause()
    Modal('')
    error('')
    ExportError('')
    P(0)
    const control = (proc.current = new AbortController())
    const sig = control.signal
    let renderEdit = edit,
      captionWarning = ''
    try {
      if (textDuration) {
        // Use the selected ranges only. A missing model or a skipped transcription
        // must never prevent the user from downloading the video.
        const task = (captionTask.current = new AbortController())
        const abort = () => task.abort()
        sig.addEventListener('abort', abort, { once: true })
        Captioning(true)
        Making('Preparando subtítulos del montaje')
        const ranges = union(spans)
        let transcript = raw,
          done = 0
        try {
          await analyzeFile(
            sourceFile,
            textDuration,
            lang,
            task.signal,
            (x) => {
              if (task.signal.aborted) return
              if (x.stage) {
                Making(x.stage)
                return
              }
              transcript = mergeWords(transcript, x)
              done += x.b - x.a
              Making('Transcribiendo el montaje · ' + clock(done) + ' de ' + clock(total(ranges)))
            },
            false,
            ranges,
          )
          if (!task.signal.aborted) {
            const fresh = applyEdits(correct(transcript, dictionary), edits, (rows) =>
              correct(rows, dictionary),
            )
            renderEdit = { ...edit, cues: makeCues(spans, captionWords(fresh)) }
            Raw(transcript)
            Coverage((old) => (old === null ? null : union([...old, ...ranges])))
            if (!renderEdit.cues.length)
              captionWarning = 'No se detectó voz en los tramos. El clip está listo sin subtítulos.'
          }
        } catch {
          if (!task.signal.aborted)
            captionWarning =
              'El clip está listo sin subtítulos. Para volver a intentarlo, usa Cortar por texto y transcribe solo el montaje.'
        } finally {
          sig.removeEventListener('abort', abort)
          captionTask.current = null
          Captioning(false)
        }
        if (sig.aborted) return
      }
      Making(
        spans.length === 1
          ? 'Cortando el video en este dispositivo'
          : 'Uniendo los ' + spans.length + ' tramos en orden',
      )
      const { blob, hasAudio } = sourceFile
        ? await encode(sourceFile, renderEdit, sig, P, ext)
        : await renderPlayer(
            monitor.current?.querySelector('iframe'),
            src.id,
            dur,
            renderEdit,
            sig,
            P,
            Making,
          )
      if (sig.aborted) return
      const url = URL.createObjectURL(blob)
      if (last.current) URL.revokeObjectURL(last.current)
      last.current = url
      const filename = clipName(title, ext)
      const downloadable = new window.File([blob], filename, { type: blob.type })
      let canShare = false
      try {
        canShare = !!navigator.share && !!navigator.canShare?.({ files: [downloadable] })
      } catch {}
      ShareHint('')
      Result({
        url,
        blob,
        ext,
        filename,
        length,
        aspect,
        quality,
        hasAudio,
        parts: spans.length,
        captionWarning,
        downloadable,
        canShare,
      })
      Modal('result')
      // A real download link stays available if the browser requires a fresh tap.
      if (!onAppleMobile) {
        const a = document.createElement('a')
        a.href = url
        a.download = filename
        a.hidden = true
        document.body.append(a)
        try {
          a.click()
        } catch {
        } finally {
          a.remove()
        }
      }
    } catch (e) {
      if (!sig.aborted) {
        ExportError(e.message || 'No pudimos crear el archivo.')
        Modal(e.webm ? 'compat' : 'exportError')
      }
    } finally {
      if (!sourceFile) {
        external.current?.pause()
        run.current = false
        Playing(false)
      }
      if (proc.current === control) proc.current = null
      Making('')
    }
  }
  async function share() {
    try {
      ShareHint('')
      await navigator.share({ files: [result.downloadable] })
    } catch (e) {
      if (e.name !== 'AbortError')
        ShareHint('No se abrió el menú. Usa Descargar MP4 y comparte el archivo desde Descargas.')
    }
  }
  const someGaps = useMemo(() => {
    const ranges = union(spans)
    return gaps
      .flatMap((g) => ranges.map((s) => ({ ...g, a: Math.max(s.a, g.a), b: Math.min(s.b, g.b) })))
      .filter((g) => g.b - g.a > 0.65)
  }, [gaps, spans])
  const low = someGaps.filter((g) => g.silent)
  const playSize = original ? size('16:9', 360) : size(aspect, 360)
  if (original) {
    playSize[0] = Math.round((480 * meta.width) / meta.height)
    playSize[1] = 480
  }
  const tabNames = [
    ['ideas', 'Momentos', Sparkles],
    ['text', 'Cortar por texto', Scissors],
    ['visual', 'Diseño', SlidersHorizontal],
  ]
  const picker = (
    <label className="link">
      <FileUp />
      Importar SRT o VTT
      <input type="file" accept=".vtt,.srt,.txt" hidden onChange={subtitles} />
    </label>
  )
  const bind = (
    <button className="plain link" onClick={() => attachInput.current.click()}>
      <FileVideo />
      Vincular original
    </button>
  )
  const close = () => {
    if (modal === 'attach') {
      chooserJob.current?.abort()
      chooserJob.current = null
      Checking(false)
      MediaUrl('')
      DragVideo(false)
    }
    Modal('')
  }
  const maxPos = Math.max(0, length - 0.1)
  const voiceStage = stage.startsWith('Leyendo audio') ? '' : stage
  const emptySpeech = (
    <NoTranscript
      {...{
        readPanel,
        reading,
        hasReader,
        readerMsg,
        src,
        live,
        liveMessage,
        refreshing,
        retryText,
        beginShare,
        canCapture,
        captionsState,
        connected,
        pos,
        stopLive,
      }}
      listening={!!liveJob.current?.listen}
      stage={voiceStage}
      file={file}
      bind={bind}
      length={length}
      transcribe={() => analyze(file, dur, null)}
      transcribeParts={() => analyze(file, dur, spans)}
    />
  )
  const extras = (
    <details className="moreText">
      <summary>Más opciones de subtítulos</summary>
      <p className="hint">
        Usa un SRT o VTT solo si quieres sustituir el texto actual. Los tiempos por palabra se estiman a
        partir de cada línea importada.
      </p>
      <div className="between row">
        {picker}
        <button
          className="plain"
          disabled={!cues.length}
          onClick={() => saveText('ClipSese.srt', srt(cues))}
        >
          <Download />
          SRT del clip
        </button>
      </div>
      {file && words.length > 0 && !stage && (
        <>
          <button className="full" onClick={() => analyze(file, dur, spans)}>
            <AudioLines />
            Transcribir solo el montaje · {clock(length, true)}
          </button>
          <button className="plain link" onClick={() => analyze(file, dur, null)}>
            <RefreshCw />
            Transcribir todo con Whisper
          </button>
        </>
      )}
    </details>
  )

  return (
    <main
      className={'editor' + (live && !file ? ' hasLive' : '')}
      onDragOver={(e) => {
        if (modal !== 'attach') return
        e.preventDefault()
        DragVideo(true)
      }}
      onDragLeave={(e) => {
        if (modal === 'attach' && !e.currentTarget.contains(e.relatedTarget)) DragVideo(false)
      }}
      onDrop={(e) => {
        if (modal !== 'attach') return
        e.preventDefault()
        DragVideo(false)
        if (e.dataTransfer.files.length !== 1)
          return ExportError('Arrastra aquí un solo archivo de video.')
        attachVideo(e.dataTransfer.files[0], true)
      }}
    >
      <input ref={attachInput} type="file" accept="video/*" hidden onChange={addFile} />
      <div className="edhead">
        <div className="titlewrap">
          <small>
            {profiles[mode].name} &nbsp; / &nbsp; {dur ? clock(dur) : 'Duración pendiente'}
          </small>
          <h2 title={label}>{label}</h2>
        </div>
        <div className="actions">
          <select
            aria-label="Resolución"
            className="compact"
            value={quality}
            onChange={(e) => Q(+e.target.value)}
          >
            <option value="720">720p</option>
            <option value="1080">1080p</option>
          </select>
          <button
            className="primary"
            onClick={openDownload}
            disabled={!!making || checking || (canExport && (!dur || !length))}
          >
            <Download />
            {downloadLabel}
          </button>
        </div>
      </div>
      {result && !making && (
        <div className="lastDownload">
          <span>
            Último archivo · {clock(result.length, true)} · {result.aspect}
          </span>
          <button className="plain link" onClick={() => Modal('result')}>
            Ver archivo
          </button>
          <a className="button" href={result.url} download={result.filename}>
            <Download />
            Descargar {result.ext.toUpperCase()}
          </a>
        </div>
      )}
      {err && (
        <div className="toast" role="alert">
          <Info />
          {err}
          <button className="icon" onClick={() => Err('')}>
            <X />
          </button>
        </div>
      )}
      {stage && (
        <div className="notice">
          <LoaderCircle className="spin" />
          <span>{stage}</span>
          <button className="plain" onClick={stopASR}>
            Detener
          </button>
        </div>
      )}
      {!canExport && (
        <div className="notice materialMissing">
          <Info />
          <div>
            <b>
              {desktopYT
                ? 'Descargar tus cortes de YouTube'
                : 'Este reproductor no ofrece un MP4 en este dispositivo'}
            </b>
            <p>
              {desktopYT
                ? 'Activa la extensión de ClipSese una vez en Chrome. Después pulsa Descargar MP4 para unir los tramos con el diseño. No hace falta transcribir.'
                : 'El montaje se conserva. Puedes exportarlo con el original o abrir tus cortes en Chrome de escritorio.'}
            </p>
          </div>
          {desktopYT && (
            <button className="plain link" onClick={() => Modal('activate')}>
              Ver instalación
            </button>
          )}
          {src && (
            <button className="plain link" onClick={() => Modal('link')}>
              Enlace de mis cortes
            </button>
          )}
        </div>
      )}
      {playerAccess && !file && !making && (
        <div className="notice mediaReady">
          <Check />
          <span>
            Exportación desde YouTube · Solo tus{' '}
            {spans.length === 1 ? 'marcas de inicio y fin' : spans.length + ' tramos'} ·{' '}
            {clock(length, true)}
            {cap !== 'none' && !cues.length ? ' · Sin subtítulos disponibles' : ''}
          </span>
          <button className="plain link" onClick={() => Modal('attach')}>
            Usar original
          </button>
        </div>
      )}
      {file && !making && !result && (
        <div className="notice mediaReady">
          <Check />
          <span>
            Video conectado · {aspect === '9:16' ? 'Vertical para TikTok' : aspect} · {quality}p ·{' '}
            {clock(length, true)}
          </span>
        </div>
      )}
      {live && (
        <div className="notice tabNotice" role="status">
          <AudioLines />
          <span>{liveMessage}</span>
          <button onClick={stopLive}>Detener</button>
        </div>
      )}
      {!dur && (
        <div className="notice">
          Reproduce el original para leer su duración o indícala aquí.
          <Time
            label="Duración del original"
            value={0}
            change={(n) => {
              if (n > 0) {
                Meta({ ...meta, duration: n })
                Spans([{ a: 0, b: Math.min(n, target) }])
              }
            }}
          />
        </div>
      )}
      <div className="mobileJump">
        <button onClick={() => showSide('ideas')}>
          <Sparkles />
          Momentos · {clips.length}
        </button>
        <button onClick={() => openText()}>
          <Scissors />
          Cortar por texto
        </button>
      </div>
      <div className="desk">
        <section className="panel mainpanel">
          <div className="between bar">
            {file ? (
              <Chips
                options={[
                  [true, 'Original'],
                  [false, 'Clip'],
                ]}
                value={original}
                change={Original}
              />
            ) : (
              <a className="plain link" href={cutOpen} target="_blank" rel="noreferrer">
                <ExternalLink />
                Ver en {src?.type}
              </a>
            )}
            <select
              aria-label="Formato"
              value={aspect}
              className="compact"
              onChange={(e) => {
                Aspect(e.target.value)
                Original(false)
              }}
            >
              <option value="9:16">9:16 · Vertical</option>
              <option value="16:9">16:9 · Horizontal</option>
              <option value="1:1">1:1 · Cuadrado</option>
            </select>
          </div>
          <div ref={monitor} className={'viewport' + (file ? '' : ' embedded')}>
            {file ? (
              <>
                <video
                  ref={video}
                  playsInline
                  preload={file.remote ? 'metadata' : 'auto'}
                  className="sourcevideo"
                  onLoadedMetadata={() => {
                    video.current.currentTime = pos
                  }}
                  onWaiting={() => Waiting(true)}
                  onCanPlay={() => {
                    Waiting(false)
                    paint()
                  }}
                  onSeeked={() => {
                    Waiting(false)
                    paint()
                  }}
                  onEnded={() => {
                    if ((clip.current || audition.current) && run.current) next()
                    else pause()
                  }}
                  onError={() => {
                    Waiting(false)
                    pause()
                    error('No se pudo reproducir el archivo.')
                  }}
                />
                <canvas
                  ref={screen}
                  width={playSize[0]}
                  height={playSize[1]}
                  aria-label="Previsualización"
                  onClick={toggle}
                />
                {waiting && <LoaderCircle className="spin" />}
              </>
            ) : (
              <PlatformPlayer
                key={(failed ? embedStart : src.id) + '-' + retryBridge}
                src={src}
                start={embedStart}
                handle={external}
                report={onPlatform}
                failed={() => {
                  Connected(false)
                  Failure(true)
                }}
              />
            )}
          </div>
          <div className="pad">
            <div className="between transport">
              <div className="actions">
                {(file || connected) && (
                  <button
                    className="play"
                    aria-label={playing ? 'Pausar' : 'Reproducir'}
                    onClick={toggle}
                  >
                    {playing ? <Pause /> : <Play />}
                  </button>
                )}
                <Time label="Cursor del original" value={pos} change={seekOriginal} />
                <small>/ {clock(dur)}</small>
              </div>
              {(file || (connected && dur > 0)) && (
                <button className="plain link" onClick={playClip}>
                  <CirclePlay />
                  Ver montaje
                </button>
              )}
            </div>
            {dur > 0 && (
              <>
                <Wave dur={dur} spans={spans} env={energy} pos={pos} gaps={gaps} seek={seekOriginal} />
                <input
                  aria-label="Buscar en el original"
                  className="seek"
                  type="range"
                  min="0"
                  max={dur}
                  step=".05"
                  value={pos}
                  onChange={(e) => seekOriginal(+e.target.value)}
                />
                <SelectionBar
                  {...{ active, index, pos, playing, pause }}
                  seek={seekOriginal}
                  play={playOne}
                  clipPlaying={viewMode === 'selection'}
                  canPlay={!!file || connected}
                  reset={() => seekOriginal(active.a)}
                  action={
                    viewMode === 'selection'
                      ? 'Reproduciendo tramo'
                      : viewMode === 'clip' && playing
                        ? 'Reproduciendo montaje'
                        : cutAction
                  }
                />
                <div className="tools">
                  <button onClick={() => change({ a: round(pos) })}>Fijar inicio</button>
                  <button onClick={split} title="Separa en dos sin borrar nada">
                    <Scissors />
                    Dividir
                  </button>
                  <button onClick={() => change({ b: round(pos) })}>Fijar fin</button>
                </div>
                <p className="trimHint">
                  {cutAction === 'Dividido en dos'
                    ? 'Los dos tramos se conservan. Elimina el que no quieras con la papelera.'
                    : 'Marca inicio y fin en el original. Dividir conserva las dos partes.'}
                </p>
                <div className="between subhead">
                  <h3>
                    Montaje{' '}
                    <small>
                      {spans.length} {spans.length === 1 ? 'tramo' : 'tramos'}
                    </small>
                  </h3>
                  <span className="mono">
                    {clock(length, true)} <small>/ 03:00</small>
                  </span>
                </div>
                <div className="track">
                  {spans.map((s, i) => (
                    <button
                      key={i}
                      style={{ flex: s.b - s.a }}
                      title={'Tramo ' + (i + 1)}
                      className={i === index ? 'current' : ''}
                      onClick={() => {
                        Original(false)
                        go(s.a, false, i, true)
                      }}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>
                <input
                  className="seek"
                  type="range"
                  aria-label="Recorrer el montaje"
                  min="0"
                  max={length}
                  step=".05"
                  value={clipTime}
                  onChange={(e) => seekClip(+e.target.value)}
                />
                <div className="cutlist">
                  {spans.map((s, i) => (
                    <div key={i} className={'cutrow ' + (i === index ? 'cur' : '')}>
                      <button
                        className="num"
                        onClick={() => {
                          Original(false)
                          go(s.a, false, i, true)
                        }}
                      >
                        {i + 1}
                      </button>
                      <Time label={'Inicio ' + (i + 1)} value={s.a} change={(a) => change({ a }, i)} />
                      <small>–</small>
                      <Time label={'Fin ' + (i + 1)} value={s.b} change={(b) => change({ b }, i)} />
                      <button
                        className="mini"
                        disabled={!i}
                        aria-label="Mover antes"
                        onClick={() => reorder(i, i - 1)}
                      >
                        <ChevronUp />
                      </button>
                      <button
                        className="mini"
                        aria-label="Mover después"
                        disabled={i === spans.length - 1}
                        onClick={() => reorder(i, i + 1)}
                      >
                        <ChevronDown />
                      </button>
                      <button
                        className="mini danger"
                        disabled={spans.length === 1}
                        aria-label="Quitar tramo"
                        onClick={() =>
                          setCuts(
                            spans.filter((_, j) => i !== j),
                            Math.max(0, i - 1),
                          )
                        }
                      >
                        <Trash2 />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="between tools end">
                  <button className="plain link" disabled={length >= 180} onClick={() => add()}>
                    <Plus />
                    Tramo desde aquí
                  </button>
                  <button className="plain" disabled={!history.length} onClick={undo}>
                    <Undo2 />
                    Deshacer
                  </button>
                </div>
                <div className="tools">
                  <button
                    onClick={() =>
                      mark == null
                        ? Mark(round(pos))
                        : pos > mark
                          ? apply([{ a: mark, b: round(pos) }], 'remove')
                          : error('El final debe ir después de la marca.')
                    }
                  >
                    {mark == null
                      ? 'Marcar inicio del hueco'
                      : 'Quitar de ' + clock(mark, true) + ' a aquí'}
                  </button>
                  {mark != null && <button onClick={() => Mark(null)}>Cancelar</button>}
                </div>
                <button
                  className="montageDownload full"
                  disabled={!!making || !length}
                  onClick={openDownload}
                >
                  <Download />
                  {downloadLabel} · {clock(length, true)}
                </button>
                {src && (
                  <button
                    className="plain link"
                    onClick={() => {
                      Copied(false)
                      Modal('link')
                    }}
                  >
                    <Link2 />
                    Enlace de mis cortes
                  </button>
                )}
              </>
            )}
          </div>
        </section>
        <section ref={side} className="panel sidebar">
          <div className="tabs">
            {tabNames.map(([id, t, Icon]) => (
              <button
                aria-pressed={tab === id}
                className={tab === id ? 'selected' : ''}
                key={id}
                onClick={() => {
                  if (id === 'text' && tab !== 'text') Request(null)
                  showSide(id)
                }}
              >
                <Icon />
                {t}
              </button>
            ))}
          </div>
          {tab !== 'visual' && (
            <Applied
              spans={spans}
              action={cutAction}
              canUndo={!!history.length}
              undo={undo}
              play={() => {
                playClip()
                focusPlayer()
              }}
            />
          )}
          <div ref={sideBody} className="pad">
            <MomentFinder
              {...{
                lines,
                clips,
                lookup,
                focus,
                mode,
                target,
                stage: live && liveJob.current?.listen ? 'Escuchando' : voiceStage,
                openText,
                apply,
                preview,
                making,
              }}
              duration={dur}
              hidden={tab !== 'ideas'}
              empty={
                <>
                  {emptySpeech}
                  <button className="plain link" onClick={() => openText()}>
                    Ir a Cortar por texto
                  </button>
                </>
              }
            />
            {tab === 'ideas' && (
              <>
                <div className="between subhead">
                  <h3>Pausas</h3>
                  <small>{someGaps.length} en el montaje</small>
                </div>
                {someGaps.length > 0 ? (
                  <>
                    <p className="hint">
                      Un espacio sin texto puede contener una reacción. Revisa el audio antes de
                      quitarlo.
                    </p>
                    {low.length > 0 && (
                      <button className="full" onClick={() => setCuts(subtract(spans, low, 0.16))}>
                        <Scissors />
                        Recortar {low.length} pausas de audio bajo
                      </button>
                    )}
                    <div className="gaps">
                      {someGaps.map((g, i) => (
                        <div className="between" key={i}>
                          <button className="plain mono" onClick={() => go(g.a)}>
                            {clock(g.a)} · {(g.b - g.a).toFixed(1)} s
                          </button>
                          <small>{g.silent ? 'Audio bajo' : 'Sin texto'}</small>
                          <button
                            className="mini"
                            title="Quitar pausa"
                            onClick={() => setCuts(subtract(spans, [g], 0.14))}
                          >
                            <Scissors />
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="hint">
                    Aquí aparecerán las pausas detectadas en los tramos seleccionados.
                  </p>
                )}
              </>
            )}
            {tab === 'text' && (
              <TextCutter
                {...{ lookup, dictionary, request, spans, pos, preview, apply, stage, extras }}
                go={seekText}
                duration={dur}
                empty={emptySpeech}
                editLine={(line) => {
                  Selection(line)
                  QueryT(line.text)
                }}
                partial={coverage?.length > 0 && !stage && total(coverage) < dur - 0.1}
                tools={
                  !file &&
                  words.length > 0 && (
                    <div className="speechStatus">
                      <span>
                        {captionsState === 'voice'
                          ? 'Voz de la pestaña'
                          : captionsState === 'imported'
                            ? 'Texto importado'
                            : captionsState === 'reader'
                              ? 'Panel de YouTube · tiempos aproximados'
                              : 'Texto de YouTube'}{' '}
                        · {words.length} palabras
                      </span>
                      {live ? (
                        <button onClick={stopLive}>Terminar</button>
                      ) : canCapture && captionsState === 'voice' ? (
                        <button onClick={() => beginShare(true)}>Continuar desde aquí</button>
                      ) : null}
                    </div>
                  )
                }
              />
            )}
            {tab === 'visual' && (
              <>
                <Viewfinder
                  {...{
                    file,
                    src,
                    video,
                    shared,
                    edit,
                    zone,
                    clipTime,
                    active,
                    pos,
                    playing,
                    pause,
                    length,
                    live,
                  }}
                  setZone={Zone}
                  move={(x, y) => Zones((old) => old.map((z, k) => (k === zone ? { ...z, x, y } : z)))}
                  seek={seekClip}
                  play={playClip}
                  download={openDownload}
                  downloadLabel={downloadLabel}
                  frameHost={playerAccess && !making ? monitor : null}
                  shareOK={canPreview}
                  beginShare={() => beginShare(false)}
                />
                <h3>Encuadre</h3>
                <Chips
                  options={[
                    ['single', 'Una cámara'],
                    ['pack', 'Cara + cartas'],
                    ['pod', 'Podcast'],
                    ['fit', 'Completo'],
                  ]}
                  value={layout}
                  change={chooseLayout}
                />
                {layout !== 'fit' && (
                  <>
                    {layout !== 'single' && (
                      <button className="plain link flip" onClick={() => Zones((z) => [z[1], z[0]])}>
                        Intercambiar zonas
                      </button>
                    )}
                    <small className="zoneName">
                      {layout === 'single'
                        ? 'Cámara'
                        : layout === 'pack'
                          ? zone
                            ? 'Cartas'
                            : 'Cara'
                          : 'Cámara ' + (zone + 1)}
                    </small>
                    {['x', 'y', 'z'].map((k, i) => (
                      <Slide
                        key={k}
                        label={['Horizontal', 'Vertical', 'Zoom'][i]}
                        min={i === 2 ? 1 : 0}
                        max={i === 2 ? 5 : 1}
                        value={zones[zone][k]}
                        change={(v) => adjust(k, v)}
                      />
                    ))}
                  </>
                )}
                <h3 className="subhead">Título</h3>
                <input
                  placeholder="Escribe el gancho de tu clip"
                  maxLength={90}
                  value={title}
                  onChange={(e) => {
                    if (!title && e.target.value && clipTime >= titleA + titleDur) seekClip(titleA)
                    Title(e.target.value)
                    Original(false)
                  }}
                />
                {title && (
                  <>
                    <Chips
                      options={[
                        ['broadcast', 'Broadcast'],
                        ['stamp', 'Sello'],
                        ['line', 'Subrayado'],
                        ['glass', 'Cristal'],
                      ]}
                      value={style}
                      change={Style}
                    />
                    <Slide label="Altura" min={0.08} max={0.92} value={titleY} change={TY} />
                    <Slide label="Inicio (s)" max={maxPos} step={0.1} value={titleA} change={TA} />
                    <Slide
                      label="Duración (s)"
                      min={0.1}
                      max={Math.max(0.1, length - titleA)}
                      step={0.1}
                      value={Math.min(length - titleA, titleDur)}
                      change={TD}
                    />
                  </>
                )}
                <h3 className="subhead">Subtítulos</h3>
                <Chips
                  options={[
                    ['pop', 'Lima'],
                    ['white', 'Blanco'],
                    ['none', 'Sin texto'],
                  ]}
                  value={cap}
                  change={Cap}
                />
                {!cues.length && (
                  <p className="hint">
                    <button className="plain link" onClick={() => openText()}>
                      Transcribir para añadir subtítulos
                    </button>
                  </p>
                )}
                {cap !== 'none' && (
                  <Slide label="Altura" value={capY} min={0.15} max={0.9} change={CY} />
                )}
                <div className="between subhead">
                  <h3>Imágenes</h3>
                  <label className="link">
                    <ImagePlus />
                    Añadir imagen
                    <input type="file" accept="image/*" hidden onChange={addImage} />
                  </label>
                </div>
                <p className="hint">
                  El título y las imágenes usan el reloj del montaje. Estás en {clock(clipTime, true)}.
                </p>
                {sel && (
                  <>
                    <Chips
                      options={imgs.map((_, i) => [i, 'Imagen ' + (i + 1)])}
                      value={selected}
                      change={Sel}
                    />
                    {['x', 'y', 'w'].map((k, i) => (
                      <Slide
                        key={k}
                        label={['Horizontal', 'Altura', 'Tamaño'][i]}
                        min={k === 'w' ? 0.08 : 0}
                        value={sel[k]}
                        change={(v) => changeImg(k, v)}
                      />
                    ))}
                    <Slide
                      label="Inicio (s)"
                      step={0.1}
                      max={Math.max(0, sel.b - 0.1)}
                      value={sel.a}
                      change={(v) => changeImg('a', v)}
                    />
                    <Slide
                      label="Fin (s)"
                      step={0.1}
                      min={sel.a + 0.1}
                      max={length}
                      value={sel.b}
                      change={(v) => changeImg('b', v)}
                    />
                    <button
                      onClick={() => {
                        Imgs(imgs.filter((_, i) => i !== selected))
                        Sel(0)
                      }}
                    >
                      <Trash2 />
                      Quitar imagen
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </section>
      </div>
      {selection && (
        <Overlay title="Corregir subtítulos" close={() => Selection(null)}>
          <textarea rows="3" value={queryT} maxLength={150} onChange={(e) => QueryT(e.target.value)} />
          <p>Para reconocer la misma variante en otros videos, agrégala al diccionario.</p>
          <div className="between">
            <button
              onClick={() => {
                Selection(null)
                dictOpen()
              }}
            >
              Diccionario
            </button>
            <button className="primary" onClick={() => saveWord(selection, queryT)}>
              Aplicar
            </button>
          </div>
        </Overlay>
      )}
      {making && (
        <Overlay title="Preparando clip" close={() => proc.current?.abort()}>
          <p role="status">
            {making} · {clock(length, true)} · {aspect} · {quality}p
          </p>
          {playerAccess && !file && (
            <p>
              El reproductor avanza solo por los tramos elegidos. Mantén esta pestaña activa. El MP4 se
              descargará al terminar.
            </p>
          )}
          <progress value={captioning ? undefined : progress} max="100" />
          <div className="between">
            {captioning ? (
              <button className="link plain" onClick={() => captionTask.current?.abort()}>
                Omitir subtítulos y crear MP4
              </button>
            ) : (
              <b>{progress} %</b>
            )}
            <button onClick={() => proc.current?.abort()}>Cancelar</button>
          </div>
        </Overlay>
      )}
      {modal === 'link' && (
        <Overlay title="Abrir en otro dispositivo" close={close}>
          <p>
            El enlace incluye el identificador del video, los tiempos, el perfil, el encuadre y el
            diseño del título y los subtítulos. Puedes pegarlo en la pantalla inicial. Solo funciona con
            acceso al estudio. Las imágenes y los subtítulos editados se quedan en esta pestaña.
          </p>
          <textarea
            aria-label="Enlace del montaje"
            readOnly
            rows="4"
            onFocus={(e) => e.target.select()}
            value={recipeLink}
          />
          <button
            className="primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(recipeLink)
                Copied('Enlace copiado')
              } catch {
                Copied('Selecciona y copia el enlace de arriba')
              }
            }}
          >
            <Copy />
            {copied || 'Copiar enlace'}
          </button>
        </Overlay>
      )}
      {modal === 'activate' && (
        <Overlay title="Descarga de YouTube en Chrome" close={close}>
          <div className="downloadSpec">
            <strong>
              {clock(length, true)} · {aspect} · {quality}p
            </strong>
            <span>{spans.length === 1 ? '1 tramo' : spans.length + ' tramos'}</span>
          </div>
          <p>
            Para tus videos propios, instala el complemento una vez en Chrome de escritorio. Lee la
            imagen y el audio del reproductor mientras pasan únicamente tus tramos. No accede al
            micrófono, a la pantalla ni a tus archivos.
          </p>
          <a href="/ClipSese-Exportar.zip" download="ClipSese-Exportar.zip" className="button primary">
            <Download />
            Descargar extensión (.zip)
          </a>
          <ol className="exportSteps">
            <li>Descomprime el ZIP en una carpeta que puedas conservar.</li>
            <li>
              Abre <b>chrome://extensions</b> en otra pestaña y activa <b>Modo de desarrollador</b>.
            </li>
            <li>
              Elige <b>Cargar descomprimida</b> y selecciona la carpeta con manifest.json.
            </li>
            <li>
              Regresa aquí y pulsa <b>Verificar instalación</b>. Se recarga solo el reproductor.
            </li>
          </ol>
          <button
            disabled={probing}
            onClick={() => {
              pause()
              Connected(false)
              Failure(false)
              ES(Math.floor(pos))
              Probing(true)
              RetryBridge((n) => n + 1)
            }}
          >
            {probing ? <LoaderCircle className="spin" /> : <RefreshCw />}
            {probing ? 'Buscando extensión…' : 'Verificar instalación'}
          </button>
          {!probing && retryBridge > 0 && (
            <p role="alert">
              No se detectó el complemento. Revisa los permisos para los reproductores de YouTube y que
              estés en Chrome de escritorio.
            </p>
          )}
          <p>
            Función experimental. Si YouTube restringe la imagen o el sonido, la descarga se detiene. El
            archivo final es un MP4.
          </p>
          <div className="between">
            <button className="plain link" onClick={() => Modal('link')}>
              Enlace de mis cortes
            </button>
            <button className="plain" onClick={() => Modal('attach')}>
              Ya tengo el original
            </button>
          </div>
        </Overlay>
      )}
      {modal === 'attach' && (
        <Overlay title="Exportar con el original" close={close}>
          <div className="downloadSpec">
            <strong>
              {spans.length} {spans.length === 1 ? 'tramo' : 'tramos'} · {clock(length, true)}
            </strong>
            <span>
              {aspect} · {quality}p
            </span>
          </div>
          <p>
            {!file && src
              ? 'Tu montaje conserva los tiempos y el diseño. ' +
                src.type +
                ' solo abrió el reproductor. '
              : ''}
            Al conectar la imagen y el audio, ClipSese crea un solo MP4 en este dispositivo.
          </p>
          {src && (
            <div className="getSource">
              <a
                className="link"
                href={
                  src.type === 'YouTube'
                    ? 'https://studio.youtube.com/'
                    : 'https://dashboard.twitch.tv/'
                }
                target="_blank"
                rel="noreferrer"
              >
                <Platform twitch={src.type === 'Twitch'} />{' '}
                {src.type === 'YouTube' ? 'Abrir YouTube Studio' : 'Abrir Twitch'} <ExternalLink />
              </a>
              <p>
                {src.type === 'YouTube' ? (
                  <>
                    En <b>Contenido</b>, busca tu video de {clock(dur)} y pulsa{' '}
                    <b>⋮ → {onAppleMobile ? 'Guardar en el dispositivo' : 'Descargar'}</b>. Vuelve a
                    esta pestaña.
                  </>
                ) : (
                  <>
                    Busca el directo en <b>Contenido → Productor de video</b> y descarga el video si
                    está disponible.
                  </>
                )}
              </p>
            </div>
          )}
          {exportError && (
            <p className="downloadError" role="alert">
              {exportError}
            </p>
          )}
          {missingText && (
            <label className="check">
              <input
                type="checkbox"
                checked={makeText}
                disabled={checking}
                onChange={(e) => MakeText(e.target.checked)}
              />
              Generar subtítulos solo para el montaje ({clock(length, true)})
            </label>
          )}
          <div className={'exportDrop' + (dragVideo ? ' dragging' : '')}>
            <button
              className="primary full"
              disabled={checking}
              onClick={() => attachInput.current.click()}
            >
              {checking ? <LoaderCircle className="spin" /> : <FileVideo />}
              {checking
                ? 'Comprobando video…'
                : onAppleMobile
                  ? 'Elegir de Fotos y crear MP4'
                  : 'Elegir el original y exportar'}
            </button>
            <p>
              {onAppleMobile
                ? 'Selecciona Fototeca y toca el video que guardaste.'
                : 'Puedes arrastrar aquí el video completo.'}{' '}
              El original se queda en tu dispositivo.
            </p>
          </div>
          <details className="directLink">
            <summary>Tengo un enlace directo al MP4</summary>
            <p>
              Usa una dirección de tu propio video que permita leerlo por partes. Un enlace al
              reproductor no contiene el archivo.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                attachVideo(mediaUrl.trim(), true)
              }}
            >
              <input
                aria-label="Enlace directo al MP4"
                inputMode="url"
                autoComplete="off"
                type="url"
                placeholder="https://…/video.mp4"
                value={mediaUrl}
                onChange={(e) => MediaUrl(e.target.value)}
              />
              <button disabled={!mediaUrl.trim() || checking}>Conectar y crear MP4</button>
            </form>
          </details>
          {src && (
            <button
              className="plain link"
              disabled={checking}
              onClick={() => {
                Copied(false)
                MediaUrl('')
                Modal('link')
              }}
            >
              <Link2 />
              Enlace de mis cortes
            </button>
          )}
        </Overlay>
      )}
      {(modal === 'compat' || modal === 'exportError') && (
        <Overlay title="Se conservan tus cortes" close={close}>
          <p className="downloadError" role="alert">
            {exportError}
          </p>
          {modal === 'compat' && file ? (
            <button className="primary" onClick={() => exportClip(file, 'webm')}>
              <Download />
              Descargar en WebM
            </button>
          ) : (
            <button className="primary" onClick={openDownload}>
              <RefreshCw />
              Reintentar MP4
            </button>
          )}
          <button
            className="plain link full"
            onClick={() => {
              ExportError('')
              Modal('attach')
            }}
          >
            <FileVideo />
            Usar el original
          </button>
        </Overlay>
      )}
      {modal === 'result' && result && (
        <Overlay title="Clip listo" close={close}>
          <p>
            {result.parts} {result.parts === 1 ? 'tramo' : 'tramos'} · {clock(result.length, true)} ·{' '}
            {result.aspect} · {result.quality}p · {result.ext.toUpperCase()} ·{' '}
            {(result.blob.size / 1048576).toFixed(1)} MB
          </p>
          <div className="saveClip">
            {result.canShare && (
              <button className={onAppleMobile ? 'primary' : ''} onClick={share}>
                <Share2 />
                {onAppleMobile && result.ext === 'mp4'
                  ? 'Compartir o guardar en Fotos'
                  : 'Compartir video'}
              </button>
            )}
            <a
              className={(onAppleMobile && result.canShare ? '' : 'primary ') + 'button'}
              href={result.url}
              download={result.filename}
            >
              <Download />
              Descargar {result.ext.toUpperCase()}
            </a>
          </div>
          {shareHint && <p role="alert">{shareHint}</p>}
          {result.captionWarning && <p role="status">{result.captionWarning}</p>}
          {!result.hasAudio && (
            <p className="downloadError">
              El original no contiene una pista de audio. Este clip no tiene sonido.
            </p>
          )}
          <video className="result" playsInline controls src={result.url} />
          <p>
            {onAppleMobile
              ? result.canShare && result.ext === 'mp4'
                ? 'Para TikTok, abre Compartir y toca Guardar video. Luego selecciona el clip en Fotos.'
                : 'Usa Descargar y abre el archivo desde Descargas.'
              : 'Si no empezó la descarga, pulsa el botón de arriba.'}{' '}
            Puedes volver a descargar este archivo hasta que exportes otro o cierres el editor.
          </p>
        </Overlay>
      )}
    </main>
  )
}
