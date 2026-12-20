import { init, step, stats, hz } from './sim.js'
import { plans } from './orders.js'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const old = JSON.parse(readFileSync('baseline-v3/plans.json'))
function measure(pair, legacy, classic = true) {
  const b = init(17, pair[0], pair[1], undefined, undefined, legacy, classic, false)
  const start = structuredClone(b.units)
  const dist = (u, v) => Math.hypot(u.x - v.x, u.z - v.z)
  const enemy = (u) => start.filter((v) => u.team !== v.team)
  const nearest = (u) => Math.min(...enemy(u).map((v) => dist(u, v)))
  const bows = start.filter((u) => u.k === 2)
  const row = {
    front: Math.min(...start.map(nearest)),
    nearestBowTarget: Math.min(...bows.map(nearest)),
    bowsInRange: bows.filter((u) => nearest(u) <= stats[2][2]).length,
    charges: [],
  }
  while (!b.result) {
    const count = b.events.length
    step(b)
    for (const [t, kind, id, to, , run] of b.events.slice(count)) {
      const u = b.units[id],
        v = b.units[to]
      if (kind === 'fire') {
        row.firstFire ??= t / hz
        if (u.k === 2 && !row.firstBow) {
          row.firstBow = t / hz
          row.bowAdvance = (u.x - start[id].x) * u.sign
          row.bowDisplacement = dist(u, start[id])
        }
      }
      if (/^(strike|charge)/.test(kind)) {
        row.melee ??= t / hz
        if (u.k < 2 && v.k < 2) row.infantry ??= t / hz
      }
      if (kind.startsWith('charge')) row.charges.push({ time: t / hz, id, run })
    }
  }
  return row
}
const data = {
  v3: measure(old, true),
  samePlansNewRules: measure(old, false),
  v4: measure(JSON.parse(readFileSync('baseline-v4/plans.json')), false),
  v5: measure(plans, false),
  v6: measure(plans, false, false),
}
console.log(data)
assert.equal(data.v6.bowsInRange, 0)
assert(data.v6.bowAdvance > 20 && data.v6.infantry > 12)
assert(data.v6.charges.length > 0 && data.v6.charges.every((e) => e.run >= 8))
writeFileSync('spacing.json', JSON.stringify(data, null, 2))
