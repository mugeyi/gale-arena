// This variant is never an arena input. Only the temporary simulation copy
// can read trialRadius. A decision replaces u.cmd and ends the trial order.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fork } from '../v30-checks/performance.mjs'
import { compile } from '../strategy/compiler.js'
import { digest, environment } from '../strategy/session.js'
import { insights } from '../strategy/insights.js'
import * as official from '../sim.js'
mkdirSync('.experiments', { recursive: true })
const dir = mkdtempSync('.experiments/v33-lab-')
const load = fork(join(dir, 'isolated'), 'sim.js', (src) =>
  src.replace(
    '  let target = b.units[c?.target]',
    `
  if (b.trialRadius && c?.mode === 'move' && u.k===3 && !c.transit && !u.watch &&
      !u.wind && !changing(u) && !reserveHands(u) && u.mounted && b.tick>=u.ready) {
    const mark=b.units[c.target]
    if (mark?.hp && mark.k===5 && distance(u,mark)<=b.trialRadius) {
      b.switches.push(b.tick-1)
      c = u.cmd = {...c, mode:'attack'}
    }
  }
  let target = b.units[c?.target]`,
  ),
)
const variant = await load('sim.js')
const plan = (await compile(JSON.parse(readFileSync('strategy/intercept.source.json')))).plan
const run = { name: '直行', rules: plan.rules.slice(1, 3) }
const sampled = {
  name: '拍首',
  rules: [
    {
      ...plan.rules[0],
      if: ['not', ['>', ['hypot', ['-', 'enemy.x', 'me.x'], ['-', 'enemy.z', 'me.z']], 3]],
    },
    ...run.rules,
  ],
}
const data = {
  env: environment(),
  isolated: digest((await load('source-inputs.js')).sources(['cup.js', 'league.js', 'sim.js'])),
  cases: [],
}
function scenario(mode, swap, z, cooldown, prepared) {
  const sim = mode === 'official' ? official : variant
  const red = mode === 'predict' ? plan : mode === 'sampled' ? sampled : run
  const blue = { name: '掠过', rules: [{ group: 'lord', mode: 'move', at: [35, -z] }] }
  const a = [0, 0, 0, 1, 0],
    c = [0, 0, 0, 0, 0]
  const b = sim.startBattle(17, ...(swap ? [blue, red, c, a] : [red, blue, a, c]))
  const u = b.units.find((x) => x.k === 3),
    v = b.units.find((x) => x.team !== u.team)
  Object.assign(u, { x: u.sign * -1.6, z: 0, speed: 6.35, vx: u.sign * 6.35, ready: cooldown })
  if (prepared) Object.assign(u, { run: 12, level: 11, straight: 12, aligned: true })
  Object.assign(v, { x: u.sign * 1.6, z: u.sign * z, speed: 5.3, vx: -u.sign * 5.3 })
  if (mode === 'trial') {
    b.trialRadius = 3
    b.switches = []
  }
  const log = insights(b, [u.id], 0)
  const frames = []
  while (b.tick < 21) {
    const row = { tick: b.tick, id: u.id, team: u.team, engagement: log.sample(u) }
    sim.step(b, row)
    log.observe(row)
    const { lordDistance, reason, mode, facing, cooldown, transit } = row.engagement
    frames.push({ tick: row.tick, lordDistance, reason, mode, facing, cooldown, transit })
  }
  return {
    frames,
    switches: b.switches ?? [],
    contact: log.output.actors[u.id].contact,
    events: digest(b.events),
    state: digest(sim.report(b)),
    horse: 66 - b.mounts[v.mount].hp,
    damage: 146 - v.hp,
  }
}
for (const prepared of [false, true])
  for (const z of [0, 1.1, 1.35, 1.6, 2, 2.45, 3.5])
    for (const cooldown of [0, 20]) {
      const modes = ['official', 'off', 'sampled', 'trial', 'predict']
      const cases = {}
      for (const mode of modes) {
        const r = scenario(mode, false, z, cooldown, prepared),
          other = scenario(mode, true, z, cooldown, prepared)
        for (const k of ['frames', 'switches', 'contact', 'damage', 'horse'])
          assert.deepEqual(r[k], other[k])
        cases[mode] = r
      }
      const { official: base, off, sampled, trial } = cases
      assert.deepEqual(off, base)
      const sampledAt = base.frames.find((f) => f.tick % 10 === 0 && f.lordDistance <= 3)
      if (sampledAt) {
        assert.equal(sampled.frames[sampledAt.tick].mode, 'attack')
        assert.equal(base.contact.between, 0)
      } else {
        assert.deepEqual(sampled.frames, base.frames)
        if (z < 3) assert.equal(base.contact.between, 1)
        else assert.equal(base.contact.steps, 0)
      }
      const entry = base.frames.find((x) => x.lordDistance <= 3 && x.cooldown === 0)
      if (!entry) {
        assert.deepEqual(trial, base)
      } else {
        assert.equal(trial.switches[0], entry.tick)
        assert.equal(
          new Set(trial.switches.map((t) => Math.floor(t / 10))).size,
          trial.switches.length,
        )
        for (const t of trial.switches) assert.ok(trial.frames[t].lordDistance <= 3)
        assert.deepEqual(trial.frames.slice(0, entry.tick), base.frames.slice(0, entry.tick))
        assert.equal(trial.frames[entry.tick].mode, 'attack')
      }
      data.cases.push({ prepared, z, cooldown, cases })
      console.log(
        prepared,
        z,
        cooldown,
        trial.switches,
        trial.damage,
        trial.horse,
        cases.predict.damage,
        cases.predict.horse,
      )
    }
// Retreat control. A repeated trigger can consume a fresh move order
// every decision. Track it explicitly instead of assuming a successful hit.
function retreat(enabled, swap) {
  const foe = { name: '后撤', rules: [{ group: 'lord', mode: 'move', at: [-60, 0] }] }
  const a = [0, 0, 0, 1, 0],
    c = [0, 0, 0, 0, 0]
  const b = variant.startBattle(19, ...(swap ? [foe, run, c, a] : [run, foe, a, c]))
  const u = b.units.find((x) => x.k === 3),
    v = b.units.find((x) => x.team !== u.team)
  Object.assign(u, { x: 0, z: 0 })
  Object.assign(v, { x: u.sign * 2.8, z: 0, a: Math.PI })
  b.switches = []
  if (enabled) b.trialRadius = 3
  let near = 0
  const start = performance.now()
  while (!b.result && b.tick < 600) {
    if (Math.hypot(u.x - v.x, u.z - v.z) <= 3) near++
    variant.step(b)
  }
  return {
    ms: performance.now() - start,
    outcome: {
      tick: b.tick,
      near,
      changes: b.switches.length,
      damage: 146 - v.hp,
      horse: 66 - b.mounts[v.mount].hp,
    },
  }
}
data.retreat = []
for (const enabled of [false, true]) {
  const first = retreat(enabled, false),
    second = retreat(enabled, true)
  assert.deepEqual(first.outcome, second.outcome)
  data.retreat.push({ enabled, ...first.outcome, ms: [first.ms, second.ms] })
}
console.log(data.retreat)
writeFileSync(join(dir, 'trial.json'), JSON.stringify(data, null, 2))
console.log('PASS isolated', dir)
