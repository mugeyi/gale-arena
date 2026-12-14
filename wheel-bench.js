// Alternate A/B order between repeats, using exactly the same loopback game,
// browser, time windows and simulation. Only presentation modules may differ.
import { chromium } from 'playwright'
import { once } from 'node:events'
import { readFileSync, writeFileSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash } from 'node:crypto'
import { cpus, release, totalmem } from 'node:os'
import assert from 'node:assert/strict'
import { serve } from './server.js'
import { init, report, step } from './sim.js'
import { recording } from './replay.js'
const dir = 'mounts-v24/control/'
const read = (f) => readFileSync(dir + f)
const sha = (x) => createHash('sha256').update(x).digest('hex')
const hash = (x) => sha(JSON.stringify(x))
const cli = promisify(execFile)
const ms = (x) => +x.toFixed(3)
const avg = (xs) => xs.reduce((s, v) => s + v, 0) / xs.length
const names = ['index.html', 'world.js', 'art.js', 'main.js', 'cup.css']
const before = process.argv[2] || 'without'
const after = process.argv[3] || 'with'
const key = before + '-' + after
const files = Object.fromEntries(
  [before, after].map((v) => [v, Object.fromEntries(names.map((f) => [f, sha(read(v + '-' + f))]))]),
)
const cpu = () => {
  const list = cpus()
  const busy = list.map((c) => Object.values(c.times).reduce((s, n) => s + n, 0))
  return {
    freq: ms(avg(list.map((c) => c.speed))),
    active: busy.reduce((a, b) => a + b, 0),
    idle: list.reduce((a, c) => a + c.times.idle, 0),
  }
}
let last = cpu()
async function sample(t) {
  const cur = cpu(),
    usage = 100 * (1 - (cur.idle - last.idle) / Math.max(1, cur.active - last.active))
  last = cur
  const out = await cli(
    'nvidia-smi.exe',
    [
      '--query-gpu=clocks.current.graphics,power.draw,utilization.gpu,temperature.gpu,memory.used,memory.total',
      '--format=csv,noheader,nounits',
    ],
    { windowsHide: true, timeout: 3000 },
  )
  const [mhz, watt, gpu, temperature, vram, capacity] = out.stdout.split(',').map(Number)
  return { t, mhz, watt, gpu, temperature, vram, capacity, cpu: ms(usage), freq: cur.freq }
}
function summarize(all, lo, hi) {
  const rows = all.filter((r) => r[0] >= lo && r[0] < hi)
  const n = rows.length,
    times = rows.map((r) => r[1]).sort((x, y) => x - y)
  assert(rows.every((r) => r[4] > 0 && r[5] > 0 && r[6]))
  assert(n > 30)
  return {
    from: lo,
    until: hi,
    n,
    fps: ms(1000 / avg(times)),
    mean: ms(avg(times)),
    p95: ms(times[Math.ceil(n * 0.95) - 1]),
    minAlive: Math.min(...rows.map((r) => r[3])),
    avgDraw: ms(avg(rows.map((r) => r[2]))),
    focused: rows.filter((r) => r[7]).length,
    calls: ms(avg(rows.map((r) => r[4]))),
    triangles: Math.round(avg(rows.map((r) => r[5]))),
  }
}
const host = serve(0)
await once(host, 'listening')
const origin = 'http://127.0.0.1:' + host.address().port + '/'
const b = init(17),
  tape = recording(b)
while (!b.result) {
  step(b)
  tape.save(b)
}
const first = b.events.find((e) => e[4] || e[7])[0]
const death = b.events.find((e) => e[1] === 'death')[0]
assert.deepEqual([first, death], [220, 286])
const errors = []
let browser
const rows = []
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
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  let target, seen
  await page.route(origin + '**', (route) => {
    const name = route.request().url().slice(origin.length) || 'index.html'
    if (!names.includes(name)) return route.continue()
    seen.add(name)
    const type = name.endsWith('.html')
      ? 'text/html'
      : name.endsWith('.js')
        ? 'text/javascript'
        : 'text/css'
    return route.fulfill({ body: read(target + '-' + name), contentType: type + ';charset=utf-8' })
  })
  const hardware = {
    edge: browser.version(),
    windows: release(),
    cpu: cpus()[0].model,
    memory: Math.round(totalmem() / 1048576),
  }
  for (const [variant, high] of [
    [before, true],
    [after, true],
    [after, false],
    [before, false],
    [after, true],
    [before, true],
    [before, false],
    [after, false],
  ]) {
    target = variant
    seen = new Set()
    await page.goto(origin)
    await page.waitForFunction(() => window.game)
    await page.bringToFront()
    assert.equal(seen.size, names.length)
    if (!high) await page.click('#quality')
    const info = await page.evaluate(() => {
      const gl = game.view.renderer.getContext()
      return {
        gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
        duo: !!document.querySelector('#duo'),
        quality: document.querySelector('#quality').innerText,
      }
    })
    assert.deepEqual([info.width, info.height], [1920, 1080])
    if (before === 'without') assert.equal(info.duo, target !== before)
    await page.waitForTimeout(850)
    const gpu = []
    const collect = async () => {
      try {
        const t = await page.evaluate(() => game.battle.tick)
        gpu.push(await sample(t))
      } catch (err) {
        console.log('sensor unavailable', err.message)
      }
    }
    await collect()
    await page.evaluate(() => {
      const view = game.view,
        draw = view.draw
      window.framesRun = []
      let last = performance.now()
      view.draw = (...args) => {
        const b = args[0],
          start = performance.now()
        draw(...args)
        const now = performance.now()
        if (b.tick >= 220 && b.tick < 520) {
          const obj = view.renderer.info.render
          framesRun.push([
            b.tick,
            now - last,
            now - start,
            b.units.filter((u) => u.hp).length,
            obj.calls,
            obj.triangles,
            +!document.hidden,
            +document.hasFocus(),
          ])
        }
        last = now
      }
    })
    await page.click('#play')
    const timer = setInterval(collect, 2300)
    try {
      await page.waitForFunction(() => game.battle.tick >= 520, null, { timeout: 100000 })
    } finally {
      clearInterval(timer)
    }
    await page.click('#play')
    const data = await page.evaluate(() => ({ frames: framesRun, state: game.report() }))
    const tick = data.state.tick
    const { frames } = data
    const node = report(tape.seek(tick))
    assert.equal(hash(data.state), hash(node))
    const record = {
      variant,
      high,
      info,
      tick,
      end: hash(node),
      events: hash(node.events),
      gpu,
      full: summarize(frames, first, death),
      battle: summarize(frames, first, first + 300),
    }
    assert.equal(record.full.minAlive, 100)
    const index = rows.length
    console.log(
      index,
      target,
      info.quality,
      record.full.fps,
      record.battle.fps,
      record.battle.mean,
      record.battle.p95,
      gpu.length,
    )
    rows.push(record)
    writeFileSync(dir + key + '-' + index + '.json', JSON.stringify(frames))
    writeFileSync(dir + key + '.json', JSON.stringify({ hardware, files, rows, errors }, null, 2) + '\n')
  }
  assert.deepEqual(errors, [])
  console.log('PASS', key, rows.length, 'matched 1080p battles through 15s of live contact')
} finally {
  await browser?.close()
  host.close()
}
