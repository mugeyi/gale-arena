import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import { chromium } from 'playwright'
import * as v24 from './mounts-v24/kit/sim.js'
import { archive as oldArchive } from './mounts-v24/kit/replay.js'
import { archive, restore } from './replay.js'
import { step, report, hz } from './sim.js'
import { serve } from './server.js'
import { cases, trial, guards, plan, end } from './turn-trial.js'

const baseline = JSON.parse(await readFile(new URL('turn-before.json', import.meta.url), 'utf8'))
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const runs = cases.map((config) => [trial(config, true), trial(config)])
function digest({ b, data }, config) {
  return {
    config,
    rules: b.ruleset,
    hz,
    seed: b.seed,
    data,
    state: sha(report(b)),
    events: sha(b.events),
  }
}
function slots(b, team) {
  return guards(b, team)
    .map(({ cmd: c }) => [c.x, c.z, c.mode, c.face, c.group, c.pace])
    .sort()
}
// In a mixed trial the opposing seven-column line moves differently, so
// its nearest soldier's ID can change without affecting the move order.
function movement(b, team) {
  return guards(b, team).map(({ cmd: { target, ...cmd }, ...unit }) => ({ ...unit, cmd }))
}

for (const [i, config] of cases.entries()) {
  const [before, after] = runs[i]
  assert.deepEqual(digest(before, config), baseline[i])
  const old = v24.init(17, ...config.map(plan), [14, 0, 0, 0, 0])
  const a = before.tape.seek(0),
    b = after.tape.seek(0)
  assert.deepEqual(b.plans, config.map(plan))
  for (let t = 1; t <= end; t++) {
    v24.step(old)
    step(a)
    step(b)
    assert.deepEqual(a.units, old.units)
    assert.deepEqual(a.groups, old.groups)
    for (const team of [0, 1]) {
      assert.deepEqual(slots(a, team), slots(b, team))
      if (config[team] === 14) assert.deepEqual(movement(a, team), movement(b, team))
    }
  }
  assert.deepEqual(v24.report(old), report(before.b))
  assert.deepEqual(report(b), report(after.b))
  assert.deepEqual(report(restore(oldArchive(old)).b), report(before.b))
  assert.deepEqual(report(restore(archive(b)).b), report(b))
  assert.deepEqual(b.events, [])
  for (const [team, d] of after.data.entries()) {
    const prior = before.data[team]
    if (d.cols === 7) {
      assert.equal(prior.settled, null)
      assert.ok(d.settled > 0 && d.settled <= end)
      assert.ok(d.jam < prior.jam)
    } else {
      assert.deepEqual(d, prior)
      assert.equal(d.jam, 0)
    }
    assert.deepEqual(d.arrived.slice(-3), [1, 1, 1])
  }
  if (i === 1) assert.deepEqual(report(a), report(b))
}

// Compare every position under a 180-degree rotation, including both commanders.
for (const [i, j] of [
  [0, 0],
  [1, 1],
  [2, 3],
]) {
  for (const side of [0, 1]) {
    const left = runs[i][side],
      right = runs[j][side]
    assert.deepEqual(left.data, right.data.toReversed())
    assert.deepEqual(left.b.events, right.b.events)
    const l = left.tape.seek(0),
      r = right.tape.seek(0)
    for (let t = 1; t <= end; t++) {
      step(l)
      step(r)
      for (const u of l.units) {
        const v = r.units[(u.id + 15) % 30]
        assert.ok(u.idx === v.idx && u.x === -v.x && u.z === -v.z && u.jam === v.jam)
      }
    }
  }
}
console.log('v24, slot sets, sampling, mirror and replay checks passed')

const server = serve(0)
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({
    channel: 'msedge',
    args: ['--enable-gpu', '--use-angle=d3d11'],
  })
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('http://127.0.0.1:' + server.address().port + '/turn.html')
  await page.waitForFunction(() => !!window.turnSnapshot)
  const verified = []
  for (const [i, config] of cases.entries()) {
    await page.selectOption('#scenario', { index: i })
    if (!i) {
      await page.click('#play')
      await page.waitForFunction(() => Number(document.querySelector('#time').value) > 10)
      await page.click('#play')
      const t = Number(await page.inputValue('#time'))
      assert.ok(t > 0 && t < end)
      await page.click('#back')
      assert.equal(Number(await page.inputValue('#time')), t - 1)
      await page.click('#next')
      await page.click('#play')
      await page.waitForFunction(() => document.querySelector('#play').textContent === '从头播放')
      await page.screenshot({ path: 'turn-compare.jpg', quality: 90 })
    } else {
      await page.locator('#time').press('Home')
      await page.locator('#time').press('End')
    }
    for (const team of [0, 1]) {
      if (team) await page.selectOption('#team', { index: team })
      const pair = await page.evaluate(() => window.turnSnapshot())
      assert.equal(await page.textContent('#order'), JSON.stringify(plan(config[team]).rules[0]))
      for (const [side, { state, data }] of pair.entries()) {
        const run = runs[i][side],
          d = run.data[team]
        assert.deepEqual(state, report(run.b))
        assert.deepEqual(state.events, run.b.events)
        assert.deepEqual(data, run.data)
        const panel = page.locator('article').nth(side)
        assert.equal(await panel.locator('.total').innerText(), d.jam + ' 人步')
        assert.equal(
          await panel.locator('.arrival').innerText(),
          d.settled ? '第 ' + d.settled + ' 步' : '超过 200 步',
        )
        if (team === 0)
          verified.push({
            config,
            before: side === 0,
            state: sha(state),
            events: sha(state.events),
          })
      }
    }
    await page.selectOption('#team', { index: 0 })
  }
  assert.deepEqual(errors, [])
  const results = {
    seed: 17,
    hz,
    end,
    baseline: 'turn-before.json',
    browser: 'Edge ' + browser.version(),
    checks: {
      v24UnitsAndGroupsEveryStep: true,
      sameSlotSetsEveryStep: true,
      mirrorPositionsAndJamEveryStep: true,
      oldAndNewReportRestore: true,
      webAndNodeReportsEqual: true,
      orderedEvents: [],
    },
    after: runs.map(([, run], i) => digest(run, cases[i])),
    web: verified,
  }
  await writeFile(
    new URL('turn-results.json', import.meta.url),
    JSON.stringify(results, null, 2) + '\n',
  )
  console.log(results.browser, verified.length, 'web/headless pairs passed')
} finally {
  await browser?.close()
  server.close()
}
