import { tracked } from './dispatch.js'
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { init, finish } from './sim.js'
import { formations } from './orders.js'
const base = JSON.parse(readFileSync('baseline-v6/plans.json'))
function variant(name) {
  const p = structuredClone(base[1])
  if (name === 'pikeLine')
    p.rules.splice(-1, 0, { group: 'pike', mode: 'hold', at: [-4, 0], cols: 12, until: 27 })
  if (name === 'guardLine')
    Object.assign(
      p.rules.find((r) => r.group === 'guard'),
      { mode: 'hold', at: [-4, 0], cols: 14, until: 27 },
    )
  if (name === 'bowKite')
    Object.assign(
      p.rules.find((r) => r.group === 'bow'),
      { mode: 'kite', range: 14 },
    )
  if (name === 'bowAdvance')
    Object.assign(
      p.rules.find((r) => r.group === 'bow'),
      { mode: 'attack' },
    )
  if (name === 'centerHold')
    p.rules.splice(-1, 0, { group: 'pike', mode: 'hold', at: [-10, 0], cols: 12, until: 30 })
  if (name === 'direct') p.rules = p.rules.filter((r) => r.mode !== 'move')
  if (name === 'noFocus') p.rules.find((r) => r.target === 'lord').target = 'nearest'
  if (name === 'guardNearest') p.rules.find((r) => r.target === 'bow').target = 'nearest'
  if (name === 'noEscort') p.rules = p.rules.filter((r) => r.anchor !== 'lord')
  return p
}
function match({ plan, enemy, seed, formation }) {
  const other = base[enemy],
    counts = formations[formation]
  const { b: a, episodes } = workerData[0].job.track
    ? tracked(seed, plan, other, counts)
    : { b: finish(init(seed, plan, other, counts)) }
  const b = finish(init(seed, other, plan, counts))
  assert.deepEqual(b.result, { ...a.result, winner: a.result.winner < 0 ? -1 : 1 - a.result.winner })
  for (let i = 0; i < 100; i++) {
    const u = a.units[i],
      v = b.units[(i + 50) % 100]
    assert(u.hp === v.hp && u.x === -v.x && u.z === -v.z && u.dead === v.dead)
  }
  const before = a.units.filter((u) => !u.dead || u.dead > 400)
  const hits = a.events.filter((e) => e[4] && a.units[e[2]].team === 0)
  return {
    enemy,
    seed,
    formation,
    ...a.result,
    episodes,
    reinforcementOrders: ['机动补位', '择机增援'].includes(plan.name)
      ? a.decisions.filter((d) => d.groups.some((g) => g.team === 0 && [5, 6].includes(g.id))).length
      : null,
    retreats:
      plan.name === '机动补位'
        ? a.decisions.filter((d) => d.groups.some((g) => g.team === 0 && g.id === 7)).length
        : null,
    recalls: a.decisions
      .filter((d) =>
        d.groups.some((g) => !g.team && g.mode === 'move' && g.ids.some((id) => a.units[id].k === 3)),
      )
      .map((d) => d.tick),
    chargeEvents: hits.filter((e) => e[1].startsWith('charge')).map((e) => [e[0], e[2]]),
    margin20: before.reduce((s, u) => s + u.sign, 0),
    charges: hits.filter((e) => e[1].startsWith('charge')).length,
    firstLord: hits.find((e) => a.units[e[3]].k === 5)?.[0] ?? null,
    byRole: [0, 1, 2, 3, 4, 5].map((k) =>
      hits.filter((e) => a.units[e[2]].k === k && a.units[e[3]].k === 5).reduce((s, e) => s + e[4], 0),
    ),
  }
}
if (!isMainThread) {
  for (const { i, job } of workerData) parentPort.postMessage({ i, value: match(job) })
} else {
  const file = process.argv[2],
    noRecall = process.argv.includes('--no-recall')
  const jobs = []
  const add = (name, plan, formation, enemies, seeds) => {
    for (const enemy of enemies)
      for (const seed of seeds)
        jobs.push({ name, plan, formation, enemy, seed, track: file === '--dispatch' })
  }
  const holdout = file === '--holdout'
  if (file === '--dispatch') {
    for (const key of Object.keys(formations))
      for (const name of ['response', 'relief'])
        add(name, JSON.parse(readFileSync(name + '.json')), key, [0, 1, 2, 3], [101, 102, 103, 104])
  } else if (file === '--local') {
    for (const key of Object.keys(formations))
      for (const name of ['reserve', 'group-response', 'response']) {
        add(name, JSON.parse(readFileSync(name + '.json')), key, [0, 1, 2, 3], [91, 92, 93, 94])
      }
  } else if (holdout) {
    const reserve = JSON.parse(readFileSync('reserve.json'))
    const group = JSON.parse(readFileSync('baseline-v6/group-recall.json'))
    const off = structuredClone(reserve)
    off.rules[4].if = 0
    for (const [name, p] of Object.entries({ group, off, reserve }))
      for (const key of Object.keys(formations)) add(name, p, key, [0, 1, 2, 3], [71, 72, 73, 74])
  } else if (!file) {
    for (const name of [
      'standard',
      'direct',
      'noFocus',
      'guardNearest',
      'noEscort',
      'infantry',
      'mounted',
      'bows',
      'pikeLine',
      'guardLine',
      'bowKite',
      'bowAdvance',
      'centerHold',
    ])
      add(name, variant(name), formations[name] ? name : 'standard', [0, 2, 3], [31, 32, 33, 34, 35, 36])
  } else {
    const p = JSON.parse(readFileSync(file))
    if (noRecall) {
      const recall = p.rules.find((r) => r.group === 'lance' && r.mode === 'move')
      assert(recall)
      recall.if = 0
    }
    for (const key of Object.keys(formations)) add(key, p, key, [0, 1, 2, 3], [41, 42, 43, 44, 45, 46])
  }
  const rows = [],
    n = Math.min(6, availableParallelism())
  await Promise.all(
    Array.from(
      { length: n },
      (_, k) =>
        new Promise((resolve, reject) => {
          const workerData = jobs.map((job, i) => ({ job, i })).filter((o) => o.i % n === k)
          const w = new Worker(new URL(import.meta.url), { workerData })
          w.on('message', ({ i, value }) => {
            rows[i] = { name: jobs[i].name, ...value }
          })
          w.on('error', reject)
          w.on('exit', (code) => (code ? reject(Error('worker ' + code)) : resolve()))
        }),
    ),
  )
  assert.equal(rows.filter(Boolean).length, jobs.length)
  const summary = []
  for (const [name, list] of Map.groupBy(rows, (r) => r.name)) {
    const wins = list.filter((r) => r.winner === 0).length,
      draws = list.filter((r) => r.winner === -1).length
    const mean = (f) => +(list.reduce((a, r) => a + f(r), 0) / list.length).toFixed(2)
    summary.push({
      name,
      wins,
      draws,
      losses: list.length - wins - draws,
      vs: [0, 1, 2, 3].map((id) => list.filter((r) => r.enemy === id && r.winner === 0).length),
      margin20: mean((r) => r.margin20),
      charges: mean((r) => r.charges),
    })
  }
  console.table(summary)
  writeFileSync(
    file === '--dispatch'
      ? 'dispatch-results.json'
      : file === '--local'
        ? 'local-results.json'
        : holdout
          ? 'holdout.json'
          : noRecall
            ? 'no-recall.json'
            : file?.includes('group-recall')
              ? 'group-recall.json'
              : file
                ? 'validation.json'
                : 'diagnosis.json',
    JSON.stringify({ formations, summary, rows }, null, 2),
  )
}
