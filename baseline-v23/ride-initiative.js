// Vary only the condition ending the opening cavalry move, keeping the
// formation, destination, other roles, time ceiling and equipment identical.
import { plans, presets, validate } from './orders.js'
import { init, step, finish } from './sim.js'
import { mirror } from './arena.js'
import { effectiveHits } from './returns.js'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
const proposed = JSON.parse(readFileSync('ride-initiative.json'))
validate(proposed)
const base = structuredClone(proposed)
base.name = plans[1].name
delete base.rules[2].if
assert.deepEqual(base, plans[1])
function measure({ seed, j, field, early }, legacy = false) {
  const plan = early ? proposed : plans[1],
    other = plans[j]
  const run = (p, q) =>
    init(seed, p, q, presets[field], presets[field], false, false, true, true, false, legacy ? 0 : 7)
  const b = run(plan, other)
  const units = b.units.filter((u) => !u.team && u.k === 3)
  const ids = new Set(units.map((u) => u.id))
  const marks = new Map()
  const trace = []
  const speed = (u) => Math.hypot(u.vx, u.vz)
  while (!b.result && b.tick < 230) {
    const at = b.tick
    const before = units.map((u) => ({ tick: at, speed: speed(u), run: u.run, id: u.id }))
    step(b)
    units.forEach((u, i) => {
      if (u.hp && u.cmd?.mode === 'attack' && !marks.has(u.id)) marks.set(u.id, before[i])
      if (marks.has(u.id)) assert.notEqual(u.cmd?.mode, 'move')
    })
    if (seed === 1 && field === 'standard' && b.tick >= 100 && !(b.tick % 10)) {
      const active = units.filter((u) => u.hp)
      const avg = (f) =>
        active.length ? +(active.reduce((s, u) => s + f(u), 0) / active.length).toFixed(3) : null
      trace.push({
        tick: b.tick,
        speed: avg(speed),
        run: avg((u) => u.run),
        advance: avg((u) => u.x),
        moving: active.filter((u) => u.cmd?.mode === 'move').length,
      })
    }
  }
  finish(b)
  mirror(b, finish(run(other, plan)))
  const hits = effectiveHits(b).filter((h) => ids.has(h.id))
  return {
    seed,
    j,
    field,
    early,
    legacy,
    result: b.result,
    orders: [...marks.values()],
    trace,
    charges: hits.filter((h) => h.kind.startsWith('charge')).length,
    checked: hits.filter((h) => h.kind.startsWith('checked')).length,
    earlyDeaths: units.filter((u) => u.dead && u.dead <= 500).length,
    damage: hits.reduce((s, h) => s + h.amount, 0),
    n: units.length,
  }
}
if (!isMainThread) {
  for (const job of workerData) parentPort.postMessage(measure(job))
} else {
  const seeds = [1, 47, 149, 509, 887, 1231],
    opponents = [0, 4, 9],
    fields = ['standard', 'mounted']
  const jobs = []
  for (const j of opponents)
    for (const field of fields)
      for (const early of [false, true]) for (const seed of seeds) jobs.push({ j, field, early, seed })
  const rows = []
  await Promise.all(
    [0, 1, 2].map(
      (i) =>
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), {
            workerData: jobs.filter((_, k) => k % 3 === i),
          })
          worker.on('message', (r) => {
            rows.push(r)
            if (!(rows.length % 12)) console.log(rows.length + '/' + jobs.length)
          })
          worker.on('error', reject)
          worker.on('exit', (code) => (code ? reject(Error('worker ' + code)) : resolve()))
        }),
    ),
  )
  rows.sort((a, b) => a.j - b.j || a.field.localeCompare(b.field) || a.early - b.early || a.seed - b.seed)
  assert.equal(rows.length, 72)
  const historical = [4, 9].map((j) => measure({ seed: 1, j, early: false, field: 'standard' }, true))
  const totals = []
  for (const j of opponents)
    for (const field of fields)
      for (const early of [false, true]) {
        const group = rows.filter((r) => r.j === j && r.early === early && r.field === field)
        const orders = group.flatMap((r) => r.orders)
        const avg = (k) => +(orders.reduce((s, v) => s + v[k], 0) / orders.length).toFixed(3)
        const sum = (k) => group.reduce((s, v) => s + v[k], 0)
        totals.push({
          j,
          field,
          early,
          w: group.filter((r) => r.result.winner === 0).length,
          d: group.filter((r) => r.result.winner === -1).length,
          l: group.filter((r) => r.result.winner === 1).length,
          orders: orders.length,
          t: +(avg('tick') / 20).toFixed(2),
          speed: avg('speed'),
          run: avg('run'),
          charges: sum('charges'),
          checked: sum('checked'),
          earlyDeath: sum('earlyDeaths'),
          dmg: sum('damage'),
        })
      }
  console.table(totals)
  writeFileSync(
    'ride-v22/initiative.json',
    JSON.stringify({ seeds, rows, totals, historical }, null, 2) + '\n',
  )
}
