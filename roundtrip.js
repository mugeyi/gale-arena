import { chromium } from 'playwright'
import { serve } from './server.js'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { init, finish } from './sim.js'
import { plans } from './orders.js'
import { archive, restore } from './replay.js'
const server = serve(0)
const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: ['--enable-gpu', '--use-angle=d3d11'],
})
const tmp = mkdtempSync('./.roundtrip-'),
  file = tmp + '/report.json'
try {
  execFileSync(process.execPath, ['league.js', '17', '3', '1', file])
  const data = JSON.parse(readFileSync(file))
  const p = await browser.newPage({ viewport: { width: 1536, height: 864 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.goto('http://127.0.0.1:' + server.address().port)
  await p.click('#settings')
  await p.setInputFiles('#file', file)
  await p.click('#panel .primary')
  await p.waitForSelector('#review:not([hidden]) #scrub', { timeout: 6000 })
  await p.locator('#scrub').evaluate((el) => {
    el.value = 181
    el.dispatchEvent(new Event('input'))
  })
  await p.waitForTimeout(400)
  await p.screenshot({ path: 'tactics.jpg', quality: 92 })
  for (const [role, label] of [
    [2, '射程 21 m'],
    [4, '射程 18 m'],
    [3, '助跑'],
  ]) {
    const index = await p.evaluate(
      (k) => game.battle.groups[0].findIndex((g) => g.ids.some((id) => game.battle.units[id].k === k)),
      role,
    )
    assert(index >= 0)
    await p.locator('#groups0 button').nth(index).click()
    assert((await p.textContent('#note')).includes(label))
    if (role === 2) {
      await p.waitForTimeout(300)
      await p.screenshot({ path: 'range.jpg', quality: 93 })
    }
  }
  assert(await p.locator('#member').isVisible())
  await p.selectOption('#member', { index: 1 })
  await p.selectOption('#jumps', { index: 1 })
  await p.click('#latest')
  assert.equal(await p.evaluate(() => game.battle.tick), data.tick)
  const down = p.waitForEvent('download')
  await p.click('#save')
  let saved = JSON.parse(readFileSync(await (await down).path()))
  assert.deepEqual(saved, data)
  saved.events.pop()
  assert.throws(() => restore(saved), /复算/)
  await p.click('#inspect')
  const previous = archive(finish(init(17, plans[0], plans[2], undefined, undefined, false, true)))
  await p.click('#settings')
  await p.setInputFiles('#file', {
    name: 'v5.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(previous)),
  })
  await p.click('#panel .primary')
  await p.waitForSelector('#review:not([hidden]) #scrub')
  for (const [label, mode] of [
    ['守阵转接敌', 'attack'],
    ['接敌转移动', 'move'],
  ]) {
    const entry = p.locator('#jumps option').filter({ hasText: '红方枪骑' + label })
    const tick = await entry.getAttribute('value')
    await p.selectOption('#jumps', tick)
    assert.equal(await p.evaluate(() => game.battle.tick), +tick)
    const index = await p.evaluate(
      (mode) =>
        game.battle.groups[0].findIndex(
          (g) => g.mode === mode && g.ids.some((id) => game.battle.units[id].k === 3),
        ),
      mode,
    )
    assert(index >= 0)
    await p.locator('#groups0 button').nth(index).click()
    assert((await p.textContent('#note')).includes('盾线'))
    await p.waitForTimeout(350)
    await p.screenshot({ path: mode === 'move' ? 'regroup.jpg' : 'release.jpg', quality: 92 })
    await p.locator('#groups0 button').nth(index).click()
  }
  console.log('PASS cavalry command jumps and line offset')
  assert.deepEqual(errors, [])
  console.log('PASS CLI → browser → archive and reject modified events', data.result)
} finally {
  await browser.close()
  server.close()
  unlinkSync(file)
  rmdirSync(tmp)
}
