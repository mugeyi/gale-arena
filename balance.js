import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { init, finish } from './sim.js'
import { formations as original, plans, presets } from './orders.js'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
const mixed = process.argv.includes('--mixed')
const line = mixed || process.argv.includes('--line')
const fresh = process.argv.includes('--fresh')
const formations = line ? { ...original, bows: mixed ? presets.mixed : presets.line } : original
if (isMainThread) {
  const jobs = [],
    rows = []
  const keys = Object.keys(formations)
  for (const strategy of [0, 1, 5, 11])
    for (const [i, a] of keys.entries())
      for (const b of keys.slice(i + 1).filter((b) => !line || b === 'bows'))
        for (const seed of fresh ? [1101, 1102, 1103, 1104] : [1001, 1002, 1003, 1004])
          jobs.push({ strategy, a, b, seed, red: formations[a], blue: formations[b] })
  await Promise.all(
    Array.from(
      { length: 5 },
      (_, i) =>
        new Promise((resolve, reject) => {
          const w = new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, j) => j % 5 === i) })
          w.on('message', (r) => {
            assert.deepEqual(r.blue, formations[r.b])
            assert.deepEqual(r.red, formations[r.a])
            rows.push(r)
          })
          w.on('error', reject)
          w.on('exit', (code) => (code ? reject(Error('worker ' + code)) : resolve()))
        }),
    ),
  )
  assert.equal(rows.length, jobs.length)
  rows.sort(
    (x, y) =>
      x.strategy - y.strategy || x.a.localeCompare(y.a) || x.b.localeCompare(y.b) || x.seed - y.seed,
  )
  writeFileSync(
    'balance' + (mixed ? '-mixed' : line ? '-line' : '') + (fresh ? '-fresh' : '') + '.json',
    JSON.stringify(rows, null, 2),
  )
  for (const key of keys) {
    const wins = rows.filter((r) => r.winner === key)
    console.log(key, wins.length, ...[0, 1, 5, 11].map((i) => wins.filter((r) => r.strategy === i).length))
  }
  console.log('draw', rows.filter((r) => !r.winner).length)
} else
  for (const job of workerData) {
    const { strategy, a, b, seed } = job,
      p = plans[strategy]
    const play = (x, y) => {
      const state = init(seed, p, p, x, y)
      for (const [team, counts] of [x, y].entries())
        assert.deepEqual(
          counts.map((_, k) => state.units.filter((u) => u.team === team && u.k === k).length),
          counts,
        )
      return finish(state)
    }
    const r = play(job.red, job.blue),
      s = play(job.blue, job.red)
    assert.equal(r.tick, s.tick)
    assert.equal(r.result.reason, s.result.reason)
    assert.equal(r.result.winner < 0 ? -1 : 1 - r.result.winner, s.result.winner)
    for (const u of r.units) {
      const v = s.units[(u.id + 50) % 100]
      assert(u.hp === v.hp && u.dead === v.dead && u.x === -v.x && u.z === -v.z)
    }
    parentPort.postMessage({ ...job, ...r.result, winner: [a, b][r.result.winner] ?? null })
  }
