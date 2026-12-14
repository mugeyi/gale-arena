import { chromium } from 'playwright'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync, renameSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { serve } from './server.js'
import { plans } from './orders.js'
import { init, report } from './sim.js'
import { advance } from './pose-scenes.js'
import { mountDrill } from './mount-scenes.js'
const fps = 60
const out = 'mounts-v24/'
const preview = process.argv.includes('--quick')
const shots = [
  {
    title: '从起步到持平',
    caption: '同一名枪骑兵。1.65 秒时长枪完全放平，距离对方阵线还有 12.44 米。',
    name: 'unseat',
    from: 4,
    to: 58,
    rate: 0.5,
    arc: [-0.37, 0.26],
    eye: 6.2,
    lift: 1.18,
    shift: 0.86,
    markers: [22, 28, 33, 40, 51, 57],
  },
  {
    title: '失马后，手里的装备会留下',
    caption: '两段交锋按失马时刻对齐。左侧仍持长枪，右侧已换好剑盾。两人都在 1.50 秒后起身。',
    name: 'unseat',
    pair: 'sidearm',
    delay: 66,
    from: 58,
    to: 117,
    rate: 0.5,
    arc: [0.44, -0.15],
    eye: 5.65,
    lift: 1.62,
    shift: 0.29,
    markers: [65, 67, 73, 78, 88, 97, 103, 108, 114],
  },
  {
    title: '弓骑兵步行回弓',
    caption: '弓骑兵起身时仍持剑盾。双方距离拉开后，他重新取下骑弓。',
    name: 'groundbow',
    from: 120,
    to: 232,
    rate: 0.5,
    arc: [-0.42, 0.27],
    eye: 5.51,
    lift: 1.37,
    shift: 0.15,
    markers: [135, 136, 147, 158, 166, 184, 193, 206, 219, 227],
  },
  {
    title: '骑手与坐骑各自结算',
    caption: '左侧主帅失马后仍可继续战斗。右侧弓骑兵先阵亡，坐骑独自离场。',
    name: 'commander',
    pair: 'loose',
    delay: -43,
    from: 125,
    to: 184,
    rate: 0.5,
    arc: [0.36, -0.21],
    eye: 5.95,
    lift: 1.71,
    shift: 0.18,
    markers: [137, 139, 150, 161, 169, 175, 182],
  },
  {
    title: '苍羽 #86　冲锋之后',
    caption: '9.30 秒接敌，9.40 秒失马。冲击时仍在高速移动，这次起身需要 1.90 秒。',
    id: 86,
    other: 9,
    from: 145,
    to: 243,
    rate: 0.5,
    markers: [173, 186, 188, 198, 211, 226, 237],
  },
  {
    title: '赤旌 #38　交接中断',
    caption: '换剑还没完成就失去坐骑。起身后仍持长枪，接到步行编组的命令。',
    id: 38,
    other: 1,
    from: 744,
    to: 811,
    rate: 0.5,
    markers: [754, 762, 763, 772, 783, 793, 801],
  },
  {
    title: '赤旌 #43　同一名弓骑兵',
    caption: '38.55 秒失马后首次步射。40.20 秒换好剑盾，41 秒的还击被对手格挡。',
    id: 43,
    other: 1,
    from: 709,
    to: 824,
    rate: 0.5,
    markers: [728, 739, 748, 758, 771, 782, 793, 804, 820],
  },
  {
    title: '苍羽 #99　主帅的最后三秒',
    caption: '44.80 秒失马，46.30 秒重新站起，46.60 秒还击。46.70 秒主帅阵亡，对局结束。',
    id: 99,
    other: 9,
    from: 871,
    to: 946,
    rate: 0.5,
    markers: [895, 896, 907, 919, 926, 932, 934],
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
const target = out + 'ride-and-rejoin.in-progress.mp4'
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
  await p.route('**/main.js', (r) =>
    r.fulfill({ path: 'mount-film-view.js', contentType: 'text/javascript' }),
  )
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
        ? [mountDrill(s.name), ...(s.pair ? [mountDrill(s.pair)] : [])]
        : [init(17, plans[0], plans[s.other])]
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
          inputs.map((b, i) => stamp(report(advance(b, tick + (i ? s.delay : 0))))),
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
    renameSync(target, out + 'ride-and-rejoin.mp4')
    const checksum = sha(readFileSync(out + 'ride-and-rejoin.mp4'))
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
