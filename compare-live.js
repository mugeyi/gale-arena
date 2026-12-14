// End-to-end check of the actual launch URL. Use an isolated Edge profile.
// Run npm.cmd start first. No browser state or results are injected.
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { sampleInput, prepareComparison } from './compare-setup.js'
import { playExample } from './wheel-cases.js'
import { report, finish, hz } from './sim.js'

const root = 'http://127.0.0.1:5173/'
const dir = 'mounts-v24/compare/'
const route = 'kit-ridge',
  camp = 1
const expected = JSON.parse(readFileSync(dir + 'kit-web.json')).rows.find((q) => q.slug === route)
const hash = (s) => createHash('sha256').update(JSON.stringify(s)).digest('hex')
const stamp = (s) => ({ state: hash(s), events: hash(s.events), count: s.events.length })
const setup = await prepareComparison({ ...sampleInput(route), camp })
const test = playExample(setup, true)
const t0 = hash(report(test))
const target = report(finish(test))
const errors = [],
  requests = new Set()
const browser = await chromium.launch({
  channel: 'msedge',
  args: ['--enable-gpu', '--use-angle=d3d11'],
})
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  ctx.setDefaultTimeout(90000)
  ctx.on('page', (page) => page.on('pageerror', (e) => errors.push(e.message)))
  ctx.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  ctx.on('request', (r) => {
    if (r.url().startsWith(root)) requests.add(r.url().slice(root.length))
    else if (!r.url().startsWith('blob:' + root) && !r.url().startsWith('data:'))
      errors.push(r.url())
  })
  const home = await ctx.newPage()
  await home.goto(root)
  await home.waitForFunction(() => window.game)
  const [p] = await Promise.all([ctx.waitForEvent('page'), home.click('#duo')])
  await p.waitForFunction(() => window.duo?.ready && duo.slug === 'break')
  await home.close()
  await p.click('#edit')
  await p.selectOption('#resetSetup', route)
  await p.click('#comparison [type=submit]:enabled')
  await p.waitForFunction(() => duo.ready && duo.slug === 'compare')
  const first = expected.camps[0].gear
  assert.equal(await p.evaluate(() => duo.id), expected.camps[0].who)
  await p.click('#moments button[data-tick="' + first + '"]')
  await p.click('#flip')
  await p.waitForFunction(() => duo.ready && duo.camp === 1)
  const [subject, position] = await p.evaluate(() => [duo.id, duo.tick])
  assert.deepEqual([subject, position], [expected.camps[camp].who, first])
  const final = (await p.evaluate(() => duo.final())).map(stamp)
  assert.deepEqual(final, expected.camps[camp].final)
  assert.deepEqual(final[1], stamp(target))
  await p.screenshot({ path: dir + 'local-5173.jpg', quality: 93 })
  await p.click('#try')
  await p.waitForFunction(() => window.game)
  assert.equal(hash(await p.evaluate(() => game.report())), t0)
  await p.click('#settings')
  await p.click('#swapTeams')
  await p.click('#cancel')
  assert.equal(hash(await p.evaluate(() => game.report())), t0)
  await p.locator('#rates').getByRole('button', { name: '4×', exact: true }).click()
  await p.click('#play')
  await p.waitForFunction(() => game.battle.result, null, { timeout: 120000 })
  const played = await p.evaluate(() => game.report())
  assert.deepEqual(stamp(played), final[1])
  assert.equal(await p.locator('#phase').isVisible(), false)
  assert.equal(await p.textContent('#result > small'), '战后统计 · 坡地行军 · 种子 9817')
  await p.screenshot({ path: dir + 'local-5173-result.jpg', quality: 93 })
  await p.click('#replay')
  const replay = await p.evaluate(() => [
    game.battle.tick,
    document.querySelector('#review').hidden,
  ])
  assert.deepEqual(replay, [played.tick - 5 * hz, false])
  assert(await p.locator('#phase').isVisible())
  assert.deepEqual(errors, [])
  const record = {
    edge: browser.version(),
    root,
    route,
    camp,
    subject,
    first,
    t0,
    final,
    result: played.result,
    replay,
    requests: [...requests].sort(),
    errors,
  }
  writeFileSync(dir + 'live.json', JSON.stringify(record, null, 2) + '\n')
  console.log('PASS', root, route, subject, first, record.result, final[1], replay)
} finally {
  await browser.close()
}
