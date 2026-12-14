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
  await p.selectOption('#slopes', '1')
  for (const [key, counts] of [
    ['line', [14, 12, 18, 3, 2]],
    ['mixed', [14, 12, 14, 5, 4]],
  ]) {
    await p.selectOption('#preset', key)
    for (const side of [0, 1])
      for (const [k, n] of counts.entries()) assert.equal(await p.inputValue('#u' + side + k), String(n))
  }
  await p.fill('#seed', '901')
  await p.selectOption('#preset', 'standard')
  await p.click('#panel .primary')
  for (const [a, b] of [
    [11, 0],
    [0, 11],
  ]) {
    await p.click('#reset')
    await p.selectOption('.red select', String(a))
    await p.selectOption('.blue select', String(b))
    await p.locator('#rates button').nth(3).click()
    await p.click('#play')
    if (!a) {
      await p.waitForFunction(() => game.battle.tick > 45)
      await p.keyboard.press('Space')
      const t = await p.evaluate(() => game.battle.tick)
      await p.waitForTimeout(400)
      assert.equal(await p.evaluate(() => game.battle.tick), t)
      await p.click('#quality')
      await p.locator('#rates button').nth(2).click()
      await p.click('#play')
      await p.waitForFunction(() => game.battle.tick > 120)
      await p.locator('#rates button').nth(3).click()
    }
    await p.waitForFunction(() => game.battle.result, null, { timeout: 240000 })
    const expected = report(
      finish(init(901, plans[a], plans[b], formations.standard, undefined, false, false, true, true, true)),
    )
    assert.deepEqual(await p.evaluate(() => game.report()), expected)
    const result = { a, b, ...expected.result, events: expected.events.length }
    console.log(result)
    results.push(result)
    const team = a === 11 ? 0 : 1
    await p.click('#replay')
    result.notes = []
    for (const stage of ['接令', '盾线受击']) {
      const option = p
        .locator('#jumps option')
        .filter({ hasText: (team ? '蓝' : '红') + '方审势合阵 · ' + stage })
      await p.selectOption('#jumps', { label: await option.textContent() })
      const tick = await p.evaluate(() => game.battle.tick)
      if (stage === '接令') assert.equal(tick, 111)
      const note = await p.innerText('#note')
      assert.match(note, /敌盾列 .*前出骑兵 .*近枪盾兵/)
      result.notes.push({ tick, note })
      if (!team && stage === '盾线受击') {
        await p.waitForTimeout(400)
        await p.screenshot({ path: 'm1-review.jpg', quality: 90 })
      }
    }
    if (!team) {
      await p.keyboard.press('h')
      for (const [id, t] of [
        [36, 188],
        [36, 225],
        [70, 322],
        [70, 327],
        [70, 332],
      ]) {
        await p.evaluate(
          ([id, t]) => {
            const el = document.querySelector('#scrub')
            el.value = t
            el.dispatchEvent(new Event('input'))
            const u = game.battle.units[id],
              v = game.view
            v.draw(game.battle, t)
            v.focus(u)
          },
          [id, t],
        )
        await p.waitForTimeout(300)
        await p.screenshot({
          path: 'action-' + t + '.jpg',
          quality: 90,
          clip: { x: 255, y: 90, width: 1410, height: 900 },
        })
      }
      await p.keyboard.press('h')
    }
    await p.click('#inspect')
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    'm1-browser.json',
    JSON.stringify({ edge: browser.version(), seed: 901, counts: formations.standard, results }, null, 2),
  )
} finally {
  await browser.close()
  server.close()
}
