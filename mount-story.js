import { chromium } from 'playwright'
import { serve } from './server.js'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { recording } from './replay.js'
import { plans } from './orders.js'
import { previewMatches } from './mount-ui.js'
import { mountRules, lanceRules, bowRules } from './cavalry.js'
import { init, step, report } from './sim.js'
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const samples = [
  ['unseat', 86, 141, 188, 226, 237, '步战首击'],
  ['interrupt', 38, 742, 763, 793, 801, '步战首击'],
  ['shortbow', 43, 706, 728, 758, 771, '失马后首次步射'],
  ['captain', 99, 868, 896, 926, 932, '步战首击'],
  ['loose', 40, 725, 745, 0, 0, '无主马离场'],
  ['ride', 91, 76, 136, 0, 0, '被枪阵拦下'],
  ['again', 39, 211, 271, 0, 0, '回枪后冲锋'],
  ['bow', 26, 355, 385, 0, 0, '回弓后首发'],
  ['rider', 43, 246, 276, 0, 0, '首次小盾格挡'],
]
const dir = 'mounts-v24/story/'
mkdirSync(dir, { recursive: true })
const server = serve(0)
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
async function verify([slug, rider, startAt, exit, up, hit, moment]) {
  const [i, j, id, trigger, lead] = previewMatches['#' + slug]
  const rule = ['ride', 'again'].includes(slug)
    ? lanceRules
    : ['bow', 'rider'].includes(slug)
      ? bowRules
      : mountRules
  const current = rule === mountRules
  const b = init(17, plans[i], plans[j], undefined, undefined, false, false, true, true, false, rule)
  const tape = recording(b)
  while (!b.result) {
    step(b)
    tape.save(b)
  }
  assert.equal(id, rider)
  const anchor = b.events.find((e) => e[2] === rider && e[1].startsWith(trigger))?.[0]
  assert.equal(anchor, exit)
  assert.equal(startAt, exit - lead)
  if (current) assert.equal(b.units[id].up || 0, up)
  const capture = [exit, up, hit]
  const key = slug
  const p = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.goto('http://127.0.0.1:' + server.address().port + '/#' + slug)
  await p.waitForSelector('#member', { timeout: 55000 })
  const check = async () => {
    const state = await p.evaluate(() => game.report())
    assert.equal(hash(state), hash(report(tape.seek(state.tick))))
    assert.equal(await p.evaluate(() => game.view.following), rider)
    return { tick: state.tick, hash: hash(state) }
  }
  const start = await check()
  assert.equal(start.tick, startAt)
  const person = '#jumps optgroup[data-member="' + rider + '"] option'
  const choices = await p
    .locator(person)
    .evaluateAll((list) => list.map((o) => ({ tick: +o.value, label: o.label })))
  assert(choices.length >= 2)
  for (const tick of capture.filter(Boolean))
    assert(
      choices.some((v) => v.tick === tick),
      slug + ' missing ' + tick,
    )
  const ticks = choices.map((v) => v.tick)
  assert.deepEqual(
    ticks,
    [...ticks].sort((a, b) => a - b),
  )
  const index = Math.max(
    0,
    choices.findIndex((v) => v.label.includes(moment)),
  )
  console.log(slug, ticks.join(','))
  assert(choices.some((c) => c.label.includes(moment)))
  const shots = async (name) => {
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await p.screenshot({ path: dir + key + '-' + name + '.jpg', quality: 91 })
  }
  await shots('start')
  for (const c of choices) {
    await p.selectOption('#jumps', { label: c.label })
    const actual = await check()
    assert.equal(actual.tick, c.tick)
    assert.equal(await p.inputValue('#member'), String(rider))
    c.hash = actual.hash
    c.note = await p.textContent('#note')
    console.log(c.label, actual.hash.slice(0, 10))
    if (capture.includes(c.tick)) await shots(c.tick)
  }
  const scrub = []
  if (current) {
    const until = up || Math.min(b.tick, exit + 29)
    for (const t of [
      exit + 11,
      exit - 1,
      exit + 17,
      exit + 1,
      until,
      until - 1,
      exit - 5,
      exit + 17,
      exit + 10,
      until - 2,
    ]) {
      await p.locator('#scrub').evaluate((e, t) => {
        e.value = t
        e.dispatchEvent(new Event('input'))
      }, t)
      const result = await check()
      assert.equal(result.tick, t)
      result.note = await p.textContent('#note')
      if (up && t >= exit && t < up) assert.match(result.note, /起身/)
      if (up && t >= up) assert.match(result.note, /步行/)
      if (!up && t >= exit) assert.match(result.note, /无主马/)
      scrub.push(result)
      if ([exit + 11, exit + 17, until - 2].includes(t)) await shots(t)
      if (t === exit + 1 || t === until - 1) {
        await p.click('#quality')
        assert.deepEqual(await check(), { tick: t, hash: result.hash })
      }
    }
  } else assert((await p.textContent('#phase')).includes(rule === lanceRules ? 'M4.1' : 'M4.2'))
  await p.click('#latest')
  assert.equal(hash(await p.evaluate(() => game.report())), hash(report(b)))
  await p.selectOption('#jumps', { label: choices[index].label })
  assert.equal((await check()).tick, ticks[index])
  await p.click('#back')
  assert.equal((await check()).tick, ticks[index] - 1)
  await p.click('#next')
  assert.equal((await check()).tick, ticks[index])
  await p.click('#reset')
  assert.equal(await p.evaluate(() => game.battle.tick), 0)
  assert.equal(await p.locator('#jumps optgroup').count(), 0)
  assert.deepEqual(errors, [])
  writeFileSync(
    dir + key + '.json',
    JSON.stringify(
      {
        edge: browser.version(),
        rider,
        slug,
        start,
        choices,
        scrub,
        state: hash(report(b)),
        events: hash(b.events),
        errors,
      },
      null,
      2,
    ) + '\n',
  )
  await p.close()
}
try {
  for (const s of samples) await verify(s)
} finally {
  await browser.close()
  server.close()
}
