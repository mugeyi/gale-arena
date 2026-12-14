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
    [7, 1],
    [1, 7],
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
    if (a === 7) {
      await p.click('#replay')
      result.steps = []
      for (const label of ['前次命中', '撤出', '再出动', '回冲命中']) {
        const option = p.locator('#jumps option').filter({ hasText: '红方枪骑 #37 · ' + label })
        const tick = +(await option.getAttribute('value'))
        await p.selectOption('#jumps', { label: await option.textContent() })
        assert.equal(await p.evaluate(() => game.battle.tick), tick)
        assert.equal(await p.inputValue('#member'), '37')
        const note = await p.textContent('#note')
        assert.match(note, /最近敌军/)
        if (label.endsWith('命中')) {
          const run = expected.events.find(
            (e) => e[0] === tick && e[2] === 37 && e[1].startsWith('charge'),
          )[5]
          assert(note.includes('本击助跑 ' + run.toFixed(1)))
        }
        result.steps.push({ tick, label, note })
        await p.waitForTimeout(350)
        await p.screenshot({ path: 'ride-' + tick + '.jpg', quality: 89 })
      }
      assert.deepEqual(
        result.steps.map((s) => s.tick),
        [241, 271, 351, 650],
      )
      await p.click('#inspect')
    }
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    'regroup-browser.json',
    JSON.stringify({ edge: browser.version(), seed: 4, counts: formations.standard, results }, null, 2),
  )
} finally {
  await browser.close()
  server.close()
}
