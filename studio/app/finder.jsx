'use client'
import React, { useState, useMemo, useRef, useEffect } from 'react'
import {
  Search,
  ArrowRight,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  LoaderCircle,
  Scissors,
  Play,
  PenLine,
  Plus,
  X,
  Check,
  Undo2,
  FileText,
  Minus,
  AudioLines,
} from 'lucide-react'
import { clock, total, norm, round, profiles, clamp } from './engine.mjs'
import { findRows, selectionRange, previewOf, categories } from './selection.mjs'
import { modelInputs, passagesFor, rankPassages } from './semantic.mjs'

const examples = {
  pack: 'Cuando me sorprendo por una carta rara',
  nfl: 'A quién sentaría esta semana y por qué',
  pod: 'Cuando no estamos de acuerdo y explicamos por qué',
}
function Counters({ counts, selected, pick, all = false }) {
  const keys = all ? categories : categories.slice(0, 4)
  return (
    <div className="topics">
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          className={selected === k ? 'chosenTopic' : ''}
          aria-pressed={selected === k}
          onClick={() => pick(k)}
        >
          {k}
          <b>{counts[k]}</b>
        </button>
      ))}
    </div>
  )
}
function quickLabel(tag) {
  return [
    'Anticipo + revelación',
    'Pregunta + respuesta',
    'Pico de audio',
    'Coincide con tu búsqueda',
    'Subida de voz',
  ].includes(tag)
}
function Cards({ items, openText, apply, preview }) {
  return (
    <div className="suggestions">
      {items.map((item, i) => (
        <article className="idea" key={item.at + '_' + i}>
          <div className="between">
            <span className="rankLabel">
              {item.semantic ? <Sparkles /> : <Scissors />}
              {item.semantic ? 'IA' : 'Rápido'} · {String(i + 1).padStart(2, '0')}
            </span>
            <button className="plain mono" onClick={() => preview(item.spans)}>
              <Play />
              {clock(item.spans[0].a)} · {clock(total(item.spans), true)}
            </button>
          </div>
          <h4>{item.title}</h4>
          {item.detail !== item.title && <p>{item.detail}</p>}
          <div className="tags">
            {item.spans.length > 1 && <span>{item.spans.length} tramos</span>}
            {item.reason.map((tag) =>
              quickLabel(tag) || (item.semantic && tag === item.reason[0]) ? (
                <span key={tag}>{tag}</span>
              ) : (
                <button
                  key={tag}
                  type="button"
                  title={'Ver en la transcripción · ' + tag}
                  onClick={() =>
                    categories.includes(tag) ? openText({ type: tag }) : openText({ query: tag })
                  }
                >
                  {tag}
                </button>
              ),
            )}
          </div>
          <div className="tools ideaActions">
            <button onClick={() => apply(item.spans, 'replace')}>
              <Scissors />
              Usar momento
            </button>
            <button onClick={() => apply(item.spans, 'append')}>
              <Plus />
              Añadir
            </button>
            <button title="Ver esta frase y su contexto" onClick={() => openText({ at: item.at })}>
              <FileText />
              Texto
            </button>
          </div>
        </article>
      ))}
    </div>
  )
}
export function MomentFinder({
  lines,
  clips,
  lookup,
  focus,
  mode,
  target,
  duration,
  stage,
  openText,
  apply,
  preview,
  empty,
  hidden,
  making,
}) {
  const [query, Q] = useState(focus || ''),
    [progress, P] = useState(''),
    [error, E] = useState(''),
    [ranked, Rank] = useState(null),
    [ai, AI] = useState(false)
  const active = useRef(null)
  function stop() {
    active.current?.terminate()
    active.current = null
    P('')
  }
  useEffect(() => () => active.current?.terminate(), [])
  useEffect(() => {
    stop()
    Rank(null)
    AI(false)
    E('')
  }, [lines, mode])
  useEffect(() => {
    if (making || stage) stop()
  }, [making, stage])
  function run() {
    stop()
    E('')
    P('Preparando la IA en este dispositivo…')
    const inputs = modelInputs(mode, query),
      chunks = passagesFor(lines)
    const fail = (err) => {
      stop()
      E(err || 'No se pudo abrir la IA. Prueba con otro navegador o utiliza la detección rápida.')
    }
    try {
      const worker = (active.current = new Worker('/moments.mjs', { type: 'module' }))
      worker.onerror = () => {
        if (active.current === worker) fail()
      }
      worker.onmessage = ({ data }) => {
        if (active.current !== worker) return
        if (data.error) return fail(data.error)
        if (data.progress) return P(data.progress)
        const results = rankPassages(chunks, data.results, lines, inputs, { duration, target })
        stop()
        Rank({ results, query: query.trim(), count: chunks.length })
        AI(true)
      }
      worker.postMessage({
        probes: inputs.probes,
        filler: inputs.filler,
        sentences: chunks.map((c) => c.text),
      })
    } catch {
      fail()
    }
  }
  const items = ai && ranked ? ranked.results : clips
  return (
    <div hidden={hidden} className="momentsPane">
      <section className="modelCard">
        <h3>
          <Sparkles />
          Buscar los mejores momentos
        </h3>
        <p>
          Para buscar un nombre usa <b>Buscar en texto</b>. Para la IA, describe una escena o deja el
          campo vacío y usaremos el perfil de {profiles[mode].name.toLowerCase()}.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            openText({ query: query.trim() })
          }}
        >
          <div className="find">
            <Search />
            <input
              type="text"
              aria-label="Jugador, frase o idea para la IA"
              maxLength={230}
              value={query}
              placeholder={examples[mode]}
              onChange={(e) => Q(e.target.value)}
            />
            {query && (
              <button className="icon" type="button" aria-label="Borrar búsqueda" onClick={() => Q('')}>
                <X />
              </button>
            )}
          </div>
          <div className="findActions">
            <button type="submit">
              <FileText />
              Buscar en texto
            </button>
            {progress ? (
              <button type="button" onClick={stop}>
                Detener IA
              </button>
            ) : (
              <button
                className="primary"
                disabled={!!stage || !!making || !duration || !lines.length}
                type="button"
                onClick={run}
              >
                <Sparkles />
                Buscar con IA
              </button>
            )}
          </div>
        </form>
        <div aria-live="polite">
          {progress ? (
            <p className="aiProgress">
              <LoaderCircle className="spin" />
              {progress}
            </p>
          ) : error ? (
            <p className="aiError">{error}</p>
          ) : !lines.length ? (
            <p>La IA se activa cuando llega el texto de la grabación.</p>
          ) : stage ? (
            <p>
              {stage === 'Escuchando'
                ? 'Pulsa Detener al final de la parte que quieres analizar con IA.'
                : 'Cuando termine la transcripción podrás analizarla con IA.'}
            </p>
          ) : (
            <small>
              IA local sobre el texto · Descarga inicial de unos 135 MB. El video se queda en tu
              dispositivo.
            </small>
          )}
        </div>
        {!!lines.length && <Counters counts={lookup.counts} pick={(type) => openText({ type })} />}
      </section>
      {!lines.length && empty}
      {ranked && (
        <div className="resultModes">
          <button className={ai ? 'active' : ''} onClick={() => AI(true)}>
            IA · {ranked.results.length}
          </button>
          <button className={!ai ? 'active' : ''} onClick={() => AI(false)}>
            Rápidos · {clips.length}
          </button>
        </div>
      )}
      {(lines.length > 0 || items.length > 0) && (
        <>
          <div className="between">
            <h3>{ai ? 'Selección de IA' : 'Detección rápida'}</h3>
            <small>
              {items.length} {items.length === 1 ? 'momento' : 'momentos'}
            </small>
          </div>
          <p className="hint">
            {ai && ranked
              ? 'Ordenados por similitud entre ' +
                ranked.count +
                ' fragmentos y ' +
                (ranked.query ? '«' + ranked.query + '».' : 'tu perfil.')
              : 'Sugerencias por nombres, frases y cambios de volumen.'}{' '}
            Pulsa el tiempo para escuchar antes de cortar.
          </p>
          {!items.length && (
            <p className="nothing">
              {ai
                ? 'Sin momentos destacados para esa idea. Intenta otra descripción.'
                : 'Prueba Buscar con IA o elige directamente las palabras en Cortar por texto.'}
            </p>
          )}
          <Cards {...{ items, openText, apply, preview }} />
        </>
      )}
    </div>
  )
}
const perPage = 30
function entityMatches(token, query, category, dictionary) {
  if (
    (category === 'Jugador' && ['player', 'custom'].includes(token.kind)) ||
    (category === 'Equipo' && token.kind === 'team')
  )
    return true
  const needle = norm(query)
  if (!needle) return !!token.name
  const canonical = dictionary.get(needle)?.name
  return (
    (token.name && (token.name === canonical || norm(token.name).includes(needle))) ||
    norm(token.text).includes(needle) ||
    (' ' + needle + ' ').includes(' ' + norm(token.text) + ' ')
  )
}
function selectedPhrase(row, duration) {
  return { a: Math.max(0, round(row.a - 0.09)), b: Math.min(round(duration), round(row.b + 0.1)) }
}

