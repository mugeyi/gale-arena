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
  await p.fill('#seed', '4')
  await p.selectOption('#preset', 'standard')
  await p.click('#panel .primary')
  for (const [a, b] of [
    [8, 2],
    [2, 8],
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
    if (a === 8) {
      await p.click('#stay')
      await p.click('#settings')
      await p.setInputFiles('#file', 'rotation-4.json')
      await p.click('#panel .primary')
      await p.waitForFunction(() => game.battle.tick === 0 && !game.battle.tight)
      const option = p.locator('#jumps option').filter({ hasText: '红方限额' })
      await p.selectOption('#jumps', { label: await option.textContent() })
      assert.equal(await p.evaluate(() => game.battle.tick), 611)
      assert.equal(await p.inputValue('#member'), '37')
      result.note = await p.textContent('#note')
      assert.match(result.note, /候选 3 \/ 名额 2 · 步兵支援/)
      result.detail = await p.evaluate(() =>
        game.battle.units.filter((u) => !u.team && u.k === 3 && u.hp).map((u) => [u.id, u.cmd.mode]),
      )
      await p.waitForTimeout(500)
      await p.screenshot({ path: 'rotation-review.jpg', quality: 91 })
      await p.click('#inspect')
    }
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    'rotation-browser.json',
    JSON.stringify({ edge: browser.version(), seed: 4, counts: formations.standard, results }, null, 2),
  )
} finally {
  await browser.close()
  server.close()
}
