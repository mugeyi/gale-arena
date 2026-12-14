import { chromium } from 'playwright'
import { serve } from './server.js'
import { plans, formations } from './orders.js'
import { init, finish, report } from './sim.js'
import { writeFileSync } from 'node:fs'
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
  for (const [key, counts] of Object.entries(formations)) {
    await p.selectOption('#preset', key)
    for (let i of [0, 1])
      for (let j = 0; j < 5; j++) assert.equal(await p.inputValue('#u' + i + j), String(counts[j]))
  }
  await p.fill('#u00', '3')
  assert.equal(await p.inputValue('#preset'), '')
  await p.fill('#seed', '41')
  await p.selectOption('#preset', 'mounted')
  await p.screenshot({ path: 'presets.jpg', quality: 92 })
  await p.click('#panel .primary')
  for (const [a, b] of [
    [4, 2],
    [2, 4],
  ]) {
    await p.click('#reset')
    await p.selectOption('.red select', String(a))
    await p.selectOption('.blue select', String(b))
    await p.locator('#rates button').nth(3).click()
    await p.click('#play')
    await p.waitForFunction(() => game.battle.result, null, { timeout: 90000 })
    const expected = report(finish(init(41, plans[a], plans[b], formations.mounted)))
    assert.deepEqual(await p.evaluate(() => game.report()), expected)
    const result = { a, b, ...expected.result, events: expected.events.length }
    console.log(result)
    results.push(result)
    if (a === 4) {
      await p.click('#replay')
      const option = p.locator('#jumps option').filter({ hasText: '红方枪骑 #38 再次冲锋命中' })
      const tick = await option.getAttribute('value')
      assert.equal(+tick, 762)
      await p.selectOption('#jumps', tick)
      assert.equal(await p.evaluate(() => game.battle.tick), 762)
      await p.waitForTimeout(500)
      await p.screenshot({ path: 'second-charge.jpg', quality: 92 })
      await p.click('#inspect')
    }
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    'reserve-browser.json',
    JSON.stringify({ edge: browser.version(), seed: 41, counts: formations.mounted, results }, null, 2),
  )
} finally {
  await browser.close()
  server.close()
}


