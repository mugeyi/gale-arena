// Exercise the distributed event file with the same import path as players.
import { chromium } from 'playwright'
import { serve } from './server.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const server = process.argv.includes('--live') ? null : serve(0)
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
const errors = [],
  results = []
const dir = 'bows-v23/',
  file = 'ride-v22/initiative-cup.json'
const event = JSON.parse(readFileSync(file))
try {
  const p = await browser.newPage({ viewport: { width: 1600, height: 940 } })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.goto('http://127.0.0.1:' + (server?.address().port ?? 5173))
  await p.click('#arena')
  await p.setInputFiles('#cupFile', file)
  await p.waitForFunction(
    () =>
      document.querySelector('#ranks tbody tr') ||
      document.querySelector('#notice').dataset.error === 'true',
    null,
    { timeout: 420000 },
  )
  const notice = await p.textContent('#notice')
  assert.match(notice, /全部换边/)
  const [download] = await Promise.all([p.waitForEvent('download'), p.click('#saveCup')])
  assert.deepEqual(JSON.parse(readFileSync(await download.path())), event)
  for (const i of [0, 2]) {
    await p.selectOption('#who', String(i))
    await p.selectOption('#against', '1')
    for (const field of ['standard', 'mounted']) {
      await p.selectOption('#fieldFilter', field)
      await p.selectOption('#outcome', 'win')
      const wins = await p.locator('#matches tbody tr').count()
      await p.selectOption('#outcome', 'loss')
      const losses = await p.locator('#matches tbody tr').count()
      await p.selectOption('#outcome', 'all')
      assert.equal(await p.locator('#matches tbody tr').count(), 6)
      const row = { who: i, field, wins, losses }
      const pair = event.rows.filter(
        (r) => r.i === Math.min(i, 1) && r.j === Math.max(i, 1) && r.field === field,
      )
      assert.equal(pair.length, 6)
      const score = pair.filter((x) => x.winner === (i === 2 ? 1 : 0)).length
      assert.equal(wins, score)
      assert.equal(wins, field === 'standard' ? 6 : i === 0 ? 2 : 0)
      assert.equal(wins + losses, 6)
      results.push(row)
      console.log(row)
      if (i === 2) {
        await p.locator('#metrics').scrollIntoViewIfNeeded()
        await p.screenshot({ path: dir + 'initiative-' + field + '.jpg', quality: 92 })
      }
    }
  }
  const row = event.rows[Number(await p.locator('#matches tbody td').first().innerText()) - 1]
  await p.locator('#matches tbody tr button').first().click()
  await p.waitForSelector('#cup', { state: 'hidden', timeout: 60000 })
  await p.click('#latest')
  const hash = createHash('sha256')
    .update(JSON.stringify(await p.evaluate(() => game.report())))
    .digest('hex')
  assert.equal(hash, row.hashes[1].state)
  assert.deepEqual(errors, [])
  writeFileSync(
    dir + 'initiative-browser.json',
    JSON.stringify({ notice, edge: browser.version(), results, hash, errors }, null, 2) + '\n',
  )
} finally {
  await browser.close()
  server?.close()
}
