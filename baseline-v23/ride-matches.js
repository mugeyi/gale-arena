// Paired, fixed-seed ablations of the cavalry rules. Experimental masks never
// enter either public plan format. All metrics are calculated from non-mirror games.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { init, finish } from './sim.js'
import { plans, presets } from './orders.js'
import { mirror } from './arena.js'
import { effectiveHits } from './returns.js'
import { currentRules, rideRule, shieldRule, changeRule } from './cavalry.js'
const seeds = [17, 53, 901, 2027],
  pairs = [
    [0, 1],
    [1, 9],
    [8, 11],
  ],
  fields = ['standard', 'mounted']
const variants = [
  ['v21', 0],
  ['ride', rideRule],
  ['shield', rideRule | shieldRule],
  ['switch', rideRule | changeRule],
  ['both', currentRules],
]
const inspect = (b, team = null) => {
  const include = (u) => team === null || u.team === team
  const us = b.units.filter((u) => u.k === 3 && include(u))
  const ids = new Set(us.map((u) => u.id))
  const hits = effectiveHits(b),
    own = b.events.filter((e) => ids.has(e[2]) && e[1] !== 'end')
  const events = (type) => own.filter((e) => e[1] === type)
  const attacks = hits.filter((h) => ids.has(h.id))
  const firsts = events('sword-ready')
  const returns = events('lance-ready')
  const next = returns.filter((r) =>
    attacks.some((h) => h.id === r[2] && h.tick > r[0] && h.kind.startsWith('charge')),
  )
  const contexts = new Map()
  let quick = 0
  for (const [t, kind, id] of own)
    if (kind.startsWith('draw-')) {
      if (t - contexts.get(id) <= 20) quick++
      contexts.set(id, t)
    }
  return {
    riders: us.length,
    alive: us.filter((u) => u.hp).length,
    dealt: attacks.reduce((s, h) => s + h.amount, 0),
    taken: hits.reduce((s, h) => s + (ids.has(h.target) ? h.amount : 0), 0),
    teamDamage: hits.reduce((s, h) => s + (include(b.units[h.id]) ? h.amount : 0), 0),
    charges: attacks.filter((h) => h.kind.startsWith('charge')).length,
    checked: attacks.filter((h) => h.kind.startsWith('checked')).length,
    blocks: b.events.filter((e) => e[1].endsWith('-block') && ids.has(e[3])).length,
    swordHits: attacks.filter((h) => h.kind.startsWith('cut')).length,
    equipped: firsts.length,
    individuals: new Set(firsts.map((e) => e[2])).size,
    returned: returns.length,
    repeated: new Set(next.map((e) => e[2])).size,
    cancelled: events('kit-cancel').length,
    quick,
  }
}
function aggregate(rows) {
  const total = {}
  for (const r of rows) for (const [k, v] of Object.entries(r.metrics)) total[k] = (total[k] ?? 0) + v
  return {
    ...total,
    damagePerRider: +(total.dealt / total.riders).toFixed(2),
    share: +((100 * total.dealt) / total.teamDamage).toFixed(2),
    elapsed: +(rows.reduce((sum, r) => sum + r.result.tick, 0) / rows.length / 20).toFixed(2),
    timeouts: rows.filter((r) => r.result.reason === 'timeout').length,
  }
}
const rows = [],
  results = {}
function paired(mask, red, blue, field, seed, slopes = false) {
  const run = (a, b) =>
    finish(init(seed, a, b, presets[field], presets[field], false, false, true, true, slopes, mask))
  const x = run(red, blue),
    y = run(blue, red)
  mirror(x, y)
  return x
}
for (const [name, mask] of variants) {
  for (const seed of seeds)
    for (const [i, j] of pairs)
      for (const field of fields) {
        const b = paired(mask, plans[i], plans[j], field, seed)
        const metrics = inspect(b)
        assert.equal(metrics.quick, 0)
        if (!(mask & shieldRule)) assert.equal(metrics.blocks, 0)
        if (!(mask & changeRule)) assert.equal(metrics.equipped, 0)
        rows.push({ name, mask, seed, i, j, field, result: b.result, metrics })
      }
  results[name] = aggregate(rows.filter((row) => row.name === name))
  console.log(name, rows.length, results[name].damagePerRider)
}
const apply = (plan, policy) => ({
  ...plan,
  name: policy,
  rules: plan.rules.map((r) => ({ ...r, kitPolicy: policy })),
})
const policyRows = [],
  policyTotals = []
for (const [left, right] of [
  ['auto', 'preferPrimary'],
  ['auto', 'preferSidearm'],
  ['preferPrimary', 'preferSidearm'],
]) {
  let win = 0,
    draw = 0,
    loss = 0,
    both = 0,
    timeout = 0
  for (const seed of [143, 257, 819, 1523])
    for (const i of [1, 8])
      for (const field of fields) {
        const b = paired(currentRules, apply(plans[i], left), apply(plans[i], right), field, seed, true)
        policyRows.push({
          left,
          right,
          seed,
          i,
          field,
          result: b.result,
          red: inspect(b, 0),
          blue: inspect(b, 1),
        })
        if (b.result.winner === 0) win++
        else if (b.result.winner === 1) loss++
        else {
          draw++
          if (b.result.reason === 'timeout') timeout++
          else both++
        }
      }
  policyTotals.push({ left, right, win, draw, loss, both, timeout })
  console.log(left, right, win, draw, loss)
}
const pairsChecked = rows.length + policyRows.length
const dossier = { pairsChecked, matches: pairsChecked * 2, results, policyTotals, rows, policyRows }
console.table(results)
console.table(policyTotals)
writeFileSync('ride-v22/matches.json', JSON.stringify(dossier, null, 2) + '\n')
