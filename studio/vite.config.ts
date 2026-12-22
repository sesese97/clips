import { defineConfig } from 'vite'
import { readSource } from './worker/source'
function configure(server) {
  server.middlewares.use('/engine/source', async (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'private,no-store')
    if (
      req.method !== 'POST' ||
      req.headers['sec-fetch-site'] === 'cross-site'
    ) {
      res.statusCode = 403
      res.end('{}')
      return
    }
    try {
      let body = ''
      for await (const part of req) {
        body += part
        if (body.length > 4096) throw Error()
      }
      res.end(JSON.stringify(await readSource(JSON.parse(body))))
    } catch {
      res.statusCode = 400
      res.end('{}')
    }
  })
}
export default defineConfig({
  plugins: [
    {
      name: 'lectura-publica',
      configureServer: configure,
      configurePreviewServer: configure,
    },
  ],
})
