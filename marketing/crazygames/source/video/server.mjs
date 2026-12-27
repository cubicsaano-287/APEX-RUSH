// Static server for dist-cg under /crazygames/apex-rush/ with gzip (like a CDN).
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const ROOT = path.resolve('C:/Users/cubicsaano7832/Desktop/APEX-RUSH/dist-cg')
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

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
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
