// Does the fixed leader of the uniform 12-plan round robin also lead in other
// compositions? Hold its JSON constant, pair each input with its team swap.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { plans, presets } from './orders.js'
import { init, finish } from './sim.js'
import { mirror } from './arena.js'
import { effectiveHits } from './returns.js'
const fields = ['standard', 'infantry', 'mounted', 'bows', 'line', 'mixed']
const seeds = [3203, 4663, 5549, 6827]
const focus = 1
const opponents = plans.map((_, i) => i).filter((i) => i !== focus)
function measure({ field, opp, seed }) {
  const counts = presets[field]
  const run = (i, j) => finish(init(seed, plans[i], plans[j], counts, counts))
  const b = run(focus, opp),
    rev = run(opp, focus)
  assert.equal(b.units.length, 100)
  mirror(b, rev)
  const hits = effectiveHits(b)
  const sides = [0, 1].map((team) => {
    const lances = b.units.filter((u) => u.team === team && u.k === 3)
    const landed = hits.filter((h) => b.units[h.id].team === team)
    const byRole = Array(6).fill(0)
    for (const h of landed) byRole[b.units[h.id].k] += h.amount
    return {
      total: lances.length,
      lost25: lances.filter((u) => u.dead && u.dead <= 500).length,
      charges: landed.filter((h) => h.kind.startsWith('charge')).length,
      byRole,
      last: [
        ...new Set(
          landed
            .filter((h) => h.tick === b.tick && b.units[h.target].k === 5)
            .map((h) => b.units[h.id].k),
        ),
      ],
    }
  })
  return { field, opp, seed, result: b.result, swap: rev.result, sides }
}
if (!isMainThread) {
  for (const j of workerData) parentPort.postMessage(measure(j))
} else {
  const jobs = []
  for (const seed of seeds)
    for (const field of fields) for (const opp of opponents) jobs.push({ field, opp, seed })
  const rows = [],
    threads = Math.min(4, availableParallelism())
  await Promise.all(
    Array.from(
      { length: threads },
      (_, ix) =>
        new Promise((res, rej) => {
          const worker = new Worker(new URL(import.meta.url), {
            workerData: jobs.filter((_, k) => k % threads === ix),
          })
          worker.on('message', (g) => {
            rows.push(g)
            if (rows.length % 22 === 0) console.log(rows.length + '/' + jobs.length)
          })
          worker.on('error', rej)
          worker.on('exit', (c) => (c ? rej(Error('worker ' + c)) : res()))
        }),
    ),
  )
  assert.equal(rows.length, jobs.length)
  rows.sort(
    (a, b) => fields.indexOf(a.field) - fields.indexOf(b.field) || a.opp - b.opp || a.seed - b.seed,
  )
  const totals = fields.map((field) => {
    const games = rows.filter((g) => g.field === field)
    const wdl = (set) => [0, -1, 1].map((w) => set.filter((r) => r.result.winner === w).length)
    const stats = [0, 1].map((team) => {
      const sides = games.map((g) => g.sides[team])
      const sum = (key) => sides.reduce((a, b) => a + b[key], 0)
      const byRole = Array.from({ length: 6 }, (_, i) => sides.reduce((a, b) => a + b.byRole[i], 0))
      return {
        total: sum('total'),
        lost25: sum('lost25'),
        charges: sum('charges'),
        byRole,
        lanceShare: +((100 * byRole[3]) / byRole.reduce((a, b) => a + b)).toFixed(2),
        final: sides.filter((s) => s.last.includes(3)).length,
      }
    })
    const matchups = opponents.map((opp) => ({ opp, result: wdl(games.filter((g) => g.opp === opp)) }))
    return {
      field,
      counts: presets[field],
      result: wdl(games),
      timeout: games.filter((g) => g.result.reason === 'timeout').length,
      stats,
      matchups,
    }
  })
  console.table(
    totals.map((t) => ({
      field: t.field,
      result: t.result.join('/'),
      timeout: t.timeout,
      share: t.stats[0].lanceShare,
      enemy: t.stats[1].lanceShare,
      charges: t.stats[0].charges,
      terminal: t.stats[0].final,
      lost25: t.stats[0].lost25,
      total: t.stats[0].total,
    })),
  )
  writeFileSync(
    'ride-v22/rosters.json',
    JSON.stringify({ focus, opponents, seeds, fields, totals, rows }, null, 2) + '\n',
  )
}
