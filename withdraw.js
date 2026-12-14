import { Worker, workerData, isMainThread, parentPort } from 'node:worker_threads'
import { init, step, finish } from './sim.js'
import { plans, formations } from './orders.js'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const partial = JSON.parse(readFileSync('partial.json', 'utf8'))
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const round = (x) => +x.toFixed(2)
function play({ seed, j, i, f, mirror }) {
  const strategy =
    i === -2
      ? JSON.parse(readFileSync('early.json', 'utf8'))
      : i === -3
        ? structuredClone(plans[8])
        : i === -1
          ? partial
          : plans[i]
  if (i === -3) strategy.rules[4].if = 0
  if (!strategy) throw Error('未知策略编号')
  const b = init(seed, strategy, plans[j], formations[f])
  const tasks = [],
    active = new Map(),
    horses = b.units.filter((u) => !u.team && u.k === 3)
  while (!b.result) {
    const decision = b.tick % 10 === 0
    const prev = decision ? horses.map((u) => u.cmd?.mode) : null
    step(b)
    if (!decision) continue
    const enemies = b.units.filter((u) => u.team && u.hp)
    for (const p of tasks) if (b.tick - p.t <= 80 && balance(p) < 0 && p.balance >= 0) p.gap = true
    function balance(center) {
      let n = 0
      for (const v of b.units) if (v.hp && dist(center, v) <= 7) n += v.sign
      return n
    }
    for (const [index, u] of horses.entries()) {
      const near = Math.min(...enemies.map((v) => dist(u, v)))
      const mode = u.hp ? u.cmd?.mode : 'dead'
      if (mode === 'move' && prev[index] === 'attack') {
        const task = {
          id: u.id,
          t: b.tick,
          start: round(near),
          x: u.x,
          z: u.z,
          balance: balance(u),
          gap: false,
          support: b.units.filter((v) => !v.team && v.hp && v.k < 2 && dist(v, u) <= 7).length,
          danger: round(Math.min(...enemies.map((v) => dist(v, b.units[49])))),
          close: near <= 5,
          trace: [],
          escape: null,
          end: null,
        }
        active.set(u.id, task)
        tasks.push(task)
      }
      const p = active.get(u.id)
      if (!p) continue
      if (mode !== 'move') {
        p.end = { t: b.tick, near: round(near), mode }
        active.delete(u.id)
        continue
      }
      p.trace.push([
        round(near),
        round(Math.hypot(u.vx, u.vz)),
        round(dist(u, u.cmd)),
        round(u.cmd.pace),
        u.jam,
      ])
      if (near >= 9 && b.tick - p.t <= 100 && p.escape === null) p.escape = b.tick - p.t
    }
  }
  const hits = b.events.filter((e) => e[1].startsWith('charge') && !b.units[e[2]].team)
  for (const p of tasks) {
    const next = tasks.find((q) => q.id === p.id && q.t > p.t)
    p.before = hits.findLast((e) => e[2] === p.id && e[0] < p.t)?.[0] ?? null
    p.after = hits.find((e) => e[2] === p.id && e[0] >= p.t && e[0] < (next?.t ?? Infinity))?.[0] ?? null
  }
  if (mirror) {
    const a = finish(init(seed, plans[j], strategy, formations[f]))
    assert.deepEqual(a.result, { ...b.result, winner: b.result.winner < 0 ? -1 : 1 - b.result.winner })
    for (const u of b.units) {
      const v = a.units[(u.id + 50) % 100]
      assert(u.hp === v.hp && u.x === -v.x && u.z === -v.z && u.dead === v.dead)
    }
  }
  return {
    seed,
    i,
    j,
    f,
    ...b.result,
    tasks,
    hits: hits.length,
    repeats: hits.length - new Set(hits.map((e) => e[2])).size,
  }
}
if (!isMainThread) {
  for (const job of workerData) parentPort.postMessage(play(job))
} else {
  const jobs = [],
    rows = [],
    mirror = process.argv.includes('--mirror')
  const comparing = process.argv.includes('--returns')
  for (const i of comparing
    ? [8, -2, -3]
    : process.argv
        .slice(2)
        .filter((x) => !x.startsWith('--'))
        .map((x) => (process.argv.includes('--partial') && x === '8' ? -1 : Number(x))))
    for (const j of mirror ? [0, 1, 2, 3] : [1, 2])
      for (const f of mirror ? Object.keys(formations) : ['standard'])
        for (let n = 1; n <= (mirror ? 4 : 12); n++)
          jobs.push({
            seed: comparing ? n + 500 : mirror ? n + (process.argv.includes('--fresh') ? 300 : 100) : n,
            j,
            i,
            f,
            mirror,
          })
  if (!jobs.length) throw Error('请提供策略编号')
  await Promise.all(
    Array.from(
      { length: 6 },
      (_, k) =>
        new Promise((ok, fail) => {
          const w = new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, t) => t % 6 === k) })
          w.on('message', (r) => rows.push(r))
          w.on('error', fail)
          w.on('exit', (code) => (code ? fail(code) : ok()))
        }),
    ),
  )
  rows.sort((a, b) => a.i - b.i || a.j - b.j || a.f.localeCompare(b.f) || a.seed - b.seed)
  writeFileSync(
    (comparing
      ? 'return-'
      : process.argv.includes('--fresh')
        ? 'fresh-'
        : process.argv.includes('--audit')
          ? 'audit-'
          : process.argv.includes('--partial')
            ? 'partial-'
            : '') + (mirror ? 'withdraw-mirror.json' : 'withdraw.json'),
    JSON.stringify(rows),
  )
  for (const [i, r] of Object.entries(Object.groupBy(rows, (q) => q.i))) {
    const t = r.flatMap((q) => q.tasks),
      c = t.filter((p) => p.close)
    console.log(i, {
      games: r.length,
      wins: r.filter((u) => u.winner === 0).length,
      draws: r.filter((u) => u.winner === -1).length,
      tasks: t.length,
      close: c.length,
      escaped: c.filter((p) => p.escape !== null).length,
      after: c.filter((p) => p.after).length,
      cycle: c.filter((p) => p.before && p.escape !== null && p.after).length,
      hits: r.reduce((s, q) => s + q.hits, 0),
      repeats: r.reduce((s, q) => s + q.repeats, 0),
    })
  }
}
