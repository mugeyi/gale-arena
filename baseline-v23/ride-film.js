import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync, renameSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { serve } from './server.js'
import { queueReplays } from './ride-compare.js'
import { chapters, practice } from './ride-scenes.js'
import { init, report } from './sim.js'
import { advance } from './pose-scenes.js'
import * as prior from './baseline-v21/pose-scenes.js'
import { report as oldReport } from './baseline-v21/sim.js'
const quick = process.argv.includes('--proof'),
  fps = 60
const hash = (obj) => createHash('sha256').update(JSON.stringify(obj)).digest('hex')
const out = 'ride-v22/'
mkdirSync(out, { recursive: true })
const shots = [
  {
    name: 'charge',
    compare: true,
    title: '42 米起跑 · 同时出发',
    from: 0,
    to: 125,
    speed: 1,
    camera: [0.49, 0, 1.08, 1.83, 0.53, 7.84],
  },
  {
    name: 'charge',
    title: '直线加速',
    from: 10,
    to: 56,
    speed: 0.5,
    camera: [0.63, 0, 1.12, 1.94, 0.45, 7.4],
    note: '速度稳定后逐渐放平，握点随手一起移动',
  },
  {
    name: 'wheel',
    title: '转向再加速',
    from: 48,
    to: 116,
    speed: 0.75,
    camera: [0, 0, 4.9, 1.89, 2.12, 7.24],
    note: '急转时收起，重新跑稳后再次放平',
  },
  {
    name: 'horse',
    title: '持盾接敌',
    from: 23,
    to: 66,
    speed: 0.5,
    camera: [0.73, 0, 1.23, 1.84, 2.78, -6.47],
    note: '左臂小盾朝前，接触时结算冲击',
  },
  {
    name: 'halt',
    title: '受阻换剑',
    from: 56,
    to: 122,
    speed: 0.5,
    camera: [0.27, 0, 1.74, 1.83, -2.75, 6.55],
    note: '靠近并持续受阻，交接耗时 0.90 秒',
  },
  {
    name: 'return',
    title: '脱离回枪',
    from: 102,
    to: 158,
    speed: 0.5,
    camera: [0.31, 0, 1.02, 1.87, 0.08, 7.12],
    note: '空间恢复后收剑回枪，再次积累助跑距离',
  },
  {
    name: 'battle',
    group: true,
    id: 86,
    title: '赤旌与苍羽 · 百人交锋',
    from: 159,
    to: 278,
    speed: 1,
    camera: [0, 0, 4.13, 1.42, -3.66, 7.21],
    note: '均衡编制 · 铁壁推进 对 双翼奔袭 · 种子 17',
  },
  {
    name: 'queue',
    queue: true,
    group: true,
    compare: true,
    id: 87,
    title: '蓝方 #87 · 同一处受阻后的选择',
    from: 134,
    to: 246,
    speed: 1,
    camera: [-5.3, -21.65, 15.3, 1.1, 0, 7.1],
  },
]
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
const server = serve(0),
  errors = [],
  record = []
let encoder
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.route('**/baseline-v21/*.js', (r) =>
    r.fulfill({
      path: 'baseline-v21/' + new URL(r.request().url()).pathname.split('/').at(-1),
      contentType: 'text/javascript',
    }),
  )
  await page.route('**/ride-v22/experiments/pre-lane/*.js', (r) =>
    r.fulfill({
      path: 'ride-v22/experiments/pre-lane/' + new URL(r.request().url()).pathname.split('/').at(-1),
      contentType: 'text/javascript',
    }),
  )
  await page.route('**/main.js', (r) =>
    r.fulfill({ path: 'ride-camera.js', contentType: 'text/javascript' }),
  )
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.waitForFunction(() => !!window.startTake)
  const target = out + 'ride-comparison.in-progress.mp4'
  if (!quick) {
    encoder = spawn(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-vcodec',
        'mjpeg',
        '-i',
        'pipe:0',
        '-an',
        '-c:v',
        'libx264',
        '-threads',
        '5',
        '-preset',
        'fast',
        '-crf',
        '17',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        target,
      ],
      { stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true },
    )
  }
  let total = 0
  for (const [index, s] of shots.entries()) {
    const scene = chapters.find((c) => c.name === s.name),
      queue = s.queue ? queueReplays() : null,
      b = queue ? queue.current : s.group ? init(17) : practice(scene),
      a = queue ? queue.old : s.compare ? prior.duel(scene) : null
    const frames = Math.round(((s.to - s.from) * fps) / (20 * s.speed))
    const checks = queue
      ? [0, 45, 258, frames - 1]
      : [0, Math.round(frames * 0.37), Math.round(frames * 0.62), frames - 1]
    const checkpoint = { ...s, firstFrame: total, frames, checks: [] }
    await page.evaluate((data) => window.startTake(data), { ...s, index, total: shots.length })
    for (const i of quick ? checks : Array.from({ length: frames }, (_, i) => i)) {
      const progress = i / (frames - 1),
        tick = s.from + (i * 20 * s.speed) / fps
      const pixels = Buffer.from(
        await page.evaluate((input) => window.frameAt(input), { tick, progress }),
        'base64',
      )
      if (checks.includes(i)) {
        if (queue) queue.at(tick)
        else {
          advance(b, tick)
          if (a) prior.advance(a, tick)
        }
        const state = await page.evaluate(() => window.checkpoint())
        const hashes = state.map(hash)
        assert.deepEqual(hashes, [
          hash(report(b)),
          ...(a ? [hash(queue ? report(a) : oldReport(a))] : []),
        ])
        checkpoint.checks.push({ tick, hashes })
        if (queue && tick === queue.origin) assert.deepEqual(hashes[0], hashes[1])
        if (quick || i === checks[queue ? 2 : 1])
          writeFileSync(out + 'film-' + (index + 1) + '-' + checks.indexOf(i) + '.jpg', pixels)
      }
      if (encoder && !encoder.stdin.write(pixels)) await once(encoder.stdin, 'drain')
    }
    total += frames
    record.push(checkpoint)
    console.log('take', index + 1, s.name, frames, 'verified', checks.length)
  }
  if (encoder) {
    const done = once(encoder, 'close')
    encoder.stdin.end()
    const [status] = await done
    assert.equal(status, 0)
    const video = JSON.parse(
      execFileSync(
        'ffprobe',
        [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=width,height,nb_frames,duration,r_frame_rate',
          '-of',
          'json',
          target,
        ],
        { windowsHide: true },
      ),
    ).streams[0]
    assert.equal(+video.nb_frames, total)
    assert.equal(video.width, 1600)
    assert.equal(video.height, 900)
    assert.deepEqual(errors, [])
    renameSync(target, out + 'ride-comparison.mp4')
    writeFileSync(out + 'film.json', JSON.stringify({ video, record, errors }, null, 2) + '\n')
    console.log(video)
  }
  assert.deepEqual(errors, [])
} finally {
  if (encoder?.exitCode === null) encoder.kill()
  await browser.close()
  server.close()
}
