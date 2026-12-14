// Two independent WebGL worlds, UI, chart and live avatar tracking. This
// measures end-of-RAF intervals without injecting a GPU fence or a screenshot.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { once } from 'node:events'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash } from 'node:crypto'
import { cpus, release, totalmem } from 'node:os'
import assert from 'node:assert/strict'
import { serve } from './server.js'
import { cases } from './wheel-cases.js'
import { createTrack } from './wheel-tape.js'
import { report } from './sim.js'
const folder = 'mounts-v24/wheel/'
const control = process.argv.includes('--compare')
const stem = folder + (control ? 'alternate' : 'dual')
const run = promisify(execFile)
mkdirSync(folder, { recursive: true })
const scene = cases.find((v) => v.slug === 'break')
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const packet = (x) => ({ state: hash(x), events: hash(x.events) })
const tracks = [false, true].map((value) => createTrack(scene, value))
for (const q of tracks) while (!q.advance()) {}
const expected = tracks.map((q) => packet(report(q.b)))
const start = Math.min(...tracks.map((q) => q.b.events.find((e) => e[4] || e[7])[0]))
const end = start + 300
assert(end < Math.min(...tracks.map((q) => q.b.tick)))
const firstLoss = Math.min(...tracks.map((q) => q.b.events.find((e) => e[1] === 'death')[0]))
const alive = tracks.map((q) => q.tape.seek(end - 1).units.filter((u) => u.hp).length)
const host = serve(0)
await once(host, 'listening')
const url = 'http://127.0.0.1:' + host.address().port + '/wheel.html#break'
let browser
const rows = [],
  errors = []
