'use strict'

/**
 * 本地静态服务器：node scripts/serve.js [port]
 * 默认 http://127.0.0.1:8770 ，浏览器打开后使用 web/index.html。
 */
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')
const PORT = Number(process.argv[2]) || Number(process.env.PORT) || 8770
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
}

const server = http.createServer((request, response) => {
  const requestPath = decodeURIComponent((request.url || '/').split('?')[0])
  const relative = requestPath === '/' ? 'web/index.html' : requestPath.replace(/^\/+/, '')
  const file = path.resolve(ROOT, relative)
  if (!file.startsWith(ROOT + path.sep) && file !== ROOT) {
    response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('forbidden')
    return
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('not found: ' + relative)
      return
    }
    response.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    })
    response.end(data)
  })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log('匹克球国王赛网页版已启动：')
  console.log('   http://127.0.0.1:' + PORT + '/web/index.html')
  console.log('   http://127.0.0.1:' + PORT + '/')
  console.log('按 Ctrl+C 停止')
})
