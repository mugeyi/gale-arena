import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
const contentTypes = {
  '.ogg': 'audio/ogg',
  '.glb': 'model/gltf-binary',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript;charset=utf-8',
  '.html': 'text/html;charset=utf-8',
  '.css': 'text/css;charset=utf-8',
}
export function serve(port = 5173) {
  return createServer(async (req, res) => {
    let url = req.url.split('?')[0].slice(1) || 'index.html'
    try {
      if (
        !/^combat-v2\/[a-z-]+\.js$/.test(url) &&
        !/^audio\/(?:(?:clips|cues)\.js|(?:pass|battle|victory|return|field|wind)\.ogg)$/.test(url) &&
        url !== 'strategy/diagnose.js' &&
        url !== 'human-motion/v4/company.glb' &&
        url !== 'human-motion/mocap/sword.glb' &&
        url !== 'human-motion/mixamo/company.glb' &&
        url !== 'human-motion/riders/riders.glb' &&
        url !== 'human-motion/arsenal/arsenal.glb' &&
        url !== 'horse-motion/horse.glb' && url !== 'horse-motion/field.glb' &&
        !/^node_modules\/three\/examples\/jsm\/(?:loaders\/GLTFLoader|utils\/(?:SkeletonUtils|BufferGeometryUtils))\.js$/.test(url) &&
        !/^(?:baseline-v18\/|m3-)(?:guard|valley|captain|run|impact|fall|pike|ranks|wide|late|end)\.jpg$/.test(
          url,
        ) &&
        !/^(?:[\w-]+\.(html|js|css)|node_modules\/three\/(build|examples\/jsm\/controls)\/[\w.]+\.js)$/.test(
          url,
        )
      )
        throw Error()
      let data = await readFile(new URL(url, import.meta.url))
      // Isolate the live viewer and its module workers for shared pose
      // buffers. Other pages, including comparison tools, stay independent.
      if (url === 'index.html' || url.endsWith('-worker.js')) {
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
        res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
      }
      res.writeHead(200, { 'Content-Type': contentTypes[extname(url)] })
      res.end(data)
    } catch {
      res.writeHead(404)
      res.end()
    }
  }).listen(port, '127.0.0.1', function () {
    console.log('http://127.0.0.1:' + this.address().port)
  })
}
if (import.meta.main) serve(Number(process.argv[2] || 5173))
