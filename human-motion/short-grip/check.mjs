import { measure, stats } from './metrics.mjs'
import { open, samples } from './inspect.mjs'
import { stage, lab, current, output, sha, raw } from './stage.mjs'
import * as T from 'three'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const stamp = stage()
const old = await open(lab),
  edited = await open(current),
  game = await open('.')
const V = T.Vector3
const cases = [
  ['short', 0, 11],
  ['closePike', 0, 11],
  ['sideRoom', 0, 11],
  ['tail', 0, 11],
  ['packed', 4, 24],
  ['shiftRow', 4, 24],
  ['ranks', 6, 11],
  ['offset', 0, 11],
  ['farPike', 0, 11],
  ['lane', 4, 24],
  ['lane', 4, 72],
  ['lateHeavy', 3, 76],
  ['bothHeavy', 3, 74],
]
const runs = {}
const fast = process.argv.includes('fast')
const summary = []
const live = [
  ['closePike', 0],
  ['staff', 0],
  ['staff', 2],
  ['farPike', 0],
  ['ranks', 6],
  ['shaft', 1],
]
const expected = {
  short11: 1.32,
  closePike11: 1.32,
  packed24: 0.98,
  shiftRow24: 0.98,
  tail11: 0.27,
  sideRoom11: 1.32,
  farPike11: 0,
  'game-closePike-0': 1.32,
  'game-farPike-0': 0,
}
function verify(tag, s) {
  assert(s.maxShift < 0.00001 && s.spacing < 0.01, tag + ' locked grip')
  assert(s.off < 0.05 && s.length < 0.05, tag + ' shaft')
  assert(s.margin > 0 && s.arm > 50, tag + ' mesh clearance ' + s.margin)
  assert(s.farMargin > 0, tag + ' distant mesh clearance ' + s.farMargin)
  for (const value of [s.ahead, s.behind])
    if (value !== null) assert(value > 0, tag + ' friendly torso ' + value)
  assert(Number.isFinite(s.bend) && s.bend < 45, tag + ' bend ' + s.bend)
  if (tag in expected) assert(Math.abs(s.grip - expected[tag]) < 0.00001, tag + ' shift')
}
function save(tag, label, s) {
  const round = (x) => (x == null ? null : +x.toFixed(3))
  summary.push({ tag, label, ...Object.fromEntries(Object.entries(s).map(([k, x]) => [k, round(x)])) })
}
function farMargin(probe, rows) {
  return Math.min(...rows.filter((r, i) => i % 8 === 0).map((r) => measure(probe, r.t, true, true).bounds[2]))
}
for (const [key, id, W] of cases) {
  const tag = key + W
  const a = old.setup(key, id),
    b = edited.setup(key, id)
  assert.deepEqual(a.trial.report, b.trial.report)
  assert.deepEqual(a.trial.history, b.trial.history)
  assert.deepEqual(a.trial.tape.events, b.trial.tape.events)
  const start = Math.max(0, W - 13),
    end = Math.min(W + 12, a.trial.last)
  const record = (runs[tag] = {
    key,
    id,
    W,
    start,
    end,
    input: a.trial.input,
    hash: sha(JSON.stringify(a.trial.report)),
    notes: a.trial.notes.filter((n) => n.id === id).slice(0, 10),
  })
  const s = samples.find((s) => s.key === key && s.id === id && s.t >= start && s.t <= end)
  for (const [label, probe] of [
    ['old', a],
    ['new', b],
  ]) {
    const rows = []
    for (let i = 0; i <= (end - start) * 8; i++) {
      const t = start + i / 8
      rows.push(measure(probe, t, !fast || i % 16 === 0))
    }
    const statsRow = stats(rows, W)
    if (label === 'new') statsRow.farMargin = farMargin(probe, rows)
    if (s) {
      const frame = measure(probe, s.t, true)
      statsRow.tipError = 1000 * new V(...s.predicted).distanceTo(new V(...frame.tip))
      if (label === 'old') assert(Math.abs(statsRow.tipError - s.error) < 0.22, 'baseline ' + key)
      record[label + 'Contact'] = { ...frame, proxy: s.predicted }
    }
    if (!fast)
      for (const tick of [W + 3.5, W - 2.25, W + 0.25, start, W - 1]) {
        const z = measure(probe, tick, false),
          ref = rows.find((r) => r.t === tick)
        for (const field of ['tip', 'tail'])
          assert(new V(...z[field]).distanceTo(new V(...ref[field])) < 0.00001, tag + ' seek ' + tick)
      }
    record[label] = { summary: statsRow, rows }
    save(tag, label, statsRow)
    probe.dispose()
  }
}
for (const [key, id] of live) {
  const a = game.setup(key, id),
    tag = 'game-' + key + '-' + id
  const W = a.trial.log.find((r) => r.id === id && /^(strike|brace)/.test(r.kind)).tick
  const end = W + 12,
    rows = []
  for (let i = 0; i <= end * 8; i++) rows.push(measure(a, i / 8, !fast || i % 16 === 0))
  assert(rows.every((r) => r.grip === undefined))
  const s = stats(rows, W)
  s.farMargin = farMargin(a, rows)
  save(tag, 'game', s)
  runs[tag] = {
    key,
    id,
    W,
    start: 0,
    end,
    input: a.trial.input,
    hash: sha(JSON.stringify(a.trial.log)),
    game: { summary: s, rows },
  }
  a.dispose()
}
console.table(summary)
for (const [tag, r] of Object.entries(runs)) verify(tag, (r.new ?? r.game).summary)
if (!fast) {
  const path = join(output, 'tracks.json')
  writeFileSync(
    path,
    JSON.stringify(
      {
        build: stamp.build,
        engine: stamp.engine,
        game: stamp.game,
        glb: stamp.glb,
        runtime: process.version,
        original: stamp.sealed,
        baseline: sha(readFileSync(raw)),
        summary,
        runs,
      },
      (k, v) => (typeof v === 'number' ? +v.toFixed(8) : v),
    ),
  )
  console.log('Saved', path)
}
