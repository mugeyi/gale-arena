// Independent plans, fields and seeds. Mirrors verify side exchange but do
// not enter the totals twice. The short probes never score a match victory.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { plans, presets, roles } from './orders.js'
import { init, step, finish } from './sim.js'
import { kitPlan } from './riding-display.js'
import { policies } from './cavalry.js'
import { mirror } from './arena.js'
import { effectiveHits } from './returns.js'
const single = (k) => Array.from({ length: 5 }, (_, i) => +(k === i))
const probes = []
for (const k of [0, 1, 2, 3, 4])
  for (const gap of [1.5, 2.2])
    for (const policy of policies) {
      const trials = []
      for (let seed = 1001; seed <= 1016; seed++) {
        const left = { name: 'advance', rules: [{ group: 'lance', mode: 'attack', kitPolicy: policy }] }
        const right = { name: 'answer', rules: [{ group: roles[k], mode: 'attack' }] }
        const b = init(seed, left, right, single(3), single(k))
        const [u, , v] = b.units
        Object.assign(u, { x: -gap, z: 0 })
        Object.assign(v, { x: 0, z: 0 })
        while (b.tick < 400 && u.hp && v.hp && !b.result) step(b)
        assert(b.units[1].hp === 165 && b.units[3].hp === 165 && !b.result)
        assert(!b.events.some((e) => e[2] === 1 || e[2] === 3))
        trials.push({
          seed,
          elapsed: b.tick / 20,
          rider: u.hp,
          other: v.hp,
          equipped: b.events.find((e) => e[2] === 0 && e[1] === 'sword-ready')?.[0] ?? null,
        })
      }
      const avg = (key) => +(trials.reduce((s, r) => s + r[key], 0) / trials.length).toFixed(3)
      probes.push({ k, gap, policy, time: avg('elapsed'), hp: avg('rider'), other: avg('other'), trials })
    }
console.table(probes.filter((p) => p.k === 2).map(({ trials, ...p }) => p))
const duration = (p, g) => probes.find((r) => r.k === 2 && r.policy === p && r.gap === g).time
assert(duration('preferPrimary', 1.5) > duration('preferSidearm', 1.5))
assert(duration('preferPrimary', 2.2) < duration('preferSidearm', 2.2))
const seeds = [101, 281, 751, 1549],
  fields = ['standard', 'mixed'],
  strategies = [0, 7, 11]
const rows = [],
  totals = []
const metrics = (b, team) => {
  const riders = b.units.filter((u) => u.team === team && u.k === 3)
  const ids = new Set(riders.map((u) => u.id))
  const hits = effectiveHits(b).filter((e) => ids.has(e.id))
  const draws = b.events.filter((e) => e[1] === 'sword-ready' && ids.has(e[2]))
  const cuts = hits.filter((e) => e.kind.startsWith('cut'))
  const useful = draws.filter((e) =>
    cuts.some((h) => h.id === e[2] && h.tick > e[0] && h.tick <= e[0] + 80),
  )
  return {
    dealt: hits.reduce((a, h) => a + h.amount, 0),
    ready: draws.length,
    cuts: cuts.length,
    hitWithinFour: useful.length,
    charge: hits.filter((h) => h.kind.startsWith('charge')).length,
  }
}
for (const [left, right] of [
  [0, 1],
  [0, 2],
  [1, 2],
]) {
  const a = policies[left],
    b = policies[right],
    count = { a, b, win: 0, draw: 0, loss: 0, timeout: 0, both: 0, first: {}, second: {} }
  for (const i of strategies)
    for (const seed of seeds)
      for (const field of fields) {
        const run = (p, q) =>
          finish(init(seed, kitPlan(plans[i], p), kitPlan(plans[i], q), presets[field]))
        const x = run(a, b),
          y = run(b, a)
        mirror(x, y)
        const first = metrics(x, 0),
          second = metrics(x, 1)
        for (const [side, m] of [
          ['first', first],
          ['second', second],
        ])
          for (const k in m) count[side][k] = (count[side][k] ?? 0) + m[k]
        const { winner, reason } = x.result
        count[winner === 0 ? 'win' : winner === 1 ? 'loss' : 'draw']++
        if (winner < 0) count[reason]++
        rows.push({ a, b, i, seed, field, result: x.result, first, second })
      }
  console.log(count)
  totals.push(count)
}
writeFileSync(
  'ride-v22/policies.json',
  JSON.stringify({ seeds, fields, strategies, probes, totals, rows }, null, 2) + '\n',
)
