// Test the production pages over the loopback server, with real file inputs.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { serve } from './server.js'
import { startBattle, step, report } from './sim.js'
import { archive } from './replay.js'
import { searchSource } from './strategy/searches.js'
import { compile } from './strategy/compiler.js'
import { tournament } from './arena.js'
import { examples } from './passage-trial.js'
import { sources } from './source-inputs.js'
import { evidence, hash, read } from './combat-acceptance/evidence.mjs'

mkdirSync('.experiments', { recursive: true })
const save = evidence('browser-only', {
  sources: sources(['main.js', 'match-worker.js', 'skin-worker.js', 'pose-worker.js', 'cup-worker.js', 'moves.js', 'passage-view.js', 'server.js']),
})
const upload = (file) => ({
  name: 'sample.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(file)),
})
const server = serve(0)
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port + '/'
const errors = [],
  checks = []
let browser, page
async function record(name, data) {
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  )
  assert.deepEqual(errors, [])
  const image = save(name + '.png', await page.screenshot())
  checks.push({ name, data, image })
  console.log('PASS', name, data)
}
try {
  for (const route of [
    'classic.js',
    'mount-contact.js',
    'history/v1/classic.js',
    'history/isolated.mjs',
    'mounts-v24/kit/sim.js',
    'combat-lab/trial/rules.js',
  ]) {
    assert.equal((await fetch(base + route)).status, 404, route)
  }
  browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--enable-gpu', '--use-angle=d3d11'],
  })
  page = await browser.newPage({ viewport: { width: 1440, height: 940 }, acceptDownloads: true })
  page.setDefaultTimeout(60000)
  page.on('pageerror', (e) => errors.push(e.stack))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  await page.goto(base)
  await page.waitForFunction(() => !!window.game)
  const state = () => page.evaluate(() => game.report())
  const b = startBattle(17)
  const initial = hash(report(b))
  assert.equal(hash(await state()), initial)
  assert.match(await page.textContent('#phase'), /战斗 V2/)
  await page.click('#settings')
  await page.waitForSelector('#panel #identity1:not(:empty)')
  const coordinated = await compile(read('strategy/coordination.source.json'))
  await page.setInputFiles('#file', upload(coordinated.plan))
  await page.waitForFunction(() =>
    document.querySelector('#bill0').textContent.includes('错锋互援'),
  )
  await page.click('.plan-bill summary')
  assert.match(await page.textContent('#bill0'), /协同表 1 张/)
  assert.equal(
    await page.locator('#bill0 meter').getAttribute('value'),
    String(coordinated.info.cost),
  )
  await record('coordination-bill', coordinated.info)
  await page.click('.plan-bill summary')
  const search = await compile(read('strategy/search.source.json'))
  const sourceBytes = upload(search.plan)
  await page.setInputFiles('#file', {
    ...sourceBytes,
    buffer: Buffer.concat([
      sourceBytes.buffer,
      Buffer.alloc(524288 - sourceBytes.buffer.length, 32),
    ]),
  })
  await page.waitForFunction(() =>
    document.querySelector('#bill0').textContent.includes('巡隙合击'),
  )
  await page.click('.plan-bill summary')
  const plannerBill = await page.textContent('#bill0')
  assert.match(plannerBill, /309 格数组 · 自主选令/)
  assert.match(plannerBill, /单兵 · 1 格记忆 · 1 个局部变量/)
  assert.equal(await page.locator('#bill0 meter').getAttribute('max'), '1048576')
  assert.equal(await page.locator('#bill0 meter').getAttribute('value'), String(search.info.cost))
  await record('planner-bill', plannerBill)
  await page.click('.plan-bill summary')
  await page.setInputFiles('#file', {
    ...sourceBytes,
    buffer: Buffer.concat([
      sourceBytes.buffer,
      Buffer.alloc(524289 - sourceBytes.buffer.length, 32),
    ]),
  })
  await page.waitForFunction(() => document.querySelector('#err').textContent.includes('512 KiB'))
  assert(await page.isDisabled('#panel .primary'))
  const src30 = searchSource('match', 32)
  src30.planner.capacity = 'expanded'
  const extra = await compile(src30)
  const expansion = upload(extra.plan)
  const padded = (size) => ({
    ...expansion,
    buffer: Buffer.concat([expansion.buffer, Buffer.alloc(size - expansion.buffer.length, 32)]),
  })
  await page.setInputFiles('#file', padded(2097152))
  await page.waitForFunction(() =>
    document.querySelector('#bill0').textContent.includes('扩容算法'),
  )
  await page.click('.plan-bill summary')
  assert.equal(await page.locator('#bill0 meter').getAttribute('max'), '2097152')
  assert.equal(await page.locator('#bill0 meter').getAttribute('value'), String(extra.info.cost))
  await record('expanded-bill', await page.textContent('#bill0'))
  await page.click('.plan-bill summary')
  await page.setInputFiles('#file', padded(2097153))
  await page.waitForFunction(() => document.querySelector('#err').textContent.includes('2 MiB'))
  assert(await page.isDisabled('#panel .primary'))
  const relief = await compile(read('strategy/relief.source.json'))
  await page.setInputFiles('#file', upload(relief.plan))
  await page.waitForFunction(() =>
    document.querySelector('#bill0').textContent.includes('前哨接应'),
  )
  await page.click('.plan-bill summary')
  const tacticalBill = await page.textContent('#bill0')
  assert.match(tacticalBill, /单兵 · 2 次赋值 · 2 格记忆/)
  assert.equal(await page.locator('#bill0 meter').getAttribute('value'), String(relief.info.cost))
  await record('tactical-bill', tacticalBill)
  await page.click('.plan-bill summary')
  const example = await compile(read('strategy/flank.source.json'))
  const bytes = upload(example.plan)
  await page.setInputFiles('#file', {
    ...bytes,
    buffer: Buffer.concat([bytes.buffer, Buffer.alloc(131072 - bytes.buffer.length, 32)]),
  })
  await page.waitForFunction(() =>
    document.querySelector('#bill0').textContent.includes('三路策应'),
  )
  await page.click('.plan-bill summary')
  const text = await page.textContent('#bill0')
  assert.match(text, /28,712/)
  assert.match(text, /8 条规则/)
  assert.equal(await page.locator('#bill0 meter').getAttribute('max'), '262144')
  await record('author-bill', text)
  await page.click('.plan-bill summary')
  await page.setInputFiles('#file', {
    ...bytes,
    buffer: Buffer.concat([bytes.buffer, Buffer.alloc(131073 - bytes.buffer.length, 32)]),
  })
  await page.waitForFunction(() => document.querySelector('#err').textContent.includes('128 KiB'))
  assert(await page.isDisabled('#panel .primary'))
  await page.setInputFiles('#file', 'mounts-v24/replay-17.json')
  await page.waitForFunction(() => document.querySelector('#err').textContent.includes('历史战报'))
  assert(await page.isDisabled('#panel .primary'))
  assert.equal(hash(await state()), initial)
  await record('reject-old-report', await page.textContent('#err'))

  const extended = startBattle(17, example.plan)
  while (extended.tick < 12) step(extended)
  await page.setInputFiles('#file', upload(archive(extended)))
  await page.waitForFunction(
    () => document.querySelector('#panel .primary').textContent === '复算战报',
  )
  await page.click('#panel .primary')
  await page.locator('#panel').waitFor({ state: 'hidden' })
  await page.click('#latest')
  assert.equal(hash(await state()), hash(report(extended)))
  await record('restore-v12', hash(report(extended)))
  await page.click('#settings')
  await page.waitForSelector('#panel #identity1:not(:empty)')
  const programmed = startBattle(17, search.plan)
  while (programmed.tick < 120) step(programmed)
  const file14 = archive(programmed)
  assert.equal(file14.version, 14)
  await page.setInputFiles('#file', upload(file14))
  await page.waitForFunction(
    () => document.querySelector('#panel .primary').textContent === '复算战报',
  )
  await page.click('#panel .primary')
  await page.locator('#panel').waitFor({ state: 'hidden' })
  await page.click('#latest')
  assert.equal(hash(await state()), hash(report(programmed)))
  await page.click('#next')
  step(programmed)
  assert.equal(hash(await state()), hash(report(programmed)))
  await record('continue-v14', hash(report(programmed)))
  await page.click('#settings')
  await page.waitForSelector('#panel #identity1:not(:empty)')
  const team = startBattle(17, coordinated.plan)
  while (team.tick < 120) step(team)
  const file15 = archive(team)
  assert.equal(file15.version, 15)
  await page.setInputFiles('#file', upload(file15))
  await page.waitForFunction(
    () => document.querySelector('#panel .primary').textContent === '复算战报',
  )
  await page.click('#panel .primary')
  await page.locator('#panel').waitFor({ state: 'hidden' })
  await page.click('#latest')
  assert.equal(hash(await state()), hash(report(team)))
  await page.click('#next')
  step(team)
  assert.equal(hash(await state()), hash(report(team)))
  await record('continue-v15', hash(report(team)))
  await page.click('#settings')
  await page.waitForSelector('#panel #identity1:not(:empty)')
  const enlarged = startBattle(17, extra.plan)
  while (enlarged.tick < 120) step(enlarged)
  const file16 = archive(enlarged)
  assert.equal(file16.version, 16)
  await page.setInputFiles('#file', upload(file16))
  await page.waitForFunction(
    () => document.querySelector('#panel .primary').textContent === '复算战报',
  )
  await page.click('#panel .primary')
  await page.locator('#panel').waitFor({ state: 'hidden' })
  await page.click('#latest')
  assert.equal(hash(await state()), hash(report(enlarged)))
  await page.click('#next')
  step(enlarged)
  assert.equal(hash(await state()), hash(report(enlarged)))
  await record('continue-v16', hash(report(enlarged)))
  await page.click('#settings')
  await page.waitForSelector('#panel #identity1:not(:empty)')
  const adaptive = await compile(read('strategy/feedback.source.json'))
  const feedback = startBattle(17, adaptive.plan)
  while (feedback.tick < 610) step(feedback)
  const file17 = archive(feedback)
  assert.equal(file17.version, 17)
  await page.setInputFiles('#file', upload(file17))
  await page.waitForFunction(
    () => document.querySelector('#panel .primary').textContent === '复算战报',
  )
  await page.click('#panel .primary')
  await page.locator('#panel').waitFor({ state: 'hidden' })
  await page.click('#latest')
  assert.equal(hash(await state()), hash(report(feedback)))
  await page.click('#next')
  step(feedback)
  assert.equal(hash(await state()), hash(report(feedback)))
  await record('continue-v17', hash(report(feedback)))
  await page.click('#settings')
  await page.waitForSelector('#panel #identity1:not(:empty)')
  const tactical = startBattle(17, relief.plan)
  while (tactical.tick < 120) step(tactical)
  const checkpoint = archive(tactical)
  assert.equal(checkpoint.version, 13)
  await page.setInputFiles('#file', upload(checkpoint))
  await page.waitForFunction(
    () => document.querySelector('#panel .primary').textContent === '复算战报',
  )
  await page.click('#panel .primary')
  await page.locator('#panel').waitFor({ state: 'hidden' })
  await page.click('#latest')
  assert.equal(hash(await state()), hash(report(tactical)))
  await page.click('#next')
  step(tactical)
  assert.equal(hash(await state()), hash(report(tactical)))
  await record('continue-v13', hash(report(tactical)))
  await page.click('#settings')
  await page.waitForSelector('#panel #identity1:not(:empty)')
  while (b.tick < 475) step(b)
  await page.setInputFiles('#file', upload(archive(b)))
  await page.waitForFunction(
    () => document.querySelector('#panel .primary').textContent === '复算战报',
  )
  await page.click('#panel .primary')
  await page.locator('#panel').waitFor({ state: 'hidden' })
  await page.click('#latest')
  assert.equal(hash(await state()), hash(report(b)))
  await page.click('#next')
  step(b)
  assert.equal(hash(await state()), hash(report(b)))
  const download = page.waitForEvent('download')
  await page.click('#save')
  assert.deepEqual(read(await (await download).path()), archive(b))
  await record('continue-476', hash(report(b)))
  await page.click('#reset')
  assert.equal(hash(await state()), initial)
  if (await page.isVisible('#review')) await page.click('#inspect')
  await page.locator('#rates').getByRole('button', { name: '4×', exact: true }).click()
  await page.click('#play')
  while (!b.result) step(b)
  await page.waitForFunction(() => !!game.battle.result, null, { timeout: 240000 })
  assert.equal(hash(await state()), hash(report(b)))
  await page.waitForSelector('#stay')
  await record('end-2153', b.result)
  await page.click('#stay')
  await page.click('#inspect')
  const final = page.waitForEvent('download')
  await page.click('#save')
  assert.deepEqual(read(await (await final).path()), archive(b))
  await page.click('#reset')
  await page.click('#arena')
  await page.setInputFiles('#cupFile', 'mounts-v24/sample.json')
  await page.waitForFunction(() =>
    document.querySelector('#notice').textContent.includes('历史赛事'),
  )
  await record('reject-old-cup', await page.textContent('#notice'))
  const cup = await tournament(read('cup-v2.json'))
  await page.setInputFiles('#cupFile', upload(cup))
  await page.waitForFunction(() =>
    document.querySelector('#notice').textContent.includes('全部换边'),
  )
  assert(await page.isEnabled('#saveCup'))
  await record('verify-cup', hash(cup))
  const contest = await tournament({ ...read('cup-v2.json'), entries: [coordinated.plan, 1] })
  await page.setInputFiles('#cupFile', upload(contest))
  await page.waitForFunction(
    () =>
      document.querySelector('#notice').textContent.includes('全部换边') &&
      document.querySelector('#entrants').textContent.includes('错锋互援') &&
      !document.querySelector('#setup').disabled,
  )
  assert(await page.isEnabled('#saveCup'))
  await record('verify-coordination-cup', hash(contest))

  await page.goto(base + 'moves.html#groundbow')
  await page.click('#impact')
  await page.waitForFunction(() => document.querySelector('#event').textContent === '步射')
  await record('groundbow', await page.textContent('#chapter'))
  await page.goto(base + '#unseat')
  await page.waitForFunction(
    () => window.game?.battle.tick > 0 && !document.querySelector('#review').hidden,
  )
  const preview = await state()
  assert.deepEqual([preview.combatVersion, preview.tick], [2, 955])
  await record('unseat', preview.tick)
  for (const name of ['turn', 'rank', 'bypass', 'passage']) {
    await page.goto(base + name + '.html')
    await page.waitForFunction((n) => typeof window[n + 'Snapshot'] === 'function', name)
    const versions = await page.evaluate(
      (n) => window[n + 'Snapshot']().map((s) => (s.state ?? s).combatVersion),
      name,
    )
    assert.deepEqual(versions, [2, 2])
    await record(name, versions)
  }
  for (const [index, spec] of examples.entries()) {
    await page.selectOption('#scenario', { index })
    for (const team of [0, 1]) {
      await page.selectOption('#team', { index: team })
      for (const t of [spec.join, spec.split, 600]) {
        await page.click('#jumps button[value="' + t + '"]')
        const frames = await page.evaluate(() => passageSnapshot())
        assert(frames.every((f) => f.state.tick === t && f.state.combatVersion === 2))
      }
    }
  }
  assert.deepEqual(errors, [])
  console.log('PASS all passage markers, both sides', browser.version())
  save('results.json', { browser: browser.version(), checks, errors })
} catch (err) {
  console.error(errors, page?.url())
  if (page) save('failure.png', await page.screenshot())
  throw err
} finally {
  await browser?.close()
  server.close()
}
