import assert from 'node:assert/strict'
import { writeFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Vector3 as V } from 'three'
import { previous, current, stage, sha, output, prior } from './stage.mjs'
import { open, pose, annotate } from './metrics.mjs'
import { inspectBlade, pierces } from './contact.mjs'
import { free, shots } from './cases.mjs'
const source = stage()
const { trials } = await import(pathToFileURL(resolve(previous, 'combat-lab/trial/cases.js')))
const raw = readFileSync('.experiments/closing-motion-1797681984761/poses.json')
const anchors = JSON.parse(raw).samples.filter((p) => p.v === 'I' && p.mode === 'cut')
const fast = process.argv.includes('fast')
const rate = 16
const old = await open(previous),
  next = await open(current),
  game = await open('.')
const dist = (a, b) => 1e3 * Math.hypot(...a.map((x, i) => x - b[i]))
const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length
const max = (a, k) => (a.length ? Math.max(...a.map((p) => p[k] ?? 0)) : null)
const report = {
  build: source.build,
  reference: prior.build,
  game: source.game,
  engine: source.engine,
  node: process.version,
  raw: sha(raw),
  rate,
  runs: {},
  contacts: [],
  lanes: {},
}
function info(rows, w) {
  const lock = rows.filter((p) => p.t > w - 3 && p.t <= w)
  const back = rows.filter((p) => p.t > w)
  const cuts = lock.filter((p) => p.across > 1)
  const contact = rows.filter((p) => p.surface)
  const crossed = contact.filter((p) => p.surface.centre || p.surface.edge || p.surface.back)
  const cos = cuts.length ? avg(cuts.map((p) => Math.abs(p.cos))) : null
  const valid = rows.filter((p) => p.disc)
  const heel = rows.find((p) => p.t === w - 1.1875)
  const mid = rows.find((p) => p.t === w - 0.4375)
  return {
    count: rows.length,
    clip: rows.find((p) => p.t === w)?.clip,
    cos,
    edge: cuts.length ? avg(cuts.map((p) => p.cos)) : null,
    maxWrist: max(lock, 'roll'),
    localAt11875: heel?.roll,
    localAt04375: mid?.roll,
    backWrist: max(back, 'roll'),
    backTurn: max(back, 'turn'),
    backStep: max(back, 'step'),
    maxTurn: max(rows, 'turn'),
    maxDisc: max(valid, 'swing'),
    length: Math.max(...rows.map((p) => Math.abs(dist(p.grip, p.tip) - Math.hypot(152, 933)))),
    socket: Math.max(...rows.map((p) => dist(p.grip, p.hand))),
    shieldCrossings: crossed.length,
    axis: crossed.filter((p) => p.surface.centre).length,
    crossRange: crossed.length ? [crossed[0].t, crossed.at(-1).t] : null,
  }
}
function run(name, c, from, to, targets = [], checkSurface = false, live = false) {
  const out = (report.runs[name] = { name, c, from, to })
  let a
  for (const [version, rig] of live
    ? [['game', game]]
    : [
        ['old', old],
        ['next', next],
      ]) {
    const session = rig.setup(c)
    const b = session.trial
    if (!live) {
      if (a) {
        assert.deepEqual(a.report, b.report)
        assert.deepEqual(a.notes, b.notes)
        assert.deepEqual(a.history, b.history)
        assert.deepEqual(a.tape.events, b.tape.events)
      } else a = b
    }
    out.input = b.input
    out.hash = sha(JSON.stringify(b.report ?? b.log))
    out.events = b.tape.events
    const rows = []
    for (let i = rate * from; i <= rate * to; i++) {
      const f = session.at(i / rate),
        r = pose(f, i / rate)
      if (checkSurface && r.t >= c.w - 3 && r.t <= c.w + 5) {
        const other = f.pick(c.target ?? (c.id === 0 ? 2 : 0))
        r.surface = inspectBlade(f, other.shield)
      }
      rows.push(r)
    }
    annotate(rows)
    const stats = info(rows, c.w)
    out[version] = { stats, rows }
    for (const p of targets) {
      const f = session.at(p.t),
        r = pose(f, p.t)
      const error = dist(r.tip, p.predicted)
      const surface = inspectBlade(f, f.pick(p.id === 0 ? 2 : 0).shield)
      if (version === 'old') assert(Math.abs(p.error - error) < 0.22, name + ' baseline')
      if (version === 'next')
        assert(!surface.centre && !surface.edge && !surface.back, name + ' first contact')
      report.contacts.push({ name, version, frame: r, ref: p.predicted, surface, error })
    }
    if (!fast) {
      for (const t of [to, c.w - 1.1875, c.w + 0.25, from, c.w - 0.4375]) {
        const ref = rows[(t - from) * rate],
          p = pose(session.at(t), t)
        for (const k of ['grip', 'tip', 'bevel', 'normal', 'left'])
          assert(dist(ref[k], p[k]) < 0.01, name + ' seek ' + t + ' ' + k)
        if (ref.disc) assert(dist(ref.disc.face, p.disc.face) < 0.01, name + ' seek shield')
      }
    }
    assert(
      stats.socket < 0.012 && stats.length < 0.05,
      name + ' ' + version + ' blade ' + stats.length + ' socket ' + stats.socket,
    )
    if (version !== 'old' && name !== 'observe02') {
      assert(!rows.some((r) => r.clip === 'Act_02/upper'), name + ' disabled take')
      if (checkSurface) assert.equal(stats.shieldCrossings, 0, name + ' shield crossings')
    }
    if (version === 'game' && name === 'game-ranks1') assert.equal(stats.clip, 'Act_03/upper')
    session.dispose()
  }
  const print = (k) =>
    [out.old?.stats, out.next?.stats ?? out.game.stats].map((v) => v?.[k]?.toFixed(2) ?? '-').join('/')
  console.log(name, ...['cos', 'maxWrist', 'backWrist', 'maxTurn', 'maxDisc', 'shieldCrossings'].map(print))
}
for (const p of anchors)
  run(p.key + p.id, { key: p.key, id: p.id, w: p.key === 'softHit' ? 12 : 9 }, 0, 20, [p], true)
