// Change one threshold at a time. Read the jobs from the verified reference, then replay only
// the original match in each pair. This is a silent observer, not a controller.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { init, step, hz } from '../baseline-v21/sim.js'
import { plans, presets, roles } from '../baseline-v21/orders.js'

const ref = JSON.parse(readFileSync(new URL('m4-baseline.json', import.meta.url)))
const settings = [
  ['direct', 0.5, 1, 0.5, 1],
  ['margin', 0.5, 1, 1.5, 1],
  ['hold', 0.5, 1, 1.5, hz],
  ['delayed', 0.5, 6, 1.5, hz],
  ['narrow', 0.25, 6, 1.5, hz],
  ['wide', 0.75, 6, 1.5, hz],
]
const idle = () => ({ active: false, last: -Infinity, count: 0 })
const totals = settings.map(([name, near, start, far, end]) => ({
  name,
  near,
  start,
  far,
  end,
  changes: 0,
  quick: 0,
  activeTicks: 0,
  missedNear: 0,
  activeWhileClear: 0,
}))
const square = (x) => x * x
let referenceTicks = 0,
  matches = 0
for (const job of ref.rows) {
  const { field, i, j, seed, slopes } = job
  const b = init(
    seed,
    plans[i],
    plans[j],
    presets[field],
    presets[field],
    false,
    false,
    true,
    true,
    slopes,
  )
  const tracked = b.units.filter((u) => roles[u.k] in ref.total)
  const others = [1, 0].map((team) => b.units.filter((u) => u.team === team))
  const records = tracked.map((u) => ({ u, states: settings.map(idle) }))
  while (!b.result) {
    step(b)
    for (const { u, states } of records) {
      if (!u.hp) continue
      // Four geometric zones plus the clear zone. Match the baseline exactly at 0.5 and 1.5.
      let gap = 2
      for (const v of others[u.team])
        if (v.hp) {
          const r = u.r + v.r,
            d2 = square(u.x - v.x) + square(u.z - v.z)
          if (d2 >= square(r + 1.5)) continue
          if (d2 <= square(r + 0.25)) {
            gap = 0.25
            break
          }
          gap = Math.min(gap, d2 <= square(r + 0.5) ? 0.5 : d2 <= square(r + 0.75) ? 0.75 : 1)
        }
      if (gap <= 0.5) referenceTicks++
      for (let ix = 0; ix < states.length; ix++) {
        const t = states[ix],
          s = totals[ix]
        const outside = s.far === 0.5 ? gap > 0.5 : gap >= s.far
        const eligible = t.active ? outside : gap <= s.near
        t.count = eligible ? t.count + 1 : 0
        if (t.count >= (t.active ? s.end : s.start)) {
          t.active = !t.active
          t.count = 0
          s.changes++
          if (b.tick - t.last <= hz) s.quick++
          t.last = b.tick
        }
        if (t.active) s.activeTicks++
        if (!t.active && gap <= 0.5) s.missedNear++
        if (t.active && gap >= 1.5) s.activeWhileClear++
      }
    }
  }
  assert.deepEqual(b.result, job.result)
  matches++
  if (matches % 36 === 0) console.log(matches, 'original matches checked')
}
const sum = (k) => Object.values(ref.total).reduce((n, m) => n + m[k], 0)
assert.equal(referenceTicks, sum('nearTicks'))
for (const c of totals.filter((s) => ['direct', 'delayed'].includes(s.name))) {
  assert.equal(c.changes, sum(c.name + 'Changes'))
  assert.equal(c.quick, sum(c.name + 'QuickReverse'))
}
assert.equal(totals[0].activeTicks, referenceTicks)
console.table(
  totals.map((t) => ({ ...t, missedPct: ((100 * t.missedNear) / referenceTicks).toFixed(1) })),
)
console.log('Total reference near ticks', referenceTicks)
