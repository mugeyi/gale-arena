import { init, step, finish } from './sim.js'
import { plans, formations } from './orders.js'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
// Only examine matches that had a withdrawal. Re-run each variant from tick zero.
const source = ['audit', 'fresh'].flatMap((k) =>
  JSON.parse(readFileSync('baseline-v13/' + k + '-withdraw-mirror.json', 'utf8')),
)
const output = []
for (const r of source.filter((r) => r.i === 8 && r.tasks.length)) {
  const { seed, j, f } = r
  const run = (plan) => {
    const b = init(seed, plan, plans[j], formations[f], undefined, false, false, true, false)
    const first = r.tasks[0].t - 1
    while (b.tick < first && !b.result) step(b)
    assert.equal(b.tick, first)
    const snapshot = structuredClone(b.units)
    finish(b)
    return {
      snapshot,
      ...b.result,
      moves: b.decisions.filter((d) => d.groups.some((g) => !g.team && g.id === 4)).length,
    }
  }
  const normal = run(plans[8])
  assert.equal(normal.tick, r.tick)
  assert.equal(normal.winner, r.winner)
  const off = structuredClone(plans[8])
  off.rules[4].if = 0
  const unlimited = structuredClone(plans[8])
  unlimited.rules[4].quota = 50
  const without = run(off),
    free = run(unlimited)
  for (const x of [without, free]) assert.deepEqual(x.snapshot, normal.snapshot)
  for (const x of [normal, without, free]) delete x.snapshot
  output.push({ seed, j, f, normal, without, free })
}
for (const rows of Object.values(Object.groupBy(output, (r) => (r.seed < 300 ? 'audit' : 'fresh')))) {
  console.log(rows.length)
  for (const k of ['normal', 'without', 'free'])
    console.log(
      k,
      [0, -1, 1].map((w) => rows.filter((r) => r[k].winner === w).length),
      rows.filter((r) => r[k].winner !== r.normal.winner).length,
    )
}
writeFileSync('counter.json', JSON.stringify(output, null, 2))
