import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync, renameSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { serve } from './server.js'
import { plans, presets } from './orders.js'
import { init, report } from './sim.js'
import { advance } from './pose-scenes.js'
import { bowDrill } from './bow-scenes.js'
const fps = 60
const out = 'bows-v23/'
const preview = process.argv.includes('--quick')
const shots = [
  {
    title: '受压时收弓',
    caption: '刀盾兵逼近，步弓手换双手大剑，弓骑兵换剑盾。',
    from: 0,
    to: 60,
    rate: 0.5,
    arc: [-0.43, 0.18],
    shift: 0.32,
    elev: 0.162,
    markers: [14, 36, 49, 59],
  },
  {
    title: '第一次还击',
    caption: '先握稳再还击。交接完成前不能发动新攻击。',
    from: 60,
    to: 80,
    rate: 0.25,
    arc: [0.18, -0.2],
    shift: 0.54,
    elev: 0.156,
    markers: [61, 65, 66, 69],
  },
  {
    title: '从持盾侧看第二击',
    caption: '弓骑取盾后获得正面防护，步弓手双手持剑，仍然没有盾。',
    from: 94,
    to: 116,
    rate: 0.25,
    arc: [-0.48, -0.02],
    shift: 0.52,
    elev: 0.177,
    axis: 2,
    markers: [98, 104, 106, 110],
  },
  {
    title: '重新拉开距离',
    caption: '来敌退开，持续净空后收剑回弓。下一箭仍需重新起手。',
    from: 142,
    to: 204,
    rate: 0.5,
    arc: [0.44, -0.23],
    shift: 0.31,
    elev: 0.139,
    axis: 3,
    markers: [156, 168, 177, 186, 192],
  },
  {
    title: '转身骑射',
    caption: '骑兵偏重编制　·　弓骑兵转向时，躯干和双臂共同追随瞄向。',
    from: 211,
    to: 242,
    rate: 0.25,
    id: 45,
    wheel: true,
    mark: 231,
    markers: [219, 222, 228, 231, 237],
  },
  {
    title: '弓骑兵陷入混战',
    caption: '均衡编制　·　14.90 秒换好剑盾，15.15 秒首次格挡，15.70 秒还击。',
    from: 266,
    to: 330,
    rate: 0.5,
    id: 43,
    mark: 314,
    markers: [276, 288, 298, 303, 314],
  },
  {
    title: '弓手守阵',
    caption: '同一场战斗　·　19.25 秒开始换剑，20.80 秒的还击被对方小盾挡住。',
    from: 376,
    to: 435,
    rate: 0.5,
    id: 26,
    mark: 416,
    markers: [385, 394, 404, 412, 416],
  },
].map((s) => ({ ...s, frames: Math.round(((s.to - s.from) * fps) / (20 * s.rate)) }))
const total = shots.reduce((n, s) => n + s.frames, 0)
const sha = (x) => createHash('sha256').update(x).digest('hex')
const stamp = (obj) => sha(JSON.stringify(obj))
const errors = [],
  record = []
const server = serve(0)
await once(server, 'listening')
let browser, encoder
const stills = preview ? 'film-preview' : 'film'
mkdirSync(out + stills, { recursive: true })
const target = out + 'draw-and-return.in-progress.mp4'
try {
  browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.route('**/main.js', (r) => r.fulfill({ path: 'bow-camera.js', contentType: 'text/javascript' }))
  await p.goto('http://127.0.0.1:' + server.address().port)
  await p.waitForFunction(() => !!window.openChapter)
  let done
  if (!preview) {
    encoder = spawn(
      'ffmpeg',
      [
        '-hide_banner',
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
        '16',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        target,
      ],
      { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true },
    )
    done = once(encoder, 'exit')
  }
  let first = 0
  for (const [index, s] of shots.entries()) {
    await p.evaluate((c) => window.openChapter(c), { ...s, index, total: shots.length })
    const inputs =
      s.id == null
        ? [bowDrill(2), bowDrill(4)]
        : [s.wheel ? init(17, plans[2], plans[2], presets.mounted, presets.mounted) : init(17)]
    const checks = [
      0,
      ...s.markers.map((t) => Math.round(((t - s.from) * fps) / (20 * s.rate))),
      s.frames - 1,
    ]
    const evidence = []
    for (const frame of preview ? checks : Array.from({ length: s.frames }, (_, i) => i)) {
      const tick = s.from + (frame * 20 * s.rate) / fps
      const pixels = Buffer.from(
        await p.evaluate((data) => window.filmFrame(data), {
          tick,
          progress: frame / (s.frames - 1),
          frame: first + frame,
          total,
        }),
        'base64',
      )
      if (checks.includes(frame)) {
        const snapshots = await p.evaluate(() => window.proof())
        const hashes = snapshots.map(stamp)
        assert.deepEqual(
          hashes,
          inputs.map((b) => stamp(report(advance(b, tick)))),
        )
        const file = stills + '/' + (index + 1) + '-' + checks.indexOf(frame) + '.jpg'
        evidence.push({ frame, tick, hashes, file, image: sha(pixels) })
        writeFileSync(out + file, pixels)
      }
      if (encoder && !encoder.stdin.write(pixels)) await once(encoder.stdin, 'drain')
    }
    record.push({ ...s, first, evidence })
    first += s.frames
    console.log(index + 1, s.title, first + '/' + total)
  }
  assert.deepEqual(errors, [])
  if (encoder) {
    encoder.stdin.end()
    assert.equal((await done)[0], 0)
    encoder = null
    const [data] = JSON.parse(
      execFileSync(
        'ffprobe',
        [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=width,height,nb_frames,duration,r_frame_rate,codec_name',
          '-of',
          'json',
          target,
        ],
        { encoding: 'utf8', windowsHide: true },
      ),
    ).streams
    assert.deepEqual(
      [data.codec_name, data.width, data.height, +data.nb_frames, data.r_frame_rate],
      ['h264', 1920, 1080, total, '60/1'],
    )
    renameSync(target, out + 'draw-and-return.mp4')
    const checksum = sha(readFileSync(out + 'draw-and-return.mp4'))
    writeFileSync(
      out + 'film.json',
      JSON.stringify({ edge: browser.version(), video: data, checksum, record, errors }, null, 2) + '\n',
    )
    console.log(data, checksum)
  }
} finally {
  encoder?.stdin.destroy()
  if (encoder) encoder.kill()
  await browser?.close()
  server.close()
}
