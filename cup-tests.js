import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  tournament,
  prepare,
  inspectPlan,
  parsePlan,
  standings,
  mirror,
  builtin,
  replayMatch,
} from './arena.js'
import { init, finish, report } from './sim.js'
import { restore } from './replay.js'
const read = (f) => JSON.parse(readFileSync(f))
const base = read('cup-demo.json')
const p = read('trend.json')
const before = JSON.stringify(p)
const reject = (fields, re) => assert.rejects(prepare({ ...base, ...fields }), re)
await reject({ seeds: [-1] }, /整数/)
await reject({ seeds: [17, 17] }, /互异/)
await reject({ fields: ['other'] }, /编制/)
await reject({ entries: [0, 0] }, /重复策略/)
await reject({ entries: [p, { ...p, name: '复制' }] }, /重复策略/)
await reject({ entries: [p, { ...builtin[1], name: p.name }] }, /重名/)
await reject({ entries: [0, { ...p, script: 'ignore' }] }, /仅接受/)
await reject({ entries: [0, 99] }, /参赛项 2/)
await reject({ rules: 'old' }, /版本/)
await reject(
  {
    fields: ['standard', 'mixed', 'bows'],
    entries: builtin,
    seeds: Array.from({ length: 40 }, (_, i) => i),
  },
  /2048/,
)
assert.throws(() => parsePlan(new Uint8Array(131073)), /128 KiB/)
assert.throws(() => parsePlan(new Uint8Array([255])))
const rule = { group: '*', mode: 'attack' }
await assert.rejects(inspectPlan({ name: '越权', rules: [{ ...rule, score: 'it.cmd' }] }), /规则 1/)
const routeCost = ['pace', 0, 0, 1, 0]
assert.equal((await inspectPlan({ name: '坡度', rules: [{ ...rule, score: routeCost }] })).cost, 92500)
await assert.rejects(
  inspectPlan({ name: '预算', rules: [{ ...rule, score: ['+', routeCost, ['+', routeCost, routeCost]] }] }),
  /预算/,
)
const changed = structuredClone(p)
changed.rules[0] = { ...changed.rules[0], after: 89 }
assert.notEqual((await inspectPlan(p)).id, (await inspectPlan(changed)).id)
console.log('PASS versions, input checks, fingerprints, private observations and budgets')
const cfg = { ...base, entries: [p, 0], seeds: [0, 4294967295], fields: ['standard'] }
const { spec, jobs } = await prepare(cfg)
assert.equal(jobs.length, 2)
spec.entries[0].name = 'test'
assert.equal(JSON.stringify(p), before)
const a = finish(init(17)),
  b = finish(init(17, builtin[1], builtin[0]))
mirror(a, b)
b.events[0][0]++
assert.throws(() => mirror(a, b), /事件/)
b.events[0][0]--
b.units[0].x++
assert.throws(() => mirror(a, b), /单位/)
console.log('PASS isolated snapshots and detection of mirror divergence')
const idle = (x) => ({ name: '守' + Math.abs(x), rules: [{ group: '*', mode: 'move', at: [x, 0] }] })
const cup = await tournament({ ...cfg, seeds: [1], entries: [idle(-40), idle(-50)] })
assert.equal(cup.rows[0].reason, 'timeout')
assert.deepEqual(
  cup.table.map((p) => [p.rank, p.draw, p.points]),
  [
    [1, 1, 1],
    [1, 1, 1],
  ],
)
assert.deepEqual(await tournament(cup), cup)
cup.rows[0].hashes[0].state = 'forged'
await assert.rejects(replayMatch(cup, 0), /复算/)
await assert.rejects(tournament(cup), /不一致/)
console.log('PASS timeout ties, repeatability and edited report rejection')
const demo = read('cup-results.json')
assert.equal(demo.rows.length, 36)
assert.deepEqual(standings(demo.players, demo.rows), demo.table)
for (const r of demo.table) assert.equal(r.win + r.draw + r.loss, 18)
const index = demo.rows.findIndex((r) => r.reason === 'both')
assert(index >= 0)
// Preserve the static historical table above. Full historical replay is
// exercised against its own engine by the isolated legacy suite.
await assert.rejects(replayMatch(demo, index), /历史赛事/)
await assert.rejects(tournament(demo), /历史赛事/)
const current = await tournament(read('cup-v2.json'))
const {openObject} = await import('./replay-analysis/index.js')
assert.equal((await openObject(current)).query('tournament').matched, 1)
assert.deepEqual(await tournament(current), current)
for (const swap of [false, true]) {
  const file = await replayMatch(current, 0, swap)
  const { b } = restore(file)
  assert.equal(file.version, 11)
  assert.equal(file.combatVersion, 2)
  assert.deepEqual(b.result, { winner: +swap, tick: 2153, reason: 'commander' })
  assert.deepEqual(report(b).events, file.events)
}
console.log('PASS V2 paired scoring, verification, both replay directions and static indexing')
