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
  await p.fill('#seed', '17')
  await p.selectOption('#preset', 'standard')
  await p.click('#panel .primary')
  for (const [a, b] of [
    [5, 2],
    [2, 5],
  ]) {
    await p.click('#reset')
    await p.selectOption('.red select', String(a))
    await p.selectOption('.blue select', String(b))
    await p.locator('#rates button').nth(3).click()
    await p.click('#play')
    await p.waitForFunction(() => game.battle.result, null, { timeout: 90000 })
    const expected = report(finish(init(17, plans[a], plans[b], formations.standard)))
    assert.deepEqual(await p.evaluate(() => game.report()), expected)
    const result = { a, b, ...expected.result, events: expected.events.length }
    console.log(result)
    results.push(result)
    if (a === 5) {
      await p.click('#replay')
      const option = p.locator('#jumps option').filter({ hasText: '红方枪兵补位' })
      const tick = await option.getAttribute('value')
      assert.equal(+tick, 561)
      await p.selectOption('#jumps', { label: await option.textContent() })
      assert.match(await p.textContent('#note'), /最近步兵/)
      assert.equal(await p.evaluate(() => game.battle.tick), 561)
      await p.waitForTimeout(500)
      await p.screenshot({ path: 'local-review.jpg', quality: 92 })
      await p.click('#inspect')
    }
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    'local-browser.json',
    JSON.stringify({ edge: browser.version(), seed: 17, counts: formations.standard, results }, null, 2),
  )
} finally {
  await browser.close()
  server.close()
}
