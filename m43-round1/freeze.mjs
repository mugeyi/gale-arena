// Run from the project root. Reads historical summaries only. Never calls init or step.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { plans, presets, roles } from '../orders.js'
import { plans as sealed } from '../mounts-v24/kit/orders.js'
import { inspectPlan, parsePlan, api, rules, format } from '../arena.js'
import { sources } from '../source-inputs.js'
import { hz, limit } from '../sim.js'
const root = 'm43-round1/'
const sha = (x) => createHash('sha256').update(x).digest('hex')
const save = (f, obj) => writeFileSync(root + f, JSON.stringify(obj, null, 2) + '\n', { flag: 'wx' })
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd()
const base = git('rev-parse', 'HEAD')
assert.equal(base, '84c691f0028440c07f6b1d869a2fce9fd3cf4a9d')
assert(!existsSync(root + 'manifest.json'))
assert(!git('status', '--porcelain', '--', '.', ':(exclude)m43-round1'))
assert.deepEqual(plans, sealed)
const cut = plans.map(({ name, rules }, id) => {
  const late = rules.filter((r) => r.after >= 85 && r.mode === 'attack')
  assert.equal(late.length, 1)
  const r = late[0]
  assert.deepEqual(r, {
    group: id === 3 ? 'lord' : '*',
    mode: 'attack',
    after: [90, 90, 90, 88, 85, 85, 85, 85, 85, 90, 90, 90][id],
  })
  return { id, name, index: rules.indexOf(r), ...r }
})
const old = JSON.parse(readFileSync('mounts-v24/league.json'))
const pairs = old.filter((v) => v.i < v.j)
assert.equal(new Set(pairs.map((p) => p.i + '-' + p.j)).size, 66)
const history = {
  cut,
  identicalPlans: true,
  pairs: pairs.length,
  groups: 0,
  commander: 0,
  both: 0,
  timeout: 0,
  overEarly: 0,
  over90: 0,
  byPair: [],
}
for (const { i, j, log } of pairs) {
  assert.deepEqual(
    log.map((v) => v.seed),
    Array.from({ length: 12 }, (_, i) => i + 1),
  )
  const early = hz * Math.min(cut[i].after, cut[j].after)
  const after = log.filter((v) => v.tick > early).map((v) => v.seed)
  const over90 = log.filter((v) => v.tick > 90 * hz).map((v) => v.seed)
  history.byPair.push({ i, j, early, after, over90 })
  history.overEarly += after.length
  history.over90 += over90.length
  for (const v of log) {
    assert.deepEqual(v.swap, {
      tick: v.tick,
      winner: v.winner < 0 ? -1 : 1 - v.winner,
      reason: v.reason,
    })
    history.groups++
    history[v.reason]++
  }
}
console.log(
  'history',
  history.groups,
  history.commander,
  history.both,
  history.timeout,
  history.overEarly,
  history.over90,
)
assert.deepEqual(
  [history.groups, history.commander, history.both, history.timeout, history.overEarly, history.over90],
  [792, 764, 28, 0, 233, 222],
)
const candidates = {}
for (const id of [0, 1, 3, 4, 8, 9, 10]) {
  candidates['O' + id] = plans[id]
  if (id === 1) continue
  const p = structuredClone(plans[id])
  const r = p.rules[cut[id].index]
  if (id === 3) r.if = 0
  else r.group = roles.slice(0, 5)
  candidates['D' + id] = p
}
// Latch once, using only the sign of the nearby enemies' mean lateral offset.
const e = (candidates.E4 = structuredClone(candidates.D4))
e.name = '退守探针'
assert(!JSON.stringify(e).includes('"m12"'))
const dz = ['-', 'it.z', 'lord.z']
const lateral = ['sum', 'enemies', ['if', ['<', ['hypot', ['-', 'it.x', 'lord.x'], dz], 16], dz, 0]]
e.program.push([
  'm12',
  ['if', ['and', ['not', 'm12'], ['<', 'danger', 16]], ['if', ['>', lateral, 0], -30, 30], 'm12'],
])
e.rules[2].at = [['if', 'm12', -58, -19], 'm12']
const chase = (candidates.P1 = structuredClone(plans[1]))
chase.name = '双翼直追探针'
assert.equal(chase.rules[4].target, 'nearest')
chase.rules[4].target = 'lord'
candidates.C = { name: '后场校准', rules: [{ group: '*', mode: 'move', at: [-46, 0], cols: 10 }] }
const files = {}
for (const [key, p] of Object.entries(candidates)) {
  const body = Buffer.from(JSON.stringify(p, null, 2) + '\n')
  const info = await inspectPlan(parsePlan(body))
  files[key] = {
    path: root + 'plans/' + key + '.json',
    sha256: sha(body),
    id: info.id,
    cost: info.cost,
    budget: info.budget,
  }
  console.log(key, p.name, info.cost)
}
const blocks = []
for (const [i, j, seeds] of [
  [4, 8, [1, 2]],
  [3, 9, [4, 5]],
  [0, 10, [1, 2]],
]) {
  for (const seed of seeds)
    blocks.push({
      id: 'late-' + i + '-' + j + '-' + seed,
      seed,
      field: 'standard',
      cases: Object.fromEntries(['OO', 'DO', 'OD', 'DD'].map((v) => [v, [v[0] + i, v[1] + j]])),
      contrasts: ['OO:DO', 'OO:OD', 'DO:DD', 'OD:DD', 'OO:DD'],
    })
}
function probe(stage, field, right, seed) {
  blocks.push({
    id: [stage, field, right, seed].join('-'),
    field,
    seed,
    cases: { D: ['D4', right], E: ['E4', right] },
    contrasts: ['D:E'],
  })
}
for (const right of ['O0', 'O1', 'P1'])
  for (const seed of [1, 2]) probe('escape', 'standard', right, seed)
blocks.push({ id: 'control', seed: 1, field: 'standard', cases: { C: ['C', 'C'] }, contrasts: [] })
for (const field of ['infantry', 'mounted'])
  for (const seed of [173, 5147]) probe('extra', field, 'P1', seed)
const engines = sources(['arena.js', 'sim.js', 'orders.js', 'replay.js'])
const oldFiles = ['mounts-v24/kit/orders.js', 'mounts-v24/kit/sim.js', 'mounts-v24/league.json']
const code = Object.fromEntries(
  ['freeze.mjs', 'run.mjs', 'protocol.md'].map((f) => [root + f, sha(readFileSync(root + f))]),
)
const manifest = {
  base,
  branch: git('branch', '--show-current'),
  initialStatus: 'clean',
  atFreeze: git('status', '--porcelain'),
  node: process.version,
  api,
  rules,
  format,
  hz,
  limit,
  movementVersion: Number(readFileSync('replay.js', 'utf8').match(/const movementVersion = (\d+)/)[1]),
  engine: sha(JSON.stringify(engines)),
  engines,
  code,
  historyInputs: Object.fromEntries(oldFiles.map((f) => [f, sha(readFileSync(f))])),
  files,
  fields: Object.fromEntries(['standard', 'infantry', 'mounted'].map((k) => [k, presets[k]])),
  slopes: false,
  swap: true,
  protocol: root + 'protocol.md',
  blocks,
}
for (const [k, p] of Object.entries(candidates)) save('plans/' + k + '.json', p)
save('history.json', history)
save('manifest.json', manifest)
console.log('frozen', manifest.engine, manifest.movementVersion, Object.keys(engines))
