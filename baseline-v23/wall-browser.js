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
  await p.fill('#seed', '801')
  await p.selectOption('#preset', 'standard')
  await p.click('#panel .primary')
  for (const [a, b] of [
    [10, 0],
    [0, 10],
  ]) {
    await p.click('#reset')
    await p.selectOption('.red select', String(a))
    await p.selectOption('.blue select', String(b))
    await p.locator('#rates button').nth(3).click()
    await p.click('#play')
    await p.waitForFunction(() => game.battle.result, null, { timeout: 240000 })
    const expected = report(finish(init(801, plans[a], plans[b], formations.standard)))
    assert.deepEqual(await p.evaluate(() => game.report()), expected)
    const result = { a, b, ...expected.result, events: expected.events.length }
    console.log(result)
    results.push(result)
    const team = a === 10 ? 0 : 1
    await p.click('#replay')
    result.notes = []
    for (const stage of ['接令', '盾线受击']) {
      const option = p
        .locator('#jumps option')
        .filter({ hasText: (team ? '蓝' : '红') + '方盾枪合阵 · ' + stage })
      await p.selectOption('#jumps', { label: await option.textContent() })
      const tick = await p.evaluate(() => game.battle.tick)
      if (stage === '接令') assert.equal(tick, 91)
      const note = await p.innerText('#note')
      assert.match(note, /敌盾列 .*前出骑兵 .*近枪盾兵/)
      result.notes.push({ tick, note })
      if (!team && stage === '盾线受击') {
        await p.waitForTimeout(400)
        await p.screenshot({ path: 'paired-review.jpg', quality: 90 })
      }
    }
    await p.click('#inspect')
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    'wall-browser.json',
    JSON.stringify({ edge: browser.version(), seed: 801, counts: formations.standard, results }, null, 2),
  )
} finally {
  await browser.close()
  server.close()
}
