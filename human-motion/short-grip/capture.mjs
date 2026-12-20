import { chromium } from 'playwright'
import { serve } from '../../server.js'
import { once } from 'node:events'
import { join, resolve } from 'node:path'
import { writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { spawn, execFileSync } from 'node:child_process'
import { stage, output, lab, current, source, changes, previous, lastReview } from './stage.mjs'
import { scene } from './scene.mjs'

const shield = process.argv.includes('shield')
const reference = shield ? lastReview().build : source.build
const shots = shield
  ? [
      {
        from: 0,
        to: 20,
        name: '近身短刺',
        view: '侧面全身',
        width: 3.22,
        x: 0.1,
        y: 0.92,
        angle: 0.16,
        elev: 0.16,
      },
      {
        from: 5,
        to: 13,
        name: '首次接盾',
        view: '枪尖特写',
        width: 1.58,
        x: 0.39,
        y: 1.015,
        angle: 0.055,
        elev: 0.175,
        speed: 0.1,
        mark: true,
        freeze: 73,
      },
      {
        from: 5,
        to: 14,
        name: '出枪方向',
        view: '俯视',
        width: 2.02,
        x: 0.12,
        y: 1.04,
        angle: 0.04,
        elev: 1.34,
        speed: 0.1,
        mark: true,
        freeze: 46,
      },
      {
        from: 1,
        to: 18,
        name: '双手短握',
        view: '跟随双腕',
        width: 1.34,
        hands: true,
        solo: true,
        angle: 0.13,
        elev: 0.25,
        speed: 0.18,
      },
      {
        from: 1,
        to: 20,
        name: '蓄力与收势',
        view: '侧后方',
        width: 3.86,
        x: -0.4,
        y: 0.98,
        angle: -0.68,
        elev: 0.47,
        speed: 0.2,
      },
    ].map((c) => ({ key: 'closePike', w: 11, id: 0, ...c }))
  : [
      {
        key: 'closePike',
        id: 0,
        w: 11,
        from: 0,
        to: 20,
        name: '贴身遇盾',
        view: '侧面全身',
        width: 3.12,
        x: 0.36,
        y: 0.9,
        angle: 0.12,
        elev: 0.14,
      },
      {
        key: 'short',
        id: 0,
        w: 11,
        from: 0,
        to: 20,
        name: '双手换握',
        view: '跟随双手',
        width: 1.14,
        hands: true,
        angle: 0.09,
        elev: 0.22,
        solo: true,
        speed: 0.2,
      },
      {
        key: 'short',
        id: 0,
        w: 11,
        from: 3,
        to: 18,
        name: '锁向与前送',
        view: '斜上方',
        width: 1.79,
        x: 0,
        y: 1.08,
        angle: 0.36,
        elev: 0.85,
        solo: true,
        speed: 0.15,
      },
      {
        key: 'sideRoom',
        id: 0,
        w: 11,
        from: 0,
        to: 22,
        name: '枪尾有空位',
        view: '全枪 · 侧后方',
        width: 5.55,
        x: -0.12,
        y: 0.98,
        angle: -0.34,
        elev: 0.26,
        solo: true,
      },
      {
        key: 'packed',
        id: 4,
        w: 24,
        from: 11,
        to: 35,
        name: '密阵短握',
        view: '前排阻挡',
        width: 3.78,
        x: 0.02,
        y: 0.92,
        angle: 0.43,
        elev: 0.75,
      },
      {
        key: 'tail',
        id: 0,
        w: 11,
        from: 0,
        to: 22,
        name: '后排限制',
        view: '枪尾净空',
        width: 4.48,
        x: -0.58,
        y: 0.85,
        angle: 0.18,
        elev: 0.61,
      },
    ]
const film = process.argv.includes('film')
const subset = process.argv
  .find((s) => s.startsWith('shots='))
  ?.slice(6)
  .split(',')
  .map(Number)
const version = stage()
const server = serve(0)
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
let browser, ff
try {
  browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('console', (m) => {
    if (m.type() === 'error') console.warn(m.text())
  })
  page.on('pageerror', (e) => console.error(e))
  const scopes = {}
  for (const base of ['/old/', '/new/']) scopes[base + 'company.js'] = { three: base + 'combat-lab/wrist.js' }
  const map = {
    imports: {
      three: '/node_modules/three/build/three.module.js',
      'three/addons/': '/node_modules/three/examples/jsm/',
    },
    scopes,
  }
  await page.route(url + '/**', async (route) => {
    const path = new URL(route.request().url()).pathname.slice(1)
    if (path === 'probe')
      return route.fulfill({
        contentType: 'text/html',
        body: '<script type="importmap">' + JSON.stringify(map) + '</script><body></body>',
      })
    if (path.startsWith('node_modules/three/')) return route.continue()
    const file = path.slice(4)
    if (
      !['old/', 'new/'].includes(path.slice(0, 4)) ||
      (!Object.hasOwn(source.files, file) && !changes.includes(file))
    )
      return route.abort()
    const baseline = shield ? join(previous, 'lab') : lab
    return route.fulfill({ path: resolve(path.startsWith('old/') ? baseline : current, file) })
  })
  await page.goto(url + '/probe')
  const renderer = await page.evaluate(scene)
  console.log(browser.version(), version.build, renderer)
  const rate = 30
  const movies = join(output, shield ? 'shield' : 'video')
  const file = join(movies, 'short-grip.mp4')
  if (film) {
    mkdirSync(movies, { recursive: true })
    if (existsSync(file)) throw Error('Output exists. Select a fresh GRIP_OUTPUT directory.')
    ff = spawn(
      'ffmpeg',
      [
        '-hide_banner',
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
        '-color_range',
        'tv',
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
  }
  const intervals = []
  let frame = 0
  for (const [j, shot] of shots.entries()) {
    if (subset && !subset.includes(j + 1)) continue
    const c = { speed: 0.25, ...shot, index: j + 1, shield }
    const n = Math.round(((c.to - c.from) * rate) / (20 * c.speed))
    const info = await page.evaluate((c) => window.start(c), c)
    console.log(j + 1, c.key, info, frame, n)
    const hit = info.find((row) => row[1] === 'shield')?.[3]
    if (shield && !Number.isFinite(hit)) throw Error('No recorded block')
    const times = film
      ? Array.from({ length: n }, (_, i) => c.from + (i * (c.to - c.from)) / n)
      : shield
        ? [c.from, 6, 8, hit, 10, 12, 13.25, 15]
        : [c.from, c.w - 3, c.w, c.w + 1.5, c.w + 5]
    const cut = times.findIndex((t) => t > hit)
    if (film && c.freeze) times.splice(cut, 0, hit)
    intervals.push({
      start: frame,
      frames: n + (c.freeze ?? 0),
      hold: c.freeze ? frame + cut : null,
      c,
      info,
    })
    for (const t of times) {
      const img = Buffer.from(await page.evaluate((t) => window.frame(t), t), 'base64')
      if (!film) writeFileSync(join(output, 'view-' + (j + 1) + '-' + (t === hit ? 'hit' : t) + '.jpg'), img)
      const copies = film && t === hit ? (c.freeze ?? 1) : 1
      for (let i = 0; i < copies; i++) {
        if (film && !ff.stdin.write(img)) await once(ff.stdin, 'drain')
        frame++
      }
    }
  }
  if (film) {
    ff.stdin.end()
    if ((await once(ff, 'close'))[0]) throw Error('ffmpeg')
    writeFileSync(
      join(movies, 'film.json'),
      JSON.stringify(
        { reference, version: version.build, browser: browser.version(), renderer, rate, frame, intervals },
        null,
        2,
      ),
    )
    if (!subset) {
      const first = intervals[shield ? 3 : 1].start,
        end = intervals[shield ? 4 : 3].start
      execFileSync(
        'ffmpeg',
        [
          '-n',
          '-loglevel',
          'error',
          '-i',
          file,
          '-vf',
          'trim=start_frame=' + first + ':end_frame=' + end + ',setpts=PTS-STARTPTS',
          '-an',
          '-c:v',
          'libx264',
          '-preset',
          'fast',
          '-pix_fmt',
          'yuv420p',
          '-crf',
          '14',
          '-movflags',
          '+faststart',
          join(movies, 'hands.mp4'),
        ],
        { windowsHide: true },
      )
    }
    console.log(frame, 'frames', file)
  }
} finally {
  if (ff && !ff.stdin.writableEnded) ff.stdin.end()
  await browser?.close()
  server.close()
}
