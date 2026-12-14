import { chromium } from 'playwright'
import { serve } from './server.js'
import { restore } from './replay.js'
import { report } from './sim.js'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const file = process.argv.includes('--v21') ? 'poses-v21/review' : 'motion-review'
const server = serve(0),
  browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto('http://127.0.0.1:' + server.address().port)
  await p.click('#settings')
  await p.setInputFiles('#file', 'trend-901.json')
  await p.click('#panel .primary')
  await p.waitForSelector('#scrub')
  const seek = async (t) =>
    p.locator('#scrub').evaluate((el, t) => {
      el.value = t
      el.dispatchEvent(new Event('input'))
    }, t)
  const { b, tape } = restore(JSON.parse(readFileSync('trend-901.json')))
  await seek(321)
  await p.getByText('0.25×', { exact: true }).click()
  await p.evaluate(() => {
    const draw = game.view.draw
    window.timeline = []
    game.view.draw = (...args) => {
      draw(...args)
      timeline.push([performance.now(), args[1]])
    }
  })
  await p.click('#play')
  await p.waitForFunction(() => game.battle.tick >= 330)
  await p.keyboard.press('Space')
  const stopped = await p.evaluate(() => timeline.at(-1)[1])
  await p.waitForTimeout(400)
  const samples = await p.evaluate(() => timeline)
  assert.equal(samples.at(-1)[1], stopped)
  const start = samples.find((r) => r[1] > 321.1),
    finish = samples.find((r) => r[1] >= 328.5)
  const rate = ((finish[1] - start[1]) * 1000) / (finish[0] - start[0])
  assert(Math.abs(rate - 5) < 0.55)
  await p.screenshot({ path: file + '.jpg', quality: 90 })
  for (const tick of [327, 225, 327, 435, 254]) {
    await seek(tick)
    assert.deepEqual(await p.evaluate(() => game.report()), report(tape.seek(tick)))
  }
  await seek(b.tick - 20)
  await p.getByText('4×', { exact: true }).click()
  await p.click('#play')
  await p.waitForFunction(() => !!game.battle.result)
  assert.deepEqual(await p.evaluate(() => game.report()), report(b))
  assert.deepEqual(errors, [])
  const result = { rate, stopped, final: b.tick, events: b.events.length, edge: browser.version() }
  writeFileSync(file + '.json', JSON.stringify(result, null, 2))
  console.log(result)
} finally {
  await browser.close()
  server.close()
}
