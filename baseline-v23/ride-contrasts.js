// Revisit the two fixed opponents after changing steering. Preserve the original
// seeds as a diagnostic set and evaluate a second set without changing rules.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { init, finish } from './sim.js'
import { plans } from './orders.js'
import { mirror } from './arena.js'
import { effectiveHits } from './returns.js'
import { rideRule, shieldRule, changeRule, currentRules } from './cavalry.js'
const control = Array.from({ length: 12 }, (_, i) => i + 1)
const extra = [331, 557, 733, 947, 1259, 1529, 1889, 2029, 3079, 4001, 5101, 7211]
const masks = [0, rideRule, rideRule | shieldRule, rideRule | changeRule, currentRules]
const opponents = [4, 9]
const groups = [control, extra]
function game(job) {
  const { seed, j, mask } = job
  const run = (r, b) =>
    finish(init(seed, plans[r], plans[b], undefined, undefined, false, false, true, true, false, mask))
  const b = run(1, j)
  mirror(b, run(j, 1))
  const hits = effectiveHits(b)
  const sides = [0, 1].map((team) => {
    const cavalry = b.units.filter((u) => u.k === 3 && u.team === team)
    const ids = new Set(cavalry.map((u) => u.id))
    const own = hits.filter((e) => ids.has(e.id))
    const opposing = hits.filter((e) => ids.has(e.target))
    const by = hits.filter((e) => b.units[e.id].team === team)
    const offense = Array(6).fill(0)
    for (const hit of by) offense[b.units[hit.id].k] += hit.amount
    return {
      first: own[0]?.tick ?? null,
      charges: own.filter((h) => h.kind.startsWith('charge')).length,
      ready: b.events.filter((e) => ids.has(e[2]) && e[1] === 'sword-ready').length,
      lostEarly: cavalry.filter((u) => u.dead && u.dead <= 500).length,
      damage: offense[3],
      offense,
      hpLostEarly: opposing.reduce((a, h) => a + (h.tick <= 500 ? h.amount : 0), 0),
      vsCommander: own.filter((h) => b.units[h.target].k === 5).reduce((a, h) => a + h.amount, 0),
    }
  })
  return { ...job, result: b.result, sides }
}
if (!isMainThread) {
  for (const job of workerData) parentPort.postMessage(game(job))
} else {
  const jobs = []
  for (const [cohort, seeds] of groups.entries())
    for (const j of opponents)
      for (const seed of seeds) for (const mask of masks) jobs.push({ cohort, seed, j, mask })
  const rows = []
  await Promise.all(
    Array.from(
      { length: 4 },
      (_, i) =>
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), {
            workerData: jobs.filter((_, k) => k % 4 === i),
          })
          worker.on('message', (r) => {
            rows.push(r)
            if (!(rows.length % 24)) console.log(rows.length + '/' + jobs.length)
          })
          worker.on('error', reject)
          worker.on('exit', (code) => (code ? reject(Error('worker ' + code)) : resolve()))
        }),
    ),
  )
  assert.equal(rows.length, jobs.length)
  rows.sort((a, b) => a.cohort - b.cohort || a.j - b.j || a.mask - b.mask || a.seed - b.seed)
  const read = (n) => JSON.parse(readFileSync('ride-v22/' + n + '.json'))
  const initial = [read('league-v21'), read('league')]
  for (const { j, seed, mask, cohort, result } of rows)
    if (!cohort && (mask === 0 || mask === currentRules)) {
      const game = initial[+!!mask].find((p) => p.i === 1 && p.j === j).log.find((x) => x.seed === seed)
      assert.deepEqual(result, { winner: game.winner, tick: game.tick, reason: game.reason })
    }
  const totals = []
  for (const cohort of [0, 1])
    for (const j of opponents)
      for (const mask of masks) {
        const batch = rows.filter((r) => r.j === j && r.mask === mask && r.cohort === cohort)
        const sides = [0, 1].map((side) => {
          const scores = batch.map((b) => b.sides[side])
          const total = (k) => scores.reduce((s, r) => s + r[k], 0)
          const first = scores.map((r) => r.first).filter((x) => x !== null)
          return {
            charges: total('charges'),
            ready: total('ready'),
            lost: total('lostEarly'),
            damage: total('damage'),
            hpLost: total('hpLostEarly'),
            vsCommander: total('vsCommander'),
            firstN: first.length,
            firstSec: first.length
              ? +(first.reduce((s, r) => s + r, 0) / first.length / 20).toFixed(2)
              : null,
          }
        })
        totals.push({
          cohort,
          j,
          mask,
          results: [0, -1, 1].map((v) => batch.filter((r) => r.result.winner === v).length),
          timeout: batch.filter((r) => r.result.reason === 'timeout').length,
          sides,
        })
      }
  console.table(
    totals.map((r) => ({
      set: r.cohort,
      vs: r.j,
      mask: r.mask,
      w: r.results.join('/'),
      t: r.sides[0].firstSec,
      lost: r.sides[0].lost,
      d: r.sides[0].damage,
      opp: r.sides[1].damage,
    })),
  )
  writeFileSync(
    'ride-v22/contrasts.json',
    JSON.stringify({ control, extra, totals, runs: rows.length * 2, rows }, null, 2) + '\n',
  )
}
