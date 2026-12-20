import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn, execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import { stage, previous, current, before, output, prior } from './stage.mjs'
import { shots } from './cases.mjs'
import { scene } from './scene.mjs'
const version = stage()
const { trials } = await import(pathToFileURL(resolve(previous, 'combat-lab/trial/cases.js')))
const deck = shots(trials)
const film = process.argv.includes('film')
const subset = process.argv
  .find((x) => x.startsWith('shots='))
  ?.slice(6)
  .split(',')
  .map(Number)
const map = {
  imports: {
    three: '/node_modules/three/build/three.module.js',
    'three/addons/': '/node_modules/three/examples/jsm/',
  },
  scopes: {},
}
for (const key of ['old', 'new', 'was', 'now'])
  map.scopes['/' + key + '/company.js'] = { three: '/' + key + '/combat-lab/wrist.js' }
const server = createServer((req, res) => {
  const path = req.url.slice(1)
  const send = (b, mime = 'text/javascript') => {
    res.writeHead(200, { 'content-type': mime, 'Cache-Control': 'no-store' })
    res.end(b)
  }
  if (path === '')
    return send('<script type="importmap">' + JSON.stringify(map) + '</script><body></body>', 'text/html')
  if (path === 'rig.mjs') return send(readFileSync(new URL('../sword-shield/rig.mjs', import.meta.url)))
  if (path === 'points.mjs') return send(readFileSync(new URL('./points.mjs', import.meta.url)))
  if (path === 'now/combat-lab/files.mjs') return send(readFileSync('combat-lab/files.mjs'))
  if (path.startsWith('node_modules/three/') && Object.hasOwn(version.gameFiles, path))
    return send(readFileSync(path))
  for (const [key, dir, spec] of [
    ['old', previous, prior],
    ['new', current, version],
    ['was', before, { hashes: { ...prior.gameFiles, 'combat-lab/files.mjs': true } }],
    ['now', '.', { hashes: version.gameFiles }],
  ]) {
    if (path.startsWith(key + '/') && Object.hasOwn(spec.hashes, path.slice(4)))
      return send(
        readFileSync(join(dir, path.slice(4))),
        path.endsWith('.glb') ? 'model/gltf-binary' : 'text/javascript',
      )
  }
  res.writeHead(404)
  res.end()
}).listen(0, '127.0.0.1')
await once(server, 'listening')
let browser, ff
try {
  browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', console.error)
  await page.goto('http://127.0.0.1:' + server.address().port + '/')
  const renderer = await page.evaluate(scene)
  const rate = 30,
    file = join(output, 'bow-release.mp4')
  if (film)
    ff = spawn(
      'ffmpeg',
      [
        '-n',
        '-loglevel',
        'error',
        '-framerate',
        String(rate),
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        '-i',
        'pipe:0',
        '-an',
        '-vf',
        'scale=in_range=full:out_range=tv,format=yuv420p',
        '-c:v',
        'libx264',
        '-crf',
        '15',
        '-preset',
        'fast',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        file,
      ],
      { stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true },
    )
  let frame = 0
  const intervals = []
  for (const [i, c] of deck.entries()) {
    if (subset && !subset.includes(i + 1)) continue
    const dt = (20 * c.speed) / rate
    const events = await page.evaluate((s) => window.start(s), { ...c, no: i + 1 })
    const times = []
    if (film) {
      for (let j = Math.ceil((c.from - c.w) / dt - 1e-6); j < (c.to - c.w) / dt - 1e-6; j++) {
        const t = c.w + j * dt
        const copies = c.close && j === Math.round(0.48 / dt) ? 31 : c.close && j === 0 ? 13 : 1
        for (let k = 0; k < copies; k++) times.push(t)
      }
    } else times.push(c.from, c.w - 0.35, c.w, c.w + 0.16, c.w + 0.48, c.w + 0.64, c.w + 0.88, c.to)
    const n = times.length
    intervals.push({ start: frame, n, events, c, times })
    console.log(i + 1, c.title, frame, n)
    let bytes
    for (const [j, t] of times.entries()) {
      if (t !== times[j - 1]) bytes = Buffer.from(await page.evaluate((t) => window.draw(t), t), 'base64')
      if (film) {
        if (!ff.stdin.write(bytes)) await once(ff.stdin, 'drain')
      } else writeFileSync(join(output, 'test-' + (i + 1) + '-' + j + '.jpg'), bytes)
      frame++
    }
  }
  if (film) {
    ff.stdin.end()
    if ((await once(ff, 'close'))[0]) throw Error('encoding')
    for (const [name, i, j] of [
      ['foot', 0, 3],
      ['ride', 3, deck.length],
    ]) {
      if (subset) break
      execFileSync(
        'ffmpeg',
        [
          '-n',
          '-loglevel',
          'error',
          '-i',
          file,
          '-vf',
          'trim=start_frame=' +
            intervals[i].start +
            ':end_frame=' +
            (intervals[j]?.start ?? frame) +
            ',setpts=PTS-STARTPTS',
          '-an',
          '-c:v',
          'libx264',
          '-crf',
          '15',
          '-preset',
          'fast',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          join(output, name + '.mp4'),
        ],
        { windowsHide: true },
      )
    }
    writeFileSync(
      join(output, 'film.json'),
      JSON.stringify(
        {
          reference: prior.build,
          version: version.build,
          game: [prior.game, version.game],
          rate,
          frame,
          intervals,
          renderer,
          browser: browser.version(),
        },
        null,
        2,
      ),
    )
    console.log(frame, file)
  }
} finally {
  if (ff && !ff.stdin.writableEnded) ff.stdin.end()
  await browser?.close()
  server.close()
}
