// Keep media requests in the creator's browser. Never forward URLs, cookies,
// authorization headers or the contents of the video to the editor server.
export function mp4Link(value, currentOrigin) {
  try {
    const link = new URL(value.trim())
    if (link.username || link.password || link.hash || link.href.length > 4096) return null
    const localTest = link.origin === currentOrigin && link.hostname === '127.0.0.1'
    if (
      !localTest &&
      (link.protocol !== 'https:' ||
        link.port ||
        !link.hostname.includes('.') ||
        /(^|\.)(localhost|local|internal)$|^\d+\.\d+\.\d+\.\d+$/.test(link.hostname))
    )
      return null
    if (!/\.(mp4|m4v|mov)$/i.test(link.pathname)) return null
    return link.href
  } catch {
    return null
  }
}

const unsupported = 'El enlace no permite leer el MP4 por partes desde este navegador.'
export async function fetchBytes(url, start, end, size, signal) {
  const timeout = AbortSignal.timeout(18000)
  const request = signal ? AbortSignal.any([signal, timeout]) : timeout
  const response = await fetch(url, {
    mode: 'cors',
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { Range: 'bytes=' + start + '-' + (end - 1) },
    signal: request,
  })
  const range = response.headers.get('Content-Range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/i)
  if (
    response.status !== 206 ||
    !range ||
    Number(range[1]) !== start ||
    Number(range[2]) !== end - 1 ||
    !Number.isSafeInteger(+range[3]) ||
    +range[3] < end ||
    (size && +range[3] !== size) ||
    !/^(video\/(mp4|quicktime|x-m4v)|application\/(mp4|octet-stream))(;|$)/i.test(
      response.headers.get('Content-Type') || '',
    )
  ) {
    await response.body?.cancel().catch(() => {})
    throw Error(unsupported)
  }
  const data = new Uint8Array(await response.arrayBuffer())
  if (data.byteLength !== end - start)
    throw Error('Se interrumpió la lectura del video. Prueba de nuevo.')
  return { size: +range[3], data }
}
export async function remoteFile(url, signal) {
  try {
    const { size, data } = await fetchBytes(url, 0, 16, 0, signal)
    const tag = String.fromCharCode(...data.slice(4, 8))
    if (!['ftyp', 'moov', 'free', 'wide', 'mdat'].includes(tag)) throw Error(unsupported)
    return { remote: true, url, name: 'Video por enlace', size, type: 'video/mp4' }
  } catch (e) {
    if (signal?.aborted) throw e
    throw Error(unsupported)
  }
}
export function remoteReader(file, signal) {
  const controller = new AbortController()
  const stop = () => controller.abort()
  if (signal?.aborted) stop()
  else signal?.addEventListener('abort', stop, { once: true })
  return {
    getSize: () => file.size,
    read: async (start, end) =>
      (await fetchBytes(file.url, start, end, file.size, controller.signal)).data,
    dispose: () => {
      signal?.removeEventListener('abort', stop)
      stop()
    },
    maxCacheSize: 12 * 1024 * 1024,
    prefetchProfile: 'network',
  }
}
