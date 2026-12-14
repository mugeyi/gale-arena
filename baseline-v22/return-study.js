import { init, step, hz } from './sim.js'
import { plans, formations, validate } from './orders.js'
import { returns, effectiveHits } from './returns.js'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const data = ['audit', 'fresh'].flatMap((k) =>
  JSON.parse(readFileSync('baseline-v13/' + k + '-withdraw-mirror.json')),
)
const early = JSON.parse(readFileSync('early.json'))
validate(early)
const off = structuredClone(plans[8])
off.rules[4].if = 0
const rows = []
for (const { i, j, f, seed, tasks } of data) {
  if (i !== 8 || !tasks.length) continue
  const base = init(seed, plans[8], plans[j], formations[f], undefined, false, false, true, false)
  for (const [start, ts] of Map.groupBy(tasks, (t) => t.t)) {
    const ids = ts.map((t) => t.id)
    while (base.tick < start - 1 && !base.result) step(base)
    assert.equal(base.tick, start - 1)
    const branches = [plans[8], early, off, plans[8], early, off].map((plan, index) => {
      const b = structuredClone(base)
      b.tight = index >= 3
      b.plans[0] = plan
      step(b)
      return b
    })
    for (const id of ids)
      assert.deepEqual(
        branches.map((b) => b.units[id].cmd.mode),
        ['move', 'move', 'attack', 'move', 'move', 'attack'],
      )
    while (branches.every((b) => !b.result) && branches[0].tick < start + 15 * hz - 1)
      for (const b of branches) step(b)
    const measure = (b) => {
      const hits = effectiveHits(b).filter((h) => h.tick >= start)
      const riders = returns(b, hits).filter((e) => ids.includes(e.id) && e.start === start)
      const sum = (fn) => hits.reduce((s, h) => s + (fn(h) ? h.amount : 0), 0)
      return {
        riders,
        first5: sum((h) => h.tick < start + 5 * hz && ids.includes(h.id)),
        friends5: sum((h) => h.tick < start + 5 * hz && !b.units[h.target].team && !ids.includes(h.target)),
        dealt: sum((h) => ids.includes(h.id)),
        taken: sum((h) => ids.includes(h.target)),
        friends: sum((h) => !b.units[h.target].team && !ids.includes(h.target)),
        lord: sum((h) => b.units[h.target].k === 5 && !b.units[h.target].team),
        total: sum((h) => !b.units[h.id].team),
      }
    }
    const [prior, priorQuick, priorStay, normal, quick, stay] = branches.map(measure)
    rows.push({
      seed,
      j,
      f,
      start,
      ids,
      ticks: branches[0].tick - start + 1,
      prior,
      priorQuick,
      priorStay,
      normal,
      quick,
      stay,
    })
  }
}
writeFileSync('return-study.json', JSON.stringify(rows, null, 2))
for (const key of ['prior', 'priorQuick', 'priorStay', 'normal', 'quick', 'stay']) {
  const a = rows.map((r) => r[key]),
    r = a.flatMap((t) => t.riders)
  const sum = (k) => a.reduce((v, t) => v + t[k], 0)
  console.log(
    key,
    rows.length,
    rows.filter((t) => t.ticks < 300).length,
    r.length,
    r.filter((t) => t.back).length,
    r.filter((t) => t.first).length,
    r.filter((t) => t.charges).length,
    ['first5', 'friends5', 'dealt', 'taken', 'friends', 'lord', 'total'].map(sum),
  )
}
