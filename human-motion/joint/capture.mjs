import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { old as previous, current, output, prior } from './stage.mjs'
import { shots } from './cases.mjs'
import { pathToFileURL } from 'node:url'
import { scene } from './scene.mjs'
const version = JSON.parse(readFileSync(join(current, 'trial.json')))
const { trials } = await import(pathToFileURL(join(previous, 'combat-lab/trial/cases.js')))
const film = process.argv.includes('film')
const measured = film ? JSON.parse(readFileSync(join(output, 'witness.json'))) : null
if (film && measured.build !== version.build) throw Error('Run suite.mjs on current build')
const deck = shots(trials, measured?.rows)
const bow = JSON.parse(readFileSync(join(output, 'supplement.json')))
if (bow.build !== version.build) throw Error('Run supplement.mjs on current build')
for (const key of ['hitDraw/0', 'hitAfter/0']) {
  const e = bow.cases.find((x) => x.key === key),
    hold = e.result === 'break'
  const sample = e.bow[hold ? 36 : 16]
  deck.push({
    key,
    id: e.id,
    variant: 'J',
    input: bow.checks.find((x) => x.key === key).input,
    bow: true,
    hold,
    title: hold ? '受击收弓' : '落马离弦',
    subtitle: hold ? '中断  /  箭留手中' : '近敌在侧  /  步射',
    part: hold ? '箭尾' : '箭尖',
    label: hold ? '受击后收弓' : '离弦',
    w: sample.after.t,
    ref: hold ? null : e.event.arrow.flight.departure,
    error: [sample.before, sample.after].map((q) => (hold ? q.handMM : q.tipMM)),
    speed: 0.08,
    pre: hold ? 3 : 3.5,
    post: hold ? 2.5 : 2.4,
    az: 1.03,
    el: 0.34,
    width: 2.35,
    x: 0.33,
    y: 1.4,
  })
}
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
for (const key of ['old', 'new'])
  map.scopes['/' + key + '/company.js'] = { three: '/' + key + '/combat-lab/wrist.js' }
const server = createServer((req, res) => {
  const path = req.url.slice(1)
  const send = (b, mime = 'text/javascript') => {
    res.writeHead(200, { 'content-type': mime, 'Cache-Control': 'no-store' })
    res.end(b)
  }
  if (path === '')
    return send('<script type="importmap">' + JSON.stringify(map) + '</script><body></body>', 'text/html')
  if (path === 'points.mjs') return send(readFileSync(new URL('../bow-release/points.mjs', import.meta.url)))
  if (path === 'rig.mjs') return send(readFileSync(new URL('../sword-shield/rig.mjs', import.meta.url)))

  if (path.startsWith('node_modules/three/') && Object.hasOwn(version.files, path))
    return send(readFileSync(join(current, path)))
  for (const [key, dir, spec] of [
    ['old', previous, prior],
    ['new', current, version],
  ]) {
    if (path.startsWith(key + '/') && Object.hasOwn(spec.files, path.slice(4)))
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
    file = join(output, 'joint-motion.mp4')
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
    c.w = events.w
    c.from = c.w - c.pre
    c.to = c.w + c.post
    const times = []
    if (film) {
      for (let j = Math.ceil((c.from - c.w) / dt - 1e-6); j < (c.to - c.w) / dt - 1e-6; j++) {
        const t = c.w + j * dt
        const copies = j === 0 ? 30 : 1
        for (let k = 0; k < copies; k++) times.push(t)
      }
    } else times.push(c.from, c.w - 1, c.w - 0.1, c.w, c.w + 0.5, c.w + 1, c.w + c.post * 0.56, c.to)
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
    intervals.at(-1).samples = await page.evaluate(() => window.samples)
  }
  if (film) {
    ff.stdin.end()
    if ((await once(ff, 'close'))[0]) throw Error('encoding')
    writeFileSync(
      join(output, 'film.json'),
      JSON.stringify(
        {
          reference: prior.build,
          version: version.build,
          game: [prior.base.build, version.base.build],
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