const approx = (x) => +x.toFixed(3)
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length
const files = Object.fromEntries(
  [
    'art.js',
    'world.js',
    'wheel.js',
    'wheel-chart.js',
    'wheel.css',
    'view-motion.js',
    'wheel-tape.js',
    'wheel-frames.js',
  ].map((f) => [f, createHash('sha256').update(readFileSync(f)).digest('hex')]),
)
function summarize(frames, from, until) {
  const xs = frames.filter((r) => r[0] >= from && r[0] < until)
  assert(xs.length > 18 && xs.every((r) => r[3]))
  const times = xs.map((r) => r[1]).sort((a, b) => a - b)
  return {
    from,
    until,
    n: xs.length,
    fps: approx(1000 / mean(times)),
    mean: approx(mean(times)),
    p95: approx(times[Math.ceil(0.95 * xs.length) - 1]),
    avgDraw: approx(mean(xs.map((r) => r[2]))),
    focused: xs.filter((r) => r[4]).length,
  }
}
try {
  browser = await chromium.launch({
    channel: 'msedge',
    headless: false,
    args: [
      '--enable-gpu',
      '--use-angle=d3d11',
      '--disable-backgrounding-occluded-windows',
      '--disable-features=CalculateNativeWinOcclusion',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
    ],
  })
  const hardware = {
    edge: browser.version(),
    windows: release(),
    cpu: cpus()[0].model,
    memory: Math.round(totalmem() / 1048576),
  }
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.addInitScript(() => {
    const next = window.requestAnimationFrame.bind(window)
    let last = 0
    window.framesRun = []
    window.requestAnimationFrame = (callback) => {
      if (callback.name !== 'present') return next(callback)
      return next((t) => {
        const before = performance.now()
        callback(t)
        const end = performance.now()
        if (window.duo?.playing && last)
          framesRun.push([duo.tick, end - last, end - before, +!document.hidden, +document.hasFocus()])
        last = end
      })
    }
  })
  const schedule = control ? [0, 1, 3, 2, 2, 3, 1, 0] : [0, 2, 2, 0]
  const previous = {}
  let baseline = false,
    loaded
  if (control) {
    // Both branches run the very same UI. Swap only the tape implementation.
    // A normal tape has no advanceFrame method and stepView uses sim.step.
    const file = 'wheel-frames.js'
    const code = Buffer.from("export { recording as screenRecording } from './replay.js'\n")
    previous[file] = createHash('sha256').update(code).digest('hex')
    await page.route(new URL(file, url).href, (route) => {
      loaded = baseline ? 'prior' : 'live'
      return route.fulfill({
        contentType: 'text/javascript',
        body: baseline ? code : readFileSync(file),
      })
    })
  }
  for (const entry of schedule) {
    const high = !!(entry & 2)
    baseline = !!(entry & 1)
    loaded = null
    const before = performance.now()
    // A navigation to the same fragment can preserve the previous quality,
    // camera and sample buffer. Use a distinct document for every run.
    await page.goto(url.replace('#break', '?run=' + rows.length + '#break'))
    await page.waitForFunction(() => window.duo?.ready)
    const initMs = approx(performance.now() - before)
    if (control) assert.equal(loaded, baseline ? 'prior' : 'live')
    await page.bringToFront()
    await page.selectOption('#speed', '1')
    if (high) await page.click('#quality')
    const info = await page.evaluate(() => {
      const seek = document.querySelector('#seek')
      seek.value = 0
      seek.dispatchEvent(new Event('input'))
      return {
        pair: duo.cameras,
        quality: document.querySelector('#quality').innerText,
        size: [innerWidth, innerHeight],
        gpu: [...document.querySelectorAll('canvas.view')].map((c) => {
          const gl = c.getContext('webgl2')
          return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
        }),
      }
    })
    assert.deepEqual(info.size, [1920, 1080])
    assert.equal(info.quality, high ? '画质 · 精细' : '画质 · 流畅')
    assert.equal(info.pair.length, 2)
    assert.equal(info.gpu.length, 2)
    assert(info.pair.every((row) => row[1] > 0 && row[2] > 0))
    await page.waitForTimeout(730)
    await page.click('#play')
    const gpu = []
    const poll = async () => {
      try {
        const t = await page.evaluate(() => duo.tick)
        const { stdout } = await run(
          'nvidia-smi.exe',
          [
            '--query-gpu=clocks.current.graphics,power.draw,utilization.gpu,temperature.gpu,memory.used,memory.total',
            '--format=csv,noheader,nounits',
          ],
          { windowsHide: true, timeout: 3000 },
        )
        const [mhz, watt, usage, temperature, vram, total] = stdout.trim().split(',').map(Number)
        gpu.push({ t, mhz, watt, usage, temperature, vram, total })
      } catch (e) {
        console.log(e.message)
      }
    }
    const timer = control ? setInterval(poll, 2300) : null
    try {
      await page.waitForFunction((e) => duo.tick > e, end, { timeout: 90000 })
    } finally {
      clearInterval(timer)
    }
    await page.click('#play')
    const data = await page.evaluate(() => ({
      frames: framesRun,
      state: duo.reports(),
      final: duo.final(),
      id: duo.id,
    }))
    assert.equal(data.id, scene.id)
    assert(data.frames.every((r, i, rows) => (i === 0 ? r[0] < 1 : r[0] >= rows[i - 1][0])))
    assert.deepEqual(data.final.map(packet), expected)
    const tick = data.state[0].tick
    const atStop = data.state.map(packet)
    assert.deepEqual(
      atStop,
      tracks.map((q) => packet(report(q.tape.seek(tick)))),
    )
    const row = {
      cached: !baseline,
      initMs,
      gpu,
      high,
      info,
      tick,
      atStop,
      full: summarize(data.frames, start, firstLoss),
      battle: summarize(data.frames, start, end),
    }
    console.log(
      rows.length,
      row.cached ? 'cached' : 'prior',
      info.quality,
      initMs,
      start,
      firstLoss,
      end,
      alive,
      row.full.fps,
      row.battle.fps,
      row.battle.mean,
      row.battle.p95,
    )
    writeFileSync(stem + '-' + rows.length + '.json', JSON.stringify(data.frames))
    rows.push(row)
    writeFileSync(
      stem + '.json',
      JSON.stringify(
        { scene, hardware, files, previous, expected, start, firstLoss, end, alive, rows, errors },
        null,
        2,
      ) + '\n',
    )
  }
  assert.deepEqual(errors, [])
  console.log('PASS', rows.length, 'paired views at 1x, both state & event hashes')
} finally {
  await browser?.close()
  host.close()
}
