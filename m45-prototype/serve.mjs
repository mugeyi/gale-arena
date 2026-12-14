import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { root, build } from './build.mjs'
export function serve(port = 5195) {
  return new Promise((done, reject) => {
    const s = createServer(async (req, res) => {
      try {
        const file = req.url.split('?')[0].slice(1) || 'm45-prototype/view.html'
        if (file === 'blank') {
          res.setHeader('Content-Type', 'text/html')
          return res.end('<!doctype html><title>Verify</title>')
        }
        if (
          !/^(?:\.work\/m45\/(?:C1\/|A\/)?[\w-]+\.m?js|m45-prototype\/(?:view\.html|view\.js|session\.mjs|evidence\/view-[\w-]+\.json\.gz)|m45-terrain-study\/shape\.mjs|sim\.js|terrain\.js|node_modules\/three\/(?:build|examples\/jsm\/controls)\/[\w.-]+\.js)$/.test(
            file,
          )
        )
          throw Error('path')
        const data = await readFile(root + file)
        res.setHeader(
          'Content-Type',
          file.endsWith('.html')
            ? 'text/html;charset=utf-8'
            : file.endsWith('.gz')
              ? 'application/json'
              : 'text/javascript;charset=utf-8',
        )
        if (file.endsWith('.gz')) res.setHeader('Content-Encoding', 'gzip')
        res.end(data)
      } catch {
        res.writeHead(404)
        res.end()
      }
    })
      .on('error', reject)
      .listen(port, '127.0.0.1', () => done(s))
  })
}
if (import.meta.main) {
  build()
  const s = await serve(Number(process.argv[2] || 5195))
  console.log('http://127.0.0.1:' + s.address().port)
}
