import { chromium } from 'playwright'
import { serve } from './server.js'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { tournament, format, api, rules } from './arena.js'
import { createHash } from 'node:crypto'
const server = serve(0),
  browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
const read = (f) => JSON.parse(readFileSync(f))
const errors = []
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  p.on('pageerror', (e) => {
    console.log(e.message)
    errors.push(e.message)
  })
  await p.goto('http://127.0.0.1:' + server.address().port)
  await p.click('#arena')
  await p.screenshot({ path: 'ride-v22/cup-entry.jpg', quality: 90 })
  await p.fill('#seeds', '17,17')
  await p.click('#startCup')
  const notice = async (pattern, timeout = 15000) => {
    await p.waitForFunction(
      (re) =>
        new RegExp(re).test(document.querySelector('#notice').textContent) ||
        document.querySelector('#notice').dataset.error === 'true',
      pattern,
      { timeout },
    )
    assert.match(await p.textContent('#notice'), new RegExp(pattern))
  }
  await notice('互异')
  await p.fill('#seeds', '17')
  await p.click('#startCup')
  await p.click('#stopCup')
  await notice('已停止')
  await p.setInputFiles('#planFiles', ['ride-plan.json', 'trend.json'])
  await notice('驰援短接')
  await p.locator('#entrants input').nth(11).uncheck()
  await p.check('#slopeCup')
  await p.click('#startCup')
  await notice('全部换边', 120000)
  const [download] = await Promise.all([p.waitForEvent('download'), p.click('#saveCup')])
  const data = read(await download.path())
  const expected = await tournament({
    format,
    api,
    rules,
    entries: [0, 1, read('ride-plan.json')],
    fields: ['standard'],
    seeds: [17],
    slopes: true,
  })
  assert.deepEqual(data, expected)
  console.log('slope tournament', data.rows.length)
  assert.match(await p.textContent('#context'), /当前规则/)
  await p.selectOption('#who', '1')
  const sample = data.rows.find((r) => r.j === 1 && r.sides[1].kits.first)
  assert(sample)
  const first = sample.sides[1].kits.first
  await p.click('#cupRide')
  await p.waitForSelector('#cup', { state: 'hidden', timeout: 30000 })
  assert.equal(await p.evaluate(() => game.battle.tick), first.tick)
  assert.equal(+(await p.inputValue('#member')), first.id % 50)
  assert.match(await p.textContent('#note'), /剑盾/)
  await p.screenshot({ path: 'ride-v22/cup-ride.jpg', quality: 91 })
  await p.click('#arena')
  const corrupt = structuredClone(data)
  corrupt.table[0].points++
  await p.setInputFiles('#cupFile', {
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(corrupt)),
  })
  await notice('不一致', 90000)
  await p.setInputFiles('#cupFile', 'cup-results.json')
  await p.waitForFunction(() => document.querySelector('#notice').dataset.error === 'false')
  await notice('全部换边', 360000)
  assert.match(await p.textContent('#context'), /历史规则/)
  assert.equal(await p.locator('#cupRide').count(), 0)
  const demo = read('cup-results.json')
  assert.equal(await p.locator('#ranks tbody tr').count(), 4)
  await p.selectOption('#fieldFilter', 'mixed')
  assert.equal(await p.inputValue('#seeds'), '1201,1202,1203')
  assert.equal(await p.isChecked('#slopeCup'), false)
  assert.equal(await p.textContent('#estimate'), '4 队 · 72 场')
  await p.click('#cup summary')
  await p.locator('#matrix tbody tr').nth(2).locator('button').nth(2).click()
  assert.equal(await p.inputValue('#who'), '2')
  assert.equal(await p.inputValue('#against'), '3')
  await p.click('#cup summary')
  await p.selectOption('#outcome', 'loss')
  assert.equal(await p.locator('#matches tbody tr').count(), 3)
  await p.screenshot({ path: 'ride-v22/cup-dashboard.jpg', quality: 92 })
  const index = Number(await p.locator('#matches tbody td').first().innerText()) - 1
  const row = demo.rows[index]
  for (const side of [0, 1]) {
    await p.locator('#matches tbody tr').first().locator('button').nth(side).click()
    await p.waitForSelector('#cup', { state: 'hidden', timeout: 30000 })
    await p.click('#latest')
    const actual = await p.evaluate(() => game.report())
    assert.equal(
      createHash('sha256').update(JSON.stringify(actual)).digest('hex'),
      row.hashes[side].state,
    )
    console.log('replay', side, actual.tick, actual.events.length)
    await p.click('#arena')
  }
  await p.locator('#matches tbody tr').first().locator('button').nth(2).click()
  await p.waitForSelector('#cup', { state: 'hidden', timeout: 30000 })
  assert.equal(await p.evaluate(() => game.battle.tick), row.sides[0].first)
  await p.screenshot({ path: 'ride-v22/cup-review.jpg', quality: 90 })
  assert.deepEqual(errors, [])
  writeFileSync(
    'ride-v22/cup-browser.json',
    JSON.stringify(
      {
        edge: browser.version(),
        slopeGroups: data.rows.length,
        rider: first.id % 50,
        tick: first.tick,
        verifiedGroups: demo.rows.length,
        index: index + 1,
        hashes: row.hashes,
        errors,
      },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
  server.close()
}
