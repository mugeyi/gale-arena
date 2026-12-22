// Keep timing out of match logic. Run the previous package intact and untraced.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { searchSource } from '../strategy/searches.js'
import { compile } from '../strategy/compiler.js'
import { profilePlan } from '../strategy/profile.js'
import { environment, digest } from '../strategy/session.js'
import { startBattle, finish, report } from '../sim.js'
import { archive, restore } from '../replay.js'
import { tournament } from '../arena.js'
mkdirSync('.experiments', { recursive: true })
const dir = mkdtempSync(resolve('.experiments/v32-perf-'))
console.log(dir)
const old = join(dir, 'old')
mkdirSync(old)
execFileSync('tar.exe', ['-xf', resolve('Gale-Strategy-Kit-v31-CombatV2-r1.zip'), '-C', old])
const load = (f) => import(pathToFileURL(join(old, f + '.js')))
const sim = await load('sim'),
  replay = await load('replay'),
  arena = await load('arena')
const source = searchSource('match', 6)
const { plan } = await compile(source)
assert.deepEqual(plan, (await (await load('strategy/compiler')).compile(source)).plan)
const info = { before: (await load('strategy/session')).environment(), now: environment() }
function stats(values) {
  const sorted = [...values].sort((a, b) => a - b)
  return {
    n: sorted.length,
    median: sorted[Math.ceil(sorted.length / 2) - 1],
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
  }
}
const run = sim.startBattle(17, plan, plan, undefined, undefined, true)
const ms = []
let heap = process.memoryUsage().heapUsed
while (!run.result) {
  const tick = run.tick,
    t = performance.now()
  sim.step(run)
  if (tick % 10 === 0) {
    ms.push(performance.now() - t)
    heap = Math.max(heap, process.memoryUsage().heapUsed)
  }
}
const previous = replay.archive(run)
info.previous = { full: stats(ms), opening: stats(ms.slice(0, 24)), heap, state: digest(previous) }
console.log('V31', info.previous)
const current = archive(finish(startBattle(17, plan, plan, undefined, undefined, true)))
assert.equal(digest(current), digest(previous))
assert.equal(digest(archive(restore(previous).b)), digest(previous))
for (const label of ['normal', 'expanded']) {
  const src = structuredClone(source)
  if (label === 'expanded') src.planner.capacity = 'expanded'
  const file = join(dir, label + '.json')
  writeFileSync(file, JSON.stringify(src))
  const profile = await profilePlan(file, 'full')
  assert.ok(profile.terminal && profile.referenceMatched)
  writeFileSync(join(dir, label + '-timing.json'), JSON.stringify(profile))
  const {
    decisionStepMs: f,
    tracedDecisionStepMs: r,
    sampledHeapBytes: heap,
    state,
    cost,
    terminal,
  } = profile
  info[label] = {
    full: stats(f.samples),
    opening: stats(f.samples.slice(0, 24)),
    traced: stats(r.samples),
    tracedOpening: stats(r.samples.slice(0, 24)),
    heap,
    state,
    cost,
    terminal,
  }
  if (label === 'normal') assert.equal(state, digest(previous))
  else {
    const expanded = (await compile(src)).plan
    const b = finish(startBattle(17, expanded, expanded, undefined, undefined, true))
    assert.equal(digest(report(b)), digest(sim.report(run)))
    assert.equal(digest(archive(b)), state)
  }
  console.log(label, info[label])
}
const base = {
  name: '等待',
  planner: { unit: [['order', -1]] },
  rules: [{ group: '*', mode: 'attack' }],
}
const other = {
  name: '直取',
  planner: { capacity: 'expanded' },
  rules: [{ group: '*', mode: 'attack', ignore: 0, target: 'lord' }],
}
const cup = await arena.tournament({
  ...arena.currentCup,
  entries: [base, other],
  seeds: [17],
  slopes: true,
  fields: ['standard'],
})
assert.deepEqual(await tournament(cup), cup)
info.oldCup = cup.rows[0].hashes
writeFileSync(join(dir, 'performance.json'), JSON.stringify(info, null, 2))
console.log('PASS V31 terminal archive, ordinary and expanded, reference comparison, cup/10')
