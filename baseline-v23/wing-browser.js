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
  await p.fill('#seed', '8')
  await p.selectOption('#preset', 'standard')
  await p.click('#panel .primary')
  for (const [a, b] of [
    [9, 6],
    [6, 9],
  ]) {
    await p.click('#reset')
    await p.selectOption('.red select', String(a))
    await p.selectOption('.blue select', String(b))
    await p.locator('#rates button').nth(3).click()
    await p.click('#play')
    await p.waitForFunction(() => game.battle.result, null, { timeout: 240000 })
    const expected = report(finish(init(8, plans[a], plans[b], formations.standard)))
    assert.deepEqual(await p.evaluate(() => game.report()), expected)
    const result = { a, b, ...expected.result, events: expected.events.length }
    console.log(result)
    results.push(result)
    const team = a === 9 ? 0 : 1
    await p.click('.volleys summary')
    const row = p.locator('.volleys .rideRow').nth(1 + team * 2)
    result.archer = await row.innerText()
    const fire = expected.events.filter(
      (e) => e[1] === 'fire' && expected.units[e[2]].k === 2 && expected.units[e[2]].team === team,
    )
    const hits = expected.events.filter(
      (e) => e[1].startsWith('arrow') && expected.units[e[2]].k === 2 && expected.units[e[2]].team === team,
    )
    assert.deepEqual(
      await row
        .locator('span')
        .allTextContents()
        .then((x) => x.slice(1, 3)),
      [String(fire.length), String(hits.length)],
    )
    if (team === 0) await p.screenshot({ path: 'wing-stats.jpg', quality: 90 })
    await row.locator('button').click()
    assert.equal(await p.evaluate(() => game.battle.tick), 226)
    assert.match(await p.innerText('#note'), /已放箭/)
    result.notes = []
    for (const range of [8, 14]) {
      const option = p
        .locator('#jumps option')
        .filter({ hasText: (team ? '蓝' : '红') + '方弓手 · 控距 ' + range + ' m' })
      await p.selectOption('#jumps', { label: await option.textContent() })
      assert.equal(await p.evaluate(() => game.battle.tick), 441)
      const note = await p.innerText('#note')
      assert(note.includes('控距 ' + range + ' m'))
      result.notes.push(note)
      if (!team && range === 8) {
        await p.waitForTimeout(500)
        await p.screenshot({ path: 'wing-review.jpg', quality: 90 })
      }
    }
    await p.click('#inspect')
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    'wing-browser.json',
    JSON.stringify({ edge: browser.version(), seed: 8, counts: formations.standard, results }, null, 2),
  )
} finally {
  await browser.close()
  server.close()
}
