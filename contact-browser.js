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
    await p.waitForFunction(() => game.battle.result, null, { timeout: 240000 })
    const expected = report(finish(init(4, plans[a], plans[b], formations.standard)))
    assert.deepEqual(await p.evaluate(() => game.report()), expected)
    const result = { a, b, ...expected.result, events: expected.events.length }
    console.log(result)
    results.push(result)
    assert.match(await p.textContent('#result'), /枪骑受限/)
    if (a === 8) {
      await p.click('#replay')
      const option = p.locator('#jumps option').filter({ hasText: '蓝方枪骑 #87 · 贴身受限' })
      await p.selectOption('#jumps', { label: await option.textContent() })
      assert.equal(await p.evaluate(() => game.battle.tick), 231)
      assert.equal(await p.inputValue('#member'), '87')
      result.note = await p.innerText('#note')
      assert.match(result.note, /贴身受限 基础 −6 · 结算 16/)
      await p.waitForTimeout(500)
      await p.screenshot({ path: 'contact-review.jpg', quality: 91 })
      await p.click('#inspect')
    }
  }
  await p.click('#stay')
  await p.click('#settings')
  await p.setInputFiles('#file', 'rotation-4.json')
  await p.click('#panel .primary')
  await p.waitForFunction(() => game.battle.tick === 0 && !game.battle.tight)
  assert.deepEqual(errors, [])
  writeFileSync(
    'contact-browser.json',
    JSON.stringify({ edge: browser.version(), seed: 4, counts: formations.standard, results }, null, 2),
  )
} finally {
  await browser.close()
  server.close()
}
