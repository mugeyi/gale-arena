import { chromium } from 'playwright'
import { serve } from './server.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { restore } from './replay.js'
import { report } from './sim.js'
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const samples = [
  {
    slug: 'ride',
    rider: 91,
    file: 'second-run',
    startAt: 76,
    key: 'story',
    ticks: [116, 136, 147, 165, 185, 320, 338, 345, 712, 730, 736, 850],
    shots: [136, 165, 345, 736],
    moment: '被枪阵拦下',
  },
  {
    slug: 'again',
    rider: 39,
    file: 'replay-17',
    startAt: 211,
    key: 'again',
    ticks: [251, 271, 285, 303, 320, 562, 580, 590, 610, 624, 642, 659, 663],
    shots: [271, 303, 580, 590, 610],
    moment: '回枪后冲锋',
  },
]
const server = serve(0)
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
async function verify({ slug, rider, file, startAt, key, ticks, shots: capture, moment }) {
  const data = JSON.parse(readFileSync('ride-v22/' + file + '.json'))
  const { tape, b } = restore(data)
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
  assert.deepEqual(
    choices.map((v) => v.tick),
    ticks,
  )
  assert(choices.some((c) => c.label.includes(moment)))
  const shots = async (name) => {
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await p.screenshot({ path: 'ride-v22/' + key + '-' + name + '.jpg', quality: 91 })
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
  await p.click('#latest')
  assert.equal(hash(await p.evaluate(() => game.report())), hash(report(b)))
  await p.selectOption('#jumps', { label: choices[4].label })
  assert.equal((await check()).tick, ticks[4])
  await p.click('#back')
  assert.equal((await check()).tick, ticks[4] - 1)
  await p.click('#next')
  assert.equal((await check()).tick, ticks[4])
  await p.click('#reset')
  assert.equal(await p.evaluate(() => game.battle.tick), 0)
  assert.equal(await p.locator('#jumps optgroup').count(), 0)
  assert.deepEqual(errors, [])
  writeFileSync(
    'ride-v22/' + key + '.json',
    JSON.stringify(
      {
        edge: browser.version(),
        rider,
        slug,
        start,
        choices,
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