export function TextCutter({
  lookup,
  dictionary,
  duration,
  request,
  spans,
  pos,
  preview,
  go,
  apply,
  editLine,
  empty,
  extras,
  stage,
  partial,
  tools,
}) {
  const { rows, counts, names } = lookup
  const [query, Q] = useState(request?.query || ''),
    [type, Type] = useState(request?.type || ''),
    [page, Page] = useState(0),
    [hit, Hit] = useState(0),
    [first, First] = useState(null),
    [last, Last] = useState(null),
    [notice, Notice] = useState('')
  const [more, More] = useState(false),
    box = useRef(null),
    drag = useRef(null),
    ignoreClick = useRef(false),
    list = useRef(null),
    jumpAfter = useRef(false)
  const matches = useMemo(
    () => findRows(rows, type, query, dictionary),
    [rows, type, query, dictionary],
  )
  const filtered = !!(query.trim() || type)
  const pageCount = Math.max(1, Math.ceil(matches.length / perPage))
  const current = Math.min(pageCount - 1, page)
  const visible = matches.slice(current * perPage, (current + 1) * perPage)
  const selected = selectionRange(first, last || first, duration)
  const sample = useMemo(() => previewOf(rows, selected), [rows, selected?.a, selected?.b])
  const inClip = selected && spans.some((s) => s.a < selected.b && s.b > selected.a)
  const suggestedLast = last && first?.row !== last.row
  function clear() {
    First(null)
    Last(null)
    Notice('')
    drag.current = null
    ignoreClick.current = false
  }
  function reveal(ix, items, scroll = true) {
    if (!items.length) {
      Hit(0)
      Page(0)
      return
    }
    const n = clamp(ix, 0, items.length - 1)
    Hit(n)
    Page(Math.floor(n / perPage))
    go(items[n].a)
    if (scroll) jumpAfter.current = true
  }
  function search(q = '', t = '', jump = true) {
    clear()
    More(false)
    Q(q)
    Type(t)
    Hit(0)
    Page(0)
    const results = findRows(rows, t, q, dictionary)
    if (jump && results.length) reveal(0, results, false)
    if (list.current) list.current.scrollTop = 0
  }
  function context(at) {
    const where = rows.findIndex((row) => row.b > at + 0.001)
    Q('')
    Type('')
    More(false)
    reveal(where < 0 ? rows.length - 1 : where, rows)
    Notice('Texto completo · ' + clock(at, true))
  }
  useEffect(() => {
    if (!request) return
    if (request.at != null) context(request.at)
    else search(request.query || '', request.type || '', !!request.query || !!request.type)
  }, [request])
  useEffect(() => {
    if (!jumpAfter.current) return
    jumpAfter.current = false
    requestAnimationFrame(() => {
      const item = list.current?.querySelector('[data-hit="true"]')
      if (item && list.current) list.current.scrollTop = Math.max(0, item.offsetTop - 12)
    })
  })
  useEffect(() => {
    const up = (e) => {
      const data = drag.current
      drag.current = null
      if (data?.end && e.type === 'pointerup') {
        First(data.start)
        Last(data.end)
        Notice('')
      }
    }
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])
  function tap(word) {
    Notice('')
    if (!first || (last && !long)) {
      Hit(Math.max(0, matches.indexOf(rows[word.row])))
      First(word)
      Last(null)
      go(word.a)
    } else {
      Last(word)
      go(Math.min(word.a, first.a))
    }
  }
  useEffect(() => {
    if (!first || !box.current) return
    const rect = box.current.getBoundingClientRect(),
      parent = box.current.closest('.pad')
    if (parent && window.innerWidth > 800 && rect.top < parent.getBoundingClientRect().top)
      parent.scrollTop += rect.top - parent.getBoundingClientRect().top - 12
    if (rect.top < 70 && window.innerWidth <= 800) box.current.scrollIntoView({ block: 'start' })
  }, [first, last])
  function chooseRow(row) {
    Notice('')
    Hit(Math.max(0, matches.indexOf(row)))
    First(row.tokens[0])
    Last(row.tokens.at(-1))
    go(row.a)
  }
  function applySelection(how) {
    if (!selected) return
    if (apply([selected], how)) clear()
  }
  function selectCategory(k) {
    search('', k === type ? '' : k)
  }
  function showPage(n) {
    Page(n)
    Hit(n * perPage)
    if (list.current) list.current.scrollTop = 0
  }
  const nameMenu = names[type] || []
  const shorter = query.trim().split(/\s+/).at(-1)
  const show = () => reveal(0, matches)
  const long = selected && total([selected]) > 180
  return (
    <section className="cutPane">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          show()
        }}
      >
        <div className="find">
          <Search />
          <input
            placeholder="Buscar jugador, equipo o frase"
            aria-label="Buscar en la transcripción"
            value={query}
            onChange={(e) => {
              search(e.target.value, '', false)
            }}
          />
          {(query || type) && (
            <button
              type="button"
              className="icon"
              aria-label="Quitar filtros"
              onClick={() => search('', '', false)}
            >
              <X />
            </button>
          )}
          <button
            className="goFind"
            type="submit"
            aria-label="Ir a la primera coincidencia"
            disabled={!matches.length}
          >
            <ArrowRight />
          </button>
        </div>
      </form>
      {tools}
      {!rows.length ? (
        <>
          {query && (
            <p className="hint" role="status">
              Buscaré «{query}» cuando lleguen las frases.
            </p>
          )}
          {empty}
        </>
      ) : (
        <>
          <Counters
            counts={counts}
            selected={type}
            pick={selectCategory}
            all={more || (!!type && categories.indexOf(type) > 3)}
          />
          <div className="between smallRow">
            <button className="plain" onClick={() => More(!more)}>
              {more ? 'Menos filtros' : 'Más filtros'}
            </button>
            {filtered && (
              <button className="plain link" onClick={() => search('', '', false)}>
                Ver todo
              </button>
            )}
          </div>
          {nameMenu.length > 0 && (
            <div className="people">
              {nameMenu.map(([n, count]) => (
                <button
                  key={n}
                  aria-pressed={query === n}
                  onClick={() => search(query === n ? '' : n, type)}
                >
                  {n} <span>{count}</span>
                </button>
              ))}
            </div>
          )}
          {type === 'Carta' && (
            <p className="hint">
              Menciones de cartas, hits, firmas, parches y sobres en la voz. El filtro no identifica la
              carta por la imagen.
            </p>
          )}
          {partial && (
            <p className="hint">Las coincidencias se limitan a los tramos que ya tienen texto.</p>
          )}
          <div className="between hitBox" role="status">
            <span>
              {filtered
                ? matches.length
                  ? Math.min(hit + 1, matches.length) +
                    ' de ' +
                    matches.length +
                    ' ' +
                    (matches.length === 1 ? 'frase' : 'frases')
                  : 'Sin coincidencias'
                : rows.length + ' frases'}{' '}
              {stage ? ' · en proceso' : ''}
            </span>
            {filtered && matches.length > 0 && (
              <div className="actions">
                <button
                  aria-label="Coincidencia anterior"
                  disabled={hit <= 0}
                  onClick={() => reveal(hit - 1, matches)}
                >
                  <ChevronLeft />
                </button>
                <button className="plain mono" onClick={() => reveal(hit, matches)}>
                  {clock(matches[hit]?.a || 0, true)}
                </button>
                <button
                  aria-label="Coincidencia siguiente"
                  disabled={hit >= matches.length - 1}
                  onClick={() => reveal(hit + 1, matches)}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
          </div>
          {!matches.length ? (
            <div className="nothing">
              <b>
                {query
                  ? 'No encontré «' + query + '» en ' + (type ? 'este filtro.' : 'la transcripción.')
                  : 'No hay frases de esta categoría en el texto disponible.'}
              </b>
              <p>
                {type
                  ? 'Quita el filtro o prueba otra palabra.'
                  : 'Prueba con el apellido o con la forma en que lo escribió la transcripción.'}
              </p>
              <div className="tools">
                {shorter && shorter !== query.trim() && (
                  <button onClick={() => search(shorter)}>Buscar «{shorter}»</button>
                )}
                <button onClick={() => search('', '', false)}>Ver toda la transcripción</button>
              </div>
            </div>
          ) : (
            <>
              <div
                ref={box}
                className={'selectionTools' + (selected ? ' hasSelection' : '')}
                aria-live="polite"
              >
                {!last || !selected ? (
                  <p>
                    <Scissors />
                    <span>
                      {first ? (
                        <>
                          <b>Inicio en «{first.text}» · toca el final.</b> Para una sola palabra, tócala
                          otra vez.
                        </>
                      ) : (
                        <>
                          <b>Toca la primera y la última palabra</b> para cortar o pulsa «Elegir frase».
                        </>
                      )}
                    </span>
                    {first && (
                      <button className="icon" aria-label="Limpiar selección" onClick={clear}>
                        <X />
                      </button>
                    )}
                  </p>
                ) : (
                  <>
                    <div className="between">
                      <b>{last ? 'Selección' : 'Inicio marcado · toca el final'}</b>
                      <button className="icon" aria-label="Limpiar selección" onClick={clear}>
                        <X />
                      </button>
                    </div>
                    <div className="quote">{sample.text}</div>
                    <div className="between selectTimes">
                      <small>
                        {clock(selected.a, true)} – {clock(selected.b, true)}
                      </small>
                      <button className="plain link" onClick={() => preview([selected])}>
                        <Play />
                        Oír {clock(total([selected]), true)}
                      </button>
                    </div>
                    {filtered && suggestedLast && (
                      <p>
                        Se incluye todo el audio entre las palabras, incluso las frases ocultas por el
                        filtro.
                      </p>
                    )}
                    {long && <p>La selección supera 3 minutos. Elige un final más cercano.</p>}
                    <div className="tools chooseActions">
                      <button
                        className="primary"
                        title="Sustituye el montaje por la selección"
                        disabled={long}
                        onClick={() => applySelection('replace')}
                      >
                        <Scissors />
                        Crear clip
                      </button>
                      <button disabled={long} onClick={() => applySelection('append')}>
                        <Plus />
                        Añadir
                      </button>
                      <button
                        disabled={!inClip}
                        title="Elimina esta parte del montaje"
                        onClick={() => applySelection('remove')}
                      >
                        <Minus />
                        Quitar
                      </button>
                    </div>
                    <small>
                      {inClip
                        ? 'Crear clip reemplaza los tramos. Añadir repite la parte que ya está en el clip.'
                        : 'Crear clip reemplaza el montaje. Añadir conserva los otros tramos.'}
                    </small>
                  </>
                )}
              </div>
              {notice && <small className="locator">{notice}</small>}
              <div className="transcript tokenList" ref={list}>
                {visible.map((row, n) => {
                  const isHit = current * perPage + n === hit
                  const spoken = pos >= row.a && pos < row.b
                  return (
                    <article
                      key={row.a + '-' + row.i}
                      data-hit={isHit}
                      className={(spoken ? 'current ' : '') + (filtered && isHit ? 'matched' : '')}
                    >
                      <div className="between">
                        <button
                          className="plain mono"
                          aria-label={'Escuchar frase ' + clock(row.a, true)}
                          onClick={() => {
                            Hit(current * perPage + n)
                            preview([selectedPhrase(row, duration)])
                          }}
                        >
                          <Play />
                          {clock(row.a, true)}
                        </button>
                        <div className="actions">
                          <button
                            className="mini"
                            aria-label="Corregir texto"
                            title="Corregir texto"
                            onClick={() => {
                              clear()
                              editLine(row)
                            }}
                          >
                            <PenLine />
                          </button>
                          <button className="pickRow" onClick={() => chooseRow(row)}>
                            Elegir frase
                          </button>
                        </div>
                      </div>
                      <div className="lineWords">
                        {row.tokens.map((token, i) => {
                          const word = { ...token, row: row.i }
                          const on = !!selected && token.a < selected.b && token.b > selected.a
                          const marked = entityMatches(token, query, type, dictionary)
                          return (
                            <button
                              key={i}
                              className={'word' + (on ? ' marked' : marked ? ' entity' : '')}
                              title={token.name || ''}
                              aria-pressed={on}
                              onPointerDown={(e) => {
                                ignoreClick.current = false
                                if (e.pointerType === 'mouse' && e.button === 0)
                                  drag.current = { start: word }
                              }}
                              onPointerEnter={(e) => {
                                if (
                                  e.buttons !== 1 ||
                                  !drag.current ||
                                  e.pointerType !== 'mouse' ||
                                  (drag.current.start.a === word.a && !drag.current.end)
                                )
                                  return
                                ignoreClick.current = true
                                drag.current.end = word
                              }}
                              onClick={(e) => {
                                if (e.detail && ignoreClick.current) {
                                  ignoreClick.current = false
                                  return
                                }
                                tap(word)
                              }}
                            >
                              {token.text}
                            </button>
                          )
                        })}
                      </div>
                      {filtered && (
                        <button className="plain contextLink" onClick={() => context(row.a)}>
                          Ver en contexto <ArrowRight />
                        </button>
                      )}
                    </article>
                  )
                })}
              </div>
              {pageCount > 1 && (
                <div className="between pages">
                  <button disabled={current === 0} onClick={() => showPage(current - 1)}>
                    <ArrowLeft />
                    Anterior
                  </button>
                  <small>
                    {current + 1} / {pageCount}
                  </small>
                  <button disabled={current + 1 >= pageCount} onClick={() => showPage(current + 1)}>
                    Siguiente
                    <ArrowRight />
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
      {extras}
    </section>
  )
}
export function NoTranscript({
  readPanel,
  reading,
  hasReader,
  readerMsg,
  stage,
  file,
  bind,
  transcribe,
  transcribeParts,
  length,
  src,
  live,
  listening,
  liveMessage,
  refreshing,
  retryText,
  beginShare,
  canCapture,
  captionsState,
  connected,
  pos,
  stopLive,
}) {
  const yt = src?.type === 'YouTube'
  const reason =
    captionsState === 'rate'
      ? 'YouTube limitó temporalmente el acceso al texto.'
      : captionsState === 'empty'
        ? 'YouTube indica que hay subtítulos, pero entregó la pista vacía.'
        : captionsState === 'restricted'
          ? 'YouTube restringió la lectura de la pista.'
          : 'Los subtítulos pueden verse en el reproductor aunque YouTube no entregue las frases al editor.'
  return (
    <div className="speechEmpty sourceSpeech">
      <h3>
        <AudioLines />
        {stage
          ? 'Transcribiendo el video'
          : live
            ? 'Pestaña conectada'
            : refreshing
              ? 'Leyendo la pista de YouTube…'
              : 'Obtener la transcripción'}
      </h3>
      {reading ? (
        <>
          <p>
            El lector está buscando el panel «Mostrar transcripción» en YouTube. Las frases llegarán
            aquí con sus tiempos.
          </p>
          <LoaderCircle className="spin" />
        </>
      ) : stage ? (
        <p>El texto aparecerá aquí por partes. Puedes seguir editando.</p>
      ) : live ? (
        <>
          <p>{liveMessage}</p>
          <p>
            {listening
              ? 'Reproduce el video con sonido. Las frases se sincronizan con el original. Al terminar se procesa el último bloque.'
              : 'Solo se comparte la imagen para el diseño. Pulsa Terminar y elige Transcribir para compartir también el audio.'}
          </p>
          <button onClick={stopLive}>Terminar</button>
        </>
      ) : file ? (
        <>
          <p>Whisper escucha tu grabación en este dispositivo y escribe las frases con su tiempo.</p>
          <button className="primary full" onClick={transcribe}>
            Transcribir video
          </button>
          <button className="plain link" onClick={transcribeParts}>
            Solo el montaje · {clock(length, true)}
          </button>
        </>
      ) : (
        <>
          {readerMsg && <p role="status">{readerMsg}</p>}
          {hasReader && (
            <button className="full" onClick={readPanel} disabled={refreshing}>
              Leer panel de YouTube
            </button>
          )}
          <p>
            {yt
              ? reason
              : 'El enlace de Twitch abre el video. Para generar el texto hace falta escuchar su audio.'}
          </p>
          {canCapture && (
            <>
              <p>
                En el selector, elige <b>esta pestaña de ClipSese</b> con <b>Compartir audio</b>.
                Whisper transcribe lo que reproduzcas, a la velocidad del video.
              </p>
              <button
                className="primary full"
                disabled={!connected || refreshing}
                onClick={() => beginShare(true, pos)}
              >
                <AudioLines />
                Transcribir desde {clock(pos, true)}
              </button>
              {pos > 0.2 && (
                <button
                  className="plain link"
                  disabled={!connected || refreshing}
                  onClick={() => beginShare(true, 0)}
                >
                  Desde el principio
                </button>
              )}
              {!connected && (
                <p>Inicia el reproductor para sincronizar el audio con el reloj del video.</p>
              )}
            </>
          )}
          {!canCapture && (
            <p>
              En este navegador puedes elegir tu grabación para transcribir en el dispositivo. Para
              escuchar el enlace, abre el editor en Chrome de escritorio.
            </p>
          )}
          <div className="sourceOptions">
            {yt && (
              <button disabled={refreshing} onClick={retryText}>
                {refreshing ? 'Leyendo…' : 'Reintentar YouTube'}
              </button>
            )}
            {bind}
          </div>
          <small>El texto se genera aquí. No necesitas un archivo de subtítulos.</small>
          {yt && !hasReader && (
            <details className="installReader">
              <summary>Leer el panel de YouTube sin reproducir todo</summary>
              <p>
                Opción para Chrome de escritorio. El lector abre el video en YouTube y busca «Mostrar
                transcripción» cuando falla la lectura directa. Si hay frases visibles, las pasa al
                editor. Los tiempos por palabra se estiman.
              </p>
              <p>
                Requiere acceso a este sitio y a YouTube. El lector no solicita cookies, historial ni
                contraseñas. El video puede aparecer en el historial normal del navegador.
              </p>
              <a href="/ClipSese-Lector.zip" download="ClipSese-Lector.zip" className="button">
                Descargar lector opcional
              </a>
              <ol>
                <li>Descomprime el ZIP en una carpeta.</li>
                <li>En Chrome abre Extensiones y selecciona Administrar extensiones.</li>
                <li>
                  Activa Modo de desarrollador y usa Cargar descomprimida. Elige la carpeta donde está
                  manifest.json.
                </li>
                <li>
                  Abre ClipSese en una pestaña nueva y analiza el enlace. Puedes desactivar o quitar el
                  lector en Extensiones.
                </li>
              </ol>
            </details>
          )}
        </>
      )}
    </div>
  )
}
export function Applied({ spans, undo, canUndo, play, action }) {
  return (
    <div className="applied">
      <div className="between">
        <div role="status">
          <strong>
            {action && <Check />}
            {action || 'Montaje'}
          </strong>
          <small>
            {spans.length} {spans.length === 1 ? 'tramo' : 'tramos'} · {clock(total(spans), true)}
          </small>
        </div>
        <div className="actions">
          <button
            aria-label="Deshacer último corte"
            title="Deshacer"
            disabled={!canUndo}
            onClick={undo}
          >
            <Undo2 />
          </button>
          <button onClick={play} className="previewBtn">
            <Play />
            Ver clip
          </button>
        </div>
      </div>
    </div>
  )
}
