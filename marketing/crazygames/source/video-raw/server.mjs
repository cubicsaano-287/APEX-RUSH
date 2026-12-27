// Static server for dist-cg under /crazygames/apex-rush/ with gzip, plus a raw-clip upload endpoint.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const ROOT = path.resolve('C:/Users/cubicsaano7832/Desktop/APEX-RUSH/dist-cg')
const OUT = path.resolve('C:/Users/cubicsaano7832/AppData/Local/Temp/apex-cine/takes')
const PREFIX = '/crazygames/apex-rush/'
const PORT = 4784
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.txt': 'text/plain; charset=utf-8',
}
const GZIP = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.json', '.wasm', '.txt'])

fs.mkdirSync(OUT, { recursive: true })

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  if (req.method === 'POST' && url.pathname === '/upload') {
    const name = (url.searchParams.get('name') || 'take.webm').split('/').map((s) => s.replace(/[^a-zA-Z0-9._-]/g, '_')).join('/')
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const file = path.join(OUT, name)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, Buffer.concat(chunks))
      res.writeHead(200, { 'content-type': 'text/plain' })
      res.end('ok')
    })
    return
  }
  if (url.pathname === '/save') {
    // diagnostic log write: /save?name=log.txt  (POST body = text)
    const name = (url.searchParams.get('name') || 'log.txt').replace(/[^a-zA-Z0-9._-]/g, '_')
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => { fs.writeFileSync(path.join(OUT, name), Buffer.concat(chunks)); res.writeHead(200); res.end('ok') })
    return
  }
  if (!url.pathname.startsWith(PREFIX)) {
    res.writeHead(404, { 'content-type': 'text/plain' })
    res.end('not found')
    return
  }
  let rel = decodeURIComponent(url.pathname.slice(PREFIX.length))
  if (rel === '' || rel.endsWith('/')) rel += 'index.html'
  const file = path.resolve(ROOT, rel)
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return }
    const ext = path.extname(file).toLowerCase()
    const headers = { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': 'no-store' }
    if (GZIP.has(ext) && /gzip/.test(req.headers['accept-encoding'] || '')) {
      headers['content-encoding'] = 'gzip'
      res.writeHead(200, headers)
      res.end(zlib.gzipSync(data))
    } else {
      res.writeHead(200, headers)
      res.end(data)
    }
  })
}).listen(PORT, '127.0.0.1', () => console.log('server on', PORT))
