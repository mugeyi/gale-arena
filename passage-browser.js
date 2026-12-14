import { chromium } from 'playwright'
import { once } from 'node:events'
import { serve } from './server.js'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const node = JSON.parse(readFileSync('passage-results.json'))
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const server = serve(0)
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({
    channel: 'msedge',
    args: ['--enable-gpu', '--use-angle=d3d11'],
  })
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } })
  const errors = [],
    verified = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('http://127.0.0.1:' + server.address().port + '/passage.html')
  await page.waitForFunction(() => !!window.passageSnapshot)
  const at = async (t) => {
    await page.locator('#time').evaluate((el, t) => {
      el.value = t
      el.dispatchEvent(new Event('input'))
    }, t)
  }
  async function check(t, team = 'red') {
    const pair = await page.evaluate(() => window.passageSnapshot())
    for (const [i, { state, stats }] of pair.entries()) {
      const id = team + (i ? 'After' : 'Before')
      const snap = { state: hash(state), events: hash(state.events), count: state.events.length }
      assert.equal(state.tick, t)
      assert.deepEqual(snap, node.primary[id].snapshots[t], id + ' ' + t)
      assert.deepEqual(stats, node.primary[id].stats)
      verified.push({ id, t, ...snap })
    }
  }
  await check(391)
  await page.screenshot({ path: 'passage-join.jpg', quality: 90 })
  await page.click('#back')
  await check(390)
  await page.click('#next')
  await page.click('#play')
  await page.waitForFunction(() => Number(document.querySelector('#time').value) > 406)
  await page.click('#play')
  assert.equal(await page.innerText('#play'), '播放')
  for (const t of [422, 439, 448, 468]) {
    await page.locator('#jumps button[value="' + t + '"]').click()
    await check(t)
    if (t === 448) await page.screenshot({ path: 'passage-compare.jpg', quality: 90 })
  }
  await page.click('#closeup')
  await at(480)
  await check(480)
  await page.click('#reset')
  await page.selectOption('#speed', '2')
  await page.click('#play')
  await page.waitForFunction(() => document.querySelector('#play').textContent === '从头播放')
  await check(600)
  assert.deepEqual(await page.locator('.total').allTextContents(), ['194 人步', '49 人步'])
  assert.deepEqual(await page.locator('.missing').allTextContents(), ['2 人', '0 人'])
  await at(370)
  await check(370)
  await page.selectOption('#team', { index: 1 })
  for (const t of [370, 390, 391, 422, 439, 448, 468, 480, 600]) {
    await at(t)
    await check(t, 'blue')
  }
  await page.selectOption('#team', { index: 0 })
  for (const [index, seed] of [
    [1, 8681],
    [2, 19319],
  ]) {
    await page.selectOption('#scenario', { index })
    await at(600)
    const states = await page.evaluate(() => window.passageSnapshot())
    const ref = node.results.find((r) => r.seed === seed && r.slopes === (index === 1))
    for (const [i, { state }] of states.entries()) {
      const id = i ? 'after' : 'before'
      const digest = hash(state)
      assert.equal(digest, ref[id].state600)
      verified.push({ id, t: 600, seed, state: digest })
    }
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    'passage-web.json',
    JSON.stringify({ edge: browser.version(), verified }, null, 2) + '\n',
  )
  console.log('PASS Edge and Node', verified.length, 'reports incl. ordered events')
} finally {
  await browser?.close()
  server.close()
}
