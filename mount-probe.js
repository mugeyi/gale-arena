// Read the v23 trajectories without changing their outcomes. The diagnostics
// stop a rider's hypothetical budget at the first casualty or the original
// end of observation. Never use this as evidence of v24 survival.
import { Worker, parentPort, isMainThread, workerData } from 'node:worker_threads'
import { sources, studyKey } from './source-inputs.js'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { init, step, report, stats } from './baseline-v23/sim.js'
import { plans, presets } from './baseline-v23/orders.js'
import { profile } from './baseline-v23/cavalry.js'
import { melee, silhouette } from './baseline-v23/conditions.js'
import { arrowPoint, closePoint, recipient } from './mount-contact.js'
const src = JSON.parse(readFileSync('bows-v23/after.json')).rows
const folder = '.experiments/probe/'
const spans = [0.32, 0.43, 0.54, 0.66]
const budgets = [
  [106, 78, 144, 44],
  [110, 80, 146, 55],
  [113, 82, 150, 66],
]
function probe({ i, j, seed, field, slopes, hashes, index }) {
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
  const live = b.units.filter((u) => u.mounted)
  const contacts = []
  let cursor = 0
  const distance = (a, z) => Math.hypot(a.x - z.x, a.z - z.z)
  while (!b.result) {
    const arrows = b.arrows.filter((a) => a.end === b.tick + 1)
    step(b)
    while (cursor < b.events.length) {
      const [t, kind, id, to, n] = b.events[cursor++]
      if (!n || !b.units[to].mounted) continue
      const v = b.units[to],
        u = b.units[id]
      const arrow = kind.startsWith('arrow')
      const a = arrow ? arrows.find((a) => a.id === id) : null
      const point = arrow ? arrowPoint(v, a) : closePoint(u, v, profile(u, stats[u.k])[2])
      if (arrow) assert(distance(v, a) < silhouette(v, a))
      const raw = arrow ? a.power : melee(u, v, distance(u, v))[1]
      contacts.push({
        t,
        id,
        to,
        k: u.k,
        v: v.k,
        kind: kind.split('-')[0],
        point,
        n,
        raw,
        block: kind.endsWith('-block'),
      })
    }
  }
  assert.equal(
    createHash('sha256')
      .update(JSON.stringify(report(b)))
      .digest('hex'),
    hashes[0].state,
  )
  return { index, members: live.map((u) => [u.id, u.k, !!u.dead]), contacts }
}
function tally(rows, span) {
  const counts = {}
  const events = rows.flatMap((r) => r.contacts)
  for (const v of events) {
    const actor =
      v.kind === 'arrow'
        ? 'arrow'
        : v.kind === 'charge' || v.kind === 'checked'
          ? 'charge'
          : v.kind === 'brace'
            ? 'brace'
            : 'other'
    for (const key of ['all', actor, 'from' + v.k, 'to' + v.v, v.block ? 'blocked' : 'open']) {
      const s = (counts[key] ??= { n: 0, mount: 0 })
      s.n++
      if (recipient(v.point, span) === 'mount') s.mount++
    }
  }
  function observe(budget) {
    const byRole = {}
    for (const r of rows) {
      const pairs = new Map(
        r.members.map(([id, k, died]) => [id, { k, man: budget[k - 3], mount: budget[3], died }]),
      )
      for (const h of r.contacts) {
        const p = pairs.get(h.to)
        if (p.first && p.first !== h.t) continue
        if (recipient(h.point, span) === 'mount') p.mount -= h.raw
        else p.man -= h.n
        if (p.mount <= 0 || p.man <= 0) p.first = h.t
      }
      for (const p of pairs.values()) {
        const s = (byRole[p.k] ??= {
          total: 0,
          originalDeaths: 0,
          mount: 0,
          person: 0,
          both: 0,
          neither: 0,
        })
        s.total++
        if (p.died) s.originalDeaths++
        s[p.mount <= 0 ? (p.man <= 0 ? 'both' : 'mount') : p.man <= 0 ? 'person' : 'neither']++
      }
    }
    return { budget, byRole }
  }
  return { span, counts, samples: budgets.map(observe) }
}
if (!isMainThread) {
  for (const i of workerData) parentPort.postMessage(probe(src[i]))
} else {
  mkdirSync(folder, { recursive: true })
  let rows = []
  const cache = folder + 'points.json'
  const key = () => studyKey(sources(['mount-probe.js']), src)
  const fingerprint = key()
  if (process.argv.includes('--read')) {
    const saved = JSON.parse(readFileSync(cache))
    assert.equal(saved.fingerprint, fingerprint, 'stale probe data')
    rows = saved.rows
  }
  else {
    await Promise.all(
      [0, 1, 2, 3].map(
        (worker) =>
          new Promise((resolve, reject) => {
            const w = new Worker(new URL(import.meta.url), {
              workerData: src.map((r, i) => i).filter((i) => i % 4 === worker),
            })
            w.on('message', (m) => {
              rows.push(m)
              if (rows.length % 18 === 0) console.log(rows.length, '/144')
            })
            w.on('error', reject)
            w.on('exit', (code) => (code ? reject(Error('worker ' + code)) : resolve()))
          }),
      ),
    )
    rows.sort((a, b) => a.index - b.index)
    assert.deepEqual(
      rows.map((r) => r.index),
      src.map((r) => r.index),
    )
    assert.equal(key(), fingerprint)
    writeFileSync(cache, JSON.stringify({fingerprint, rows}))
  }
  const profile = spans.map((s) => tally(rows, s))
  writeFileSync(folder + 'probe.json', JSON.stringify(profile, null, 2) + '\n')
  for (const s of profile) {
    console.log(
      s.span,
      Object.fromEntries(
        Object.entries(s.counts).map(([k, v]) => [k, Math.round((100 * v.mount) / v.n)]),
      ),
    )
    if (s.span === 0.43) console.log(JSON.stringify(s.samples))
  }
}