for (const [id, n] of [
  [0, 1],
  [1, 3],
  [3, 4],
  [4, 5],
])
  run('free' + n, free(trials, id), 0, 22)
run('shield', { key: 'front', id: 2, w: 9 }, 0, 20)
run('walk', { key: 'walk', id: 0, w: 24 }, 0, 35)
run('strike', shots(trials).at(-1), 0, 22)
run('mutual', { key: 'duel', id: 0, w: 52 }, 43, 64)
run('mirror', { key: 'front', reverse: true, w: 9, id: 2 }, 0, 20, [], true)
if (!fast) {
  for (const id of [1, 3, 4]) {
    const c = free(trials, id)
    c.input.blue[0][0] = 0
    run('facing' + id, { ...c, target: id + 2 }, 0, 22, [], true)
  }
  // Only the diagnostic state copy carries 02. No trial chooses it.
  run('observe02', { key: 'front', id: 0, clip: 2, w: 9 }, 4, 20)
  for (const key of ['shiftRow', 'lane']) run(key, { key, id: 1, w: 22 }, 13, 33)
  const input = structuredClone(trials.front.input)
  input.rules[0].rules = [{ group: 'lord', mode: 'attack' }]
  input.blue = [[0, -50.55, 0, 0]]
  input.ticks = 26
  run('commander', { input, id: 1, w: 6 }, 0, 18)
  for (const [key, id, w] of [
    ['front', 0, 6],
    ['front', 2, 6],
    ['ranks', 1, 15],
    ['ranks', 4, 15],
    ['trading', 0, 6],
  ])
    run('game-' + key + id, { key, id, w, ticks: w + 13 }, 0, w + 12, [], false, true)
  for (const [key, id, w] of [
    ['shiftRow', 4, 24],
    ['lane', 4, 24],
    ['lane', 4, 72],
    ['closePike', 0, 11],
  ]) {
    const sample = (report.lanes[key + w] = {})
    for (const [tag, rig] of [
      ['old', old],
      ['next', next],
    ]) {
      const session = rig.setup({ key, id })
      const rows = []
      for (let i = (w - 4) * 8; i <= Math.min(w + 10, session.trial.last) * 8; i++) {
        const f = session.at(i / 8),
          tip = f.p.weapon.tip
        const eye = tip.clone().set(f.unit.x + 1.4, 2.25, f.unit.z + 4)
        const overlap = [],
          hidden = []
        for (const unit of f.b.units) {
          if (unit.k !== 0 || unit.team !== f.unit.team || !unit.hp) continue
          const p = f.pick(unit.id)
          if (!p.shield) continue
          if (pierces(p.shield, f.p.left, tip)) overlap.push(unit.id)
          if (pierces(p.shield, eye, tip)) hidden.push(unit.id)
        }
        rows.push({ t: i / 8, tip: tip.toArray(), overlap, hidden })
      }
      const hit = session.trial.notes.find((n) => n.id === id && n.end === w && n.hit?.t)
      const tip = hit && session.at(hit.hit.t).p.weapon.tip.toArray()
      sample[tag] = { rows, hit, tip }
      session.dispose()
    }
    if (key === 'closePike') assert(dist(sample.old.tip, sample.next.tip) < 0.01)
    assert(
      sample.next.rows.every((p) => !p.overlap.length),
      key + ' friendly shield',
    )
    console.log(
      key,
      w,
      ...Object.values(sample).map((x) => [
        x.rows.filter((p) => p.overlap.length).length,
        x.rows.filter((p) => p.hidden.length).length,
      ]),
    )
  }
}
console.log(
  'Contact mm',
  report.contacts.map((p) => [p.name, p.version, p.error.toFixed(2)]),
)
const mean = (tag) => avg(report.contacts.filter((r) => r.version === tag).map((r) => r.error))
assert(mean('next') < mean('old'))
for (const n of [1, 3, 5]) {
  const { old, next } = report.runs['free' + n]
  assert(
    next.stats.cos > 0.9 &&
      next.stats.maxWrist < old.stats.maxWrist &&
      next.stats.backWrist < old.stats.backWrist,
  )
  assert(next.stats.edge * (n === 3 ? -1 : 1) > 0.9)
}
const at = (name, t) => report.runs[name].next.rows.find((p) => p.t === t).disc.local
assert(at('walk', 8)[1] > at('walk', 0)[1] + 0.15)
assert(
  at('shield', 8)[0] > at('shield', 9.5625)[0] + 0.03 && at('shield', 12)[0] > at('shield', 9.5625)[0] + 0.03,
)
assert(at('strike', 9)[0] > at('strike', 6)[0] + 0.3)
if (!fast) assert.deepEqual(report.runs.commander.old.rows, report.runs.commander.next.rows)
writeFileSync(
  join(output, fast ? 'draft.json' : 'tracks.json'),
  JSON.stringify(report, (_, v) => (typeof v === 'number' ? +v.toFixed(8) : v)),
)
