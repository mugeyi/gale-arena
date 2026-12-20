// Real 1x playback through the shipping file input, controls, renderer and clock.
// Only the final disposable page is permitted to load the research (4x) ceiling.
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { serve } from '../server.js'
import { sources } from '../source-inputs.js'
import { folder, loader, record, hash, stats, sample, system } from './lab.mjs'
import { fork, raise } from './performance.mjs'
import { environment } from '../strategy/session.js'

const dir = folder('watch'),
  rows = [],
  errors = []
console.log(dir)
const server = serve(0)
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--enable-gpu', '--use-angle=d3d11'],
  })
  for (const [capacity, n] of [
    [null, 16],
    ['expanded', 16],
    ['expanded', 32],
    ['expanded', 64],
  ]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 940 } })
    const experimental = n === 64
    const load = experimental ? fork(join(dir, 'trial'), 'plan-limits.js', raise) : loader('.')
    if (experimental)
      await page.route('**/plan-limits.js', (r) =>
        r.fulfill({
          contentType: 'text/javascript',
          body: raise(readFileSync('plan-limits.js', 'utf8')),
        }),
      )
    page.on('pageerror', (e) => errors.push(e.stack))
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url())
    })
    const { compile } = await load('strategy/compiler.js')
    const src = sample('match', n)
    if (capacity) src.planner.capacity = capacity
    const { plan, info } = await compile(src)
    await page.goto('http://127.0.0.1:' + server.address().port + '/')
    await page.waitForFunction(() => !!window.game)
    await page.click('#settings')
    await page.waitForSelector('#panel #identity1:not(:empty)')
    for (const i of [0, 1]) {
      await page.selectOption('#fileTeam', String(i))
      await page.setInputFiles('#file', {
        name: 'team.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(plan)),
      })
      await page.waitForFunction(
        (i) => document.querySelector('#bill' + i).textContent.includes('多轮竞标'),
        i,
      )
    }
    await page.fill('#seed', '17')
    await page.selectOption('#slopes', '1')
    await page.click('#panel .primary')
    await page.locator('#panel').waitFor({ state: 'hidden' })
    const result = await page.evaluate(async () => {
      const frames = []
      const play = document.querySelector('#play')
      play.click()
      await new Promise((resolve) => {
        let last
        function frame() {
          const now = performance.now()
          if (game.battle.tick >= 20) {
            if (last !== undefined) frames.push(now - last)
            last = now
          }
          if (game.battle.tick >= 120) resolve()
          else requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      })
      play.click()
      return {
        ticks: game.battle.tick,
        frames,
        state: game.report(),
        quality: document.querySelector('#quality').textContent,
      }
    })
    const { startBattle, step, report } = await load('sim.js')
    const b = startBattle(17, plan, plan, undefined, undefined, true)
    while (b.tick < result.ticks) step(b)
    assert.equal(hash(result.state), hash(report(b)))
    assert.deepEqual(errors, [])
    const { frames } = result
    const row = {
      n,
      capacity,
      experimental,
      info,
      quality: result.quality,
      ticks: b.tick,
      state: hash(result.state),
      ms: stats(frames),
      fps: Number(((frames.length * 1000) / frames.reduce((a, b) => a + b, 0)).toFixed(1)),
      over50: frames.filter((t) => t > 50).length,
      over100: frames.filter((t) => t > 100).length,
    }
    rows.push(row)
    console.log(n, capacity, row.fps, row.ms, row.over50, row.over100)
    await page.close()
  }
  record(join(dir, 'results.json'), {
    ...system,
    env: environment(),
    browser: browser.version(),
    inputs: sources(['main.js', 'server.js']),
    rows,
    errors,
  })
} finally {
  await browser?.close()
  server.close()
}
