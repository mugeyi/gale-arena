import { returns as riderReturns } from './returns.js'
import { chromium } from 'playwright'
import { serve } from './server.js'
import { plans, formations } from './orders.js'
import { init, finish, report } from './sim.js'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const server = serve(0)
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
try {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  const errors = [],
    results = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto('http://127.0.0.1:' + server.address().port)
  await p.click('#settings')
  await p.fill('#seed', '4')
  await p.selectOption('#preset', 'standard')
  const early = JSON.parse(readFileSync('early.json'))
  const number = plans.push(early) - 1
  await p.setInputFiles('#file', 'early.json')
  await p.click('#panel .primary')
  await p.waitForFunction(() => !document.querySelector('#panel').open)
  for (const [a, b] of [
    [number, 2],
    [2, number],
  ]) {
    await p.click('#reset')
    await p.selectOption('.red select', String(a))
    await p.selectOption('.blue select', String(b))
    await p.locator('#rates button').nth(3).click()
    await p.click('#play')
    await p.waitForFunction(() => game.battle.result, null, { timeout: 180000 })
    const expected = report(finish(init(4, plans[a], plans[b], formations.standard)))
    assert.deepEqual(await p.evaluate(() => game.report()), expected)
    const result = { a, b, ...expected.result, events: expected.events.length }
    console.log(result)
    results.push(result)
    const ride = riderReturns(expected).find((r) => r.team === (a === number ? 0 : 1) && r.first)
    assert(ride)
    const id = ride.id
    await p.click('.returns summary')
    const row = p.locator('.rideRow').filter({ hasText: '#' + id })
    result.detail = await row.innerText()
    assert(result.detail.includes((ride.first / 20).toFixed(2) + 's'))
    assert(result.detail.endsWith(String(ride.damage)))
    await p.screenshot({ path: 'return-current-' + id + '.jpg', quality: 91 })
    await row
      .locator('button')
      .nth(a === number ? 1 : 0)
      .click()
    assert.equal(await p.evaluate(() => game.battle.tick), a === number ? ride.first : ride.start)
    assert.equal(await p.inputValue('#member'), String(id))
    if (a === number) {
      await p.click('#inspect')
    }
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    'return-current-browser.json',
    JSON.stringify({ edge: browser.version(), seed: 4, counts: formations.standard, results }, null, 2),
  )
} finally {
  await browser.close()
  server.close()
}
