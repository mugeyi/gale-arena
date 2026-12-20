import { chromium } from 'playwright'
import { serve } from './server.js'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { finish, init, report } from './sim.js'
import { execFileSync } from 'node:child_process'

const headed = process.argv.includes('--headed')
const native = process.argv.includes('--1600p')
const baseline = process.argv.includes('--baseline')
const world = baseline
  ? execFileSync('git', ['show', '03153af6fb601a507cfa52fcfb03683e993cb2d0:world.js'])
  : readFileSync('world.js')
const out = '.work/pass-' + Date.now()
mkdirSync(out, { recursive: true })
console.log(out)
const hash = (data) => createHash('sha256').update(data).digest('hex')
// Test replay reconstruction without depending on the browser frame schedule.
async function checkTracks() {
  const { weatherState } = await import('./pass-green.js')
  const { stepView, seekView } = await import('./view-motion.js')
  const { recording } = await import('./replay.js')
  const live = init(17),
    tape = recording(live),
    weather = weatherState()
  const sample = (b, high = true) => {
    weather.draw(b, b.tick, high)
    return hash(weather.tracks.value.image.data)
  }
  const empty = sample(live),
    expected = new Map()
  while (live.tick < 340) {
    stepView(live)
    tape.save(live)
    if ([60, 85, 220, 340].includes(live.tick)) {
      const field = sample(live)
      assert.notEqual(field, empty)
      assert.equal(sample(live), field)
      assert.equal(sample(live, false), empty)
      assert.equal(sample(live), field)
      expected.set(live.tick, field)
    }
  }
  for (const [tick, digest] of [...expected].reverse()) assert.equal(sample(seekView(tape, tick)), digest)
  assert.equal(sample(seekView(tape, 0)), empty)
  return Object.fromEntries(expected)
}
const tracks = world.includes('pass-green.js') ? await checkTracks() : undefined
const server = serve(0)
try {
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: !headed,
    args: ['--enable-gpu', '--use-angle=d3d11', '--disable-features=CalculateNativeWinOcclusion'],
  })
  try {
    const page = await browser.newPage({
      viewport: native ? { width: 2560, height: 1600 } : { width: 1920, height: 1200 },
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    const root = 'http://127.0.0.1:' + server.address().port
    await page.route(root + '/world.js', (route) =>
      route.fulfill({ contentType: 'text/javascript', body: world }),
    )
    const load = async () => {
      await page.goto(root)
      await page.waitForFunction(() => !!window.game)
      await page.evaluate(() => {
        if (game.battle.seed !== 17) throw Error('seed')
      })
    }
    await load()
    const gpu = await page.evaluate(() => {
      const gl = game.view.renderer.getContext()
      return [
        gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
        gl.drawingBufferWidth,
        gl.drawingBufferHeight,
      ]
    })
    console.log(gpu)
    const data = {
      gpu,
      headed,
      baseline,
      edge: browser.version(),
      node: process.version,
      files: {},
      tracks,
      shots: [],
      errors,
    }
    for (const f of [
      'sim.js',
      'terrain.js',
      'world.js',
      'art.js',
      'motion.js',
      'contact-pose.js',
      'view-motion.js',
      'pass-check.mjs',
      'pass-material.js',
      'pass-ridge.js',
      'pass-green.js',
    ]) {
      if (f.startsWith('pass-') && f.endsWith('.js') && !world.includes(f)) continue
      data.files[f] = hash(f === 'world.js' ? world : readFileSync(f))
    }
    const save = () => writeFileSync(out + '/run.json', JSON.stringify(data, null, 2))
    const shot = async (name, tick, eye, aim, unit) => {
      const spec = { name, tick, eye, aim, unit }
      const image = await page.evaluate(async ({ tick, eye, aim, unit }) => {
        const { stepView: step } = await import('./view-motion.js')
        const { battle: b, view: v } = game
        while (b.tick < tick && !b.result) step(b)
        if (eye) {
          v.free()
          v.camera.position.set(...eye)
          v.controls.target.set(...aim)
        }
        if (unit !== undefined) v.focus(b.units[unit], b.units)
        v.draw(b, tick)
        return v.renderer.domElement.toDataURL('image/jpeg', 0.95).split(',')[1]
      }, spec)
      writeFileSync(out + '/' + name + '.jpg', Buffer.from(image, 'base64'))
      data.shots.push(spec)
      save()
    }
    await shot('wide', 0)
    await shot('grove', 0, [51, 4.2, 0], [81, 7, -5])
    await shot('verge', 0, [4, 1.13, 2], [6, 1, -7])
    await shot('border', 0, [16, 5.5, -41], [29, 7.5, -57])
    await shot('ridge', 0, [26, 6, 5], [62, 13, -4])
    await shot('arches', 0, [-6, 10, -39], [-19, 14, -64])
    await shot('tower', 0, [-42, 9, -41], [-53, 12, -56])
    await shot('gate', 0, [2, 7, -8], [-5, 13, -61])
    await shot('sky', 0, [1, 1.3, 2], [12, 4, -7])
    await shot('road', 0, [2.9, 1.65, 6], [0, 1.22, -5])
    await shot('valley', 0, [-10, 4, 16], [4, 3, -36])
    await shot('charge', 60, [-47, 3.8, 16], [-41, 2.5, 9])
    await shot('riders', 85, null, null, 36)
    await shot('battle', 340, [5, 5.2, 15], [0, 1, 0])
    await shot('overview', 340, [0, 38, 66], [0, 1, 0])
    await page.evaluate(() => game.view.quality(false))
    await shot('low', 340, [0, 38, 66], [0, 1, 0])
    console.log(errors.slice(0, 2))
    assert.deepEqual(errors, [])
    if (!process.argv.includes('--shots')) {
      await load()
      await page.evaluate(() => {
        const v = game.view,
          draw = v.draw
        let last = performance.now()
        window.rows = []
        v.draw = (...args) => {
          draw(...args)
          const now = performance.now(),
            { calls, triangles } = v.renderer.info.render
          const b = game.battle
          if (b.tick >= 220 && b.tick < 520)
            rows.push([b.tick, now - last, calls, triangles, b.units.filter((u) => u.hp).length])
          last = now
        }
      })
      await page.click('#play')
      if (process.argv.includes('--gpu')) {
        data.cardSamples = []
        for (const tick of [220, 245, 270, 360, 480]) {
          await page.waitForFunction((t) => game.battle.tick >= t, tick)
          data.cardSamples.push([
            tick,
            execFileSync(
              'nvidia-smi',
              ['--query-gpu=utilization.gpu,memory.used,power.draw', '--format=csv,noheader'],
              { encoding: 'utf8', windowsHide: true },
            ).trim(),
          ])
        }
      }
      await page.waitForFunction(() => game.battle.tick >= 520, null, {
        timeout: 90000,
      })
      const rows = await page.evaluate(() => window.rows)
      assert.ok(rows.some((r) => r[0] < 286) && rows.filter((r) => r[0] < 286).every((r) => r[4] === 100))
      writeFileSync(out + '/frames.json', JSON.stringify(rows))
      for (const [name, frames] of [
        ['full', rows.filter((r) => r[0] < 286)],
        ['combat', rows],
      ]) {
        const times = frames.map((r) => r[1]).sort((a, b) => a - b)
        data[name] = {
          n: times.length,
          fps: (1000 * times.length) / times.reduce((a, b) => a + b),
          p95: times[Math.ceil(0.95 * times.length) - 1],
          p99: times[Math.ceil(0.99 * times.length) - 1],
          over60Budget: times.filter((t) => t > 1000 / 60).length,
          first: frames[0],
        }
        console.log(name, data[name])
      }
      await page.evaluate(async () => {
        const { finish } = await import('./sim.js')
        finish(game.battle)
      })
      data.report = hash(JSON.stringify(await page.evaluate(() => game.report())))
      save()
      assert.equal(data.report, hash(JSON.stringify(report(finish(init(17))))))
      assert.deepEqual(errors, [])
    }
  } finally {
    await browser.close()
  }
} finally {
  server.close()
}
