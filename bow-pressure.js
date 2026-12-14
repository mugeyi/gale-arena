// Explain early reversals from the positions available when the choice was made.
// Compare the first cut of M4.2 to the release using the exact same scenarios.
import { readFileSync, writeFileSync } from 'node:fs'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const study = process.argv.includes('--first') ? 'experiments/first/' : ''
const path = 'bows-v23/' + study
const root = study ? './' + path : './'
const { init, step, hz, report } = await import(root + 'sim.js')
const { plans, presets } = await import(root + 'orders.js')
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
function track(job) {
  const { index, i, j, seed, field, slopes } = job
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
  const active = new Map(),
    list = []
  const actors = b.units.filter((u) => u.k === 2 || u.k === 4)
  const gap = (u, v) => Math.max(0, Math.hypot(u.x - v.x, u.z - v.z) - u.r - v.r)
  const nearest = (u) => {
    let best = 40,
      id = -1
    for (const v of b.units)
      if (v.hp && v.team !== u.team) {
        const d = gap(u, v)
        if (d < best) {
          best = d
          id = v.id
        }
      }
    return { d: +best.toFixed(4), id }
  }
  const prior = []
  while (!b.result) {
    const n = b.events.length
    for (const u of actors) if (u.hp) prior[u.id] = u.proximity
    step(b)
    for (let l = n; l < b.events.length; l++) {
      const [t, k, id] = b.events[l],
        u = b.units[id]
      if (!u || !(u.k === 2 || u.k === 4)) continue
      if (k === 'draw-sword') {
        const v = nearest(u)
        const row = {
          index,
          id,
          k: u.k,
          start: t,
          initial: u.proximity,
          growth: +(u.proximity - prior[id]).toFixed(5),
          mode: u.cmd.mode,
          enemy: v.id,
        }
        active.set(id, row)
        list.push(row)
      }
      const row = active.get(id)
      if (!row) continue
      if (k === 'sword-ready') {
        const v = nearest(u)
        row.ready = t
        row.gap = v.d
        row.nearest = v.id
        row.threatDead = !b.units[row.enemy]?.hp
        row.cooldown = u.ready - t
      }
      if (k.startsWith('cut')) row.cut ??= t
      if (k === 'draw-bow' || k === 'death') {
        row.end = t
        row.kind = k
        row.threatGone = !b.units[row.enemy]?.hp
        row.threatRange = b.units[row.enemy] ? +gap(u, b.units[row.enemy]).toFixed(3) : 40
        row.short = k === 'draw-bow' && t - row.ready <= hz
        active.delete(id)
      }
    }
  }
  assert.equal(hash(report(b)), job.hashes[0].state)
  return list
}
if (isMainThread) {
  const { rows } = JSON.parse(readFileSync(path + 'after.json'))
  const all = []
  await Promise.all(
    Array.from(
      { length: 4 },
      (_, i) =>
        new Promise((done, fail) => {
          const w = new Worker(new URL(import.meta.url), {
            workerData: rows.filter((r) => r.index % 4 === i),
            argv: process.argv.slice(2),
          })
          w.on('message', (l) => all.push(...l))
          w.on('error', fail)
          w.on('exit', (code) => (code ? fail(Error('worker ' + code)) : done()))
        }),
    ),
  )
  all.sort((x, y) => x.index - y.index || x.start - y.start || x.id - y.id)
  for (const k of [2, 4]) {
    const group = all.filter((x) => x.k === k)
    const short = group.filter((x) => x.short)
    const tally = (a) => ({
      n: a.length,
      gone: a.filter((x) => x.threatGone).length,
      killedByReady: a.filter((x) => x.threatDead).length,
      opening: a.filter((x) => x.growth > 0.03).length,
      cooldown: a.filter((x) => x.cooldown > 10).length,
      used: a.filter((x) => x.cut).length,
      early: a.filter((x) => x.short).length,
    })
    console.log(
      k,
      tally(group),
      'short',
      tally(short),
      'opening',
      tally(group.filter((x) => x.growth > 0.03)),
    )
  }
  writeFileSync(path + 'pressure.json', JSON.stringify(all))
} else for (const job of workerData) parentPort.postMessage(track(job))
