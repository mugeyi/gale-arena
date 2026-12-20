// Compare the last reviewed actors to this build. The staged simulator,
// event stream, unit IDs, input and camera clock must agree on both sides.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { Vector3 as V } from 'three'
import { open } from '../sword-shield/metrics.mjs'
import { readPose, stats } from '../short-grip/metrics.mjs'
import { pierces, inspectBlade } from '../sword-shield/contact.mjs'
import { points } from '../bow-release/points.mjs'
import { cases, contact } from '../lance-contact/cases.mjs'
import { clearance } from '../lance-contact/neck.mjs'
import { stage, previous, current, output, sha } from './stage.mjs'
import { archive, references } from './cases.mjs'
const source = stage()
const old = await open(previous),
  edited = await open(current)
const get = (f) => import(pathToFileURL(join(previous, f)))
const { trials } = await get('combat-lab/trial/cases.js')
const { weapon, arrowAt } = await get('combat-lab/flight/space.js')
const { display } = await get('combat-lab/timeline.js')
const casesI = cases(trials)
const deg = 180 / Math.PI,
  mm = (a, b) => a.distanceTo(b) * 1000
const v = (p) => new V(...p)
const summary = [],
  tracks = [],
  failures = []
function compare(c, test) {
  const signature = (x) => sha(JSON.stringify([x.trial.tape.events, x.trial.notes, x.trial.report]))
  const a = old.setup(c),
    b = edited.setup(c)
  const sig = signature(a)
  assert.equal(sig, signature(b))
  const before = test(a),
    after = test(b)
  const row = {
    key: c.key,
    id: c.id,
    case: c.side ?? c.clip ?? null,
    signature: sig,
    old: before.summary,
    now: after.summary,
  }
  const { input, ...desc } = c
  tracks.push({ c: desc, old: before.frames, now: after.frames })
  summary.push(row)
  a.dispose()
  b.dispose()
  return row
}
const check = (ok, msg) => {
  if (!ok) failures.push(msg)
}
function pike(x, c, W) {
  const { id, key } = c
  const rows = []
  let across = 0,
    hidden = 0,
    tests = 0
  for (let t = Math.max(0.125, W - 12); t <= Math.min(x.trial.last, W + 11); t += 0.125) {
    const g = x.at(t),
      { p, b, unit: u } = g,
      root = p.root,
      point = (k) => root.getObjectByName(k).getWorldPosition(new V())
    if (p.weapon?.kind !== '长枪') continue
    const row = readPose({ p, b, u, root, point }, t, true)
    rows.push(row)
    if (id === 4 && t >= W - 4 && t <= W + 10)
      for (const e of b.units)
        if (e.k === 0 && e.team === u.team && e.hp) {
          const sh = g.pick(e.id).shield
          if (!sh) continue
          tests++
          if (pierces(sh, p.left, p.weapon.tip)) across++
          if (pierces(sh, new V(u.x + 1.4, 2.25, u.z + 4), p.weapon.tip)) hidden++
        }
  }
  return {
    frames: rows,
    summary: { kind: 'grip', W, n: rows.length, ...stats(rows, W), tests, across, hidden },
  }
}
function release(x, c, w) {
  const a = x.trial.tape.seek(w).arrows.find((a) => a.start === w && a.id === c.id)
  const frames = []
  let peak = 0,
    gap = 0,
    jump = 0,
    minimum = Infinity,
    handStep = 0,
    wrist = 0,
    last
  for (const d of [-1e-5, 0, 1e-5, ...Array.from({ length: 32 }, (_, i) => (i + 1) / 32)]) {
    const t = w + d,
      y = x.at(t)
    y.b = display(x.trial, y.b, t, true)
    const p = points(y, t)
    const ref = d >= 0 ? v(arrowAt(a, t)) : null
    const rot = y.p.root.getObjectByName('HandL').quaternion.clone()
    const error = ref && mm(p.tip, ref)
    if (ref) peak = Math.max(peak, error)
    if (d <= 0.64) gap = Math.max(gap, p.gap * 1000)
    if (last) {
      if (d <= 1e-5) jump = Math.max(jump, mm(p.tip, last.tip), mm(p.tail, last.tail))
      else {
        minimum = Math.min(minimum, 1000 * p.tip.clone().sub(last.tip).dot(last.axis))
        handStep = Math.max(handStep, mm(p.handle, last.handle))
        wrist = Math.max(wrist, deg * rot.angleTo(last.rot))
      }
    }
    frames.push({
      d,
      error,
      ref: ref?.toArray(),
      tip: p.tip.toArray(),
      tail: p.tail.toArray(),
      gap: p.gap * 1000,
      string: p.string.toArray(),
      handle: p.handle.toArray(),
    })
    if (d !== 1e-5) last = { ...p, rot }
  }
  return {
    frames,
    summary: {
      kind: 'release',
      w,
      first: frames[1].error,
      half: frames.find((f) => f.d === 0.5).error,
      one: frames.at(-1).error,
      peak,
      gap,
      jump,
      minimum,
      handStep,
      wrist,
    },
  }
}
function riding(x, c) {
  const { event, field } = contact(x.trial, c.id),
    T = event.hit.t,
    W = field.end
  const frames = []
  let peak = 0,
    wrist = 0,
    gap = Infinity,
    last
  const times = Array.from({ length: 105 }, (_, i) => W - 3.5 + i / 16)
  for (const t of [...times, T]) {
    const y = x.at(t),
      p = y.p
    const ref =
      t >= field.open && t <= T
        ? v(weapon(field, x.trial.tape.seek(y.b.tick).units[c.id], t, t - y.b.tick + 1).blade.b)
        : null
    const error = ref ? mm(p.weapon.tip, ref) : null
    if (ref) peak = Math.max(peak, error)
    const rot = p.root.getObjectByName('HandR').quaternion.clone()
    if (last && t !== T) wrist = Math.max(wrist, deg * rot.angleTo(last))
    last = rot
    const dist = clearance(y.group.getObjectByName('Mount-' + c.id), p.weapon.mat).clearance
    gap = Math.min(gap, dist)
    frames.push({ t, error, tip: p.weapon.tip.toArray(), ref: ref?.toArray(), dist })
  }
  return {
    frames,
    summary: {
      kind: 'lance',
      T,
      W,
      first: frames.at(-1).error,
      open: frames.find((f) => f.t === field.open).error,
      peak,
      gap,
      wrist,
    },
  }
}
function blade(x) {
  let last,
    turn = 0,
    cross = 0
  const frames = []
  for (let t = 4; t <= 20; t += 1 / 16) {
    const y = x.at(t),
      r = y.p.root.getObjectByName('HandR').quaternion.clone()
    if (last) turn = Math.max(turn, deg * r.angleTo(last))
    last = r
    for (const u of y.b.units) {
      if (u.team === y.unit.team || !u.hp || u.k !== 0) continue
      const sh = y.pick(u.id).shield
      if (sh) {
        const d = inspectBlade(y, sh)
        if (d.centre || d.edge || d.back) cross++
      }
    }
    frames.push({ t, tip: y.p.weapon.tip.toArray(), rot: r.toArray() })
  }
  return { frames, summary: { kind: 'blade', turn, cross } }
}
for (const r of references) {
  const { key, id, t, mode } = r
  const c = { key, id }
  if (mode === 'release' || mode === 'charge' || mode === 'point') continue
  const row = compare(c, (x) => {
    const y = x.at(t),
      tip = y.p.weapon.tip
    return {
      summary: { kind: mode, t, first: mm(tip, v(r.predicted)) },
      frames: [{ t, tip: tip.toArray(), ref: r.predicted }],
    }
  })
  check(
    row.now.first <= row.old.first + 0.02 && row.now.first < (mode === 'cut' ? 0.01 : 3.5),
    key + ' first',
  )
  console.log(key, id, mode, row.old.first.toFixed(2), row.now.first.toFixed(2))
}
for (const { key, id, t } of [
  ...references.filter((r) => r.mode === 'release'),
  { key: 'rideRight', id: 1, t: 13 },
  { key: 'rideSlow', id: 0, t: 13 },
]) {
  const c = { key, id }
  const { old: a, now: b } = compare(c, (x) => release(x, c, t))
  check(b.gap < 0.02 && b.jump < 0.05 && b.minimum > -0.05 && b.one < 0.02, key + ' handoff')
  if (!['pinch', 'lastHit'].includes(key)) check(b.first < 1 && b.peak < 12, key + ' flight')
  console.log(
    key,
    id,
    'launch',
    ...[a.first, b.first, a.peak, b.peak, b.minimum, b.handStep].map((x) => x.toFixed(2)),
  )
}
for (const [key, id, W] of [
  ['short', 0, 11],
  ['closePike', 0, 11],
  ['packed', 4, 24],
  ['shiftRow', 4, 24],
  ['lane', 4, 24],
  ['lane', 4, 72],
  ['farPike', 0, 11],
  ['lateHeavy', 3, 76],
  ['bothHeavy', 3, 74],
  ['braceCav', 5, 86],
]) {
  const c = { key, id }
  const { old: a, now: b } = compare(c, (x) => pike(x, c, W))
  check(
    b.margin > 0 && b.turn < 18 && b.off < 0.02 && b.length < 0.02 && !b.across && !b.hidden,
    key + ' grip ' + W,
  )
  console.log(key, W, 'grip', a.hidden, b.hidden, b.across, b.margin.toFixed(3), b.turn.toFixed(2))
}
for (const clip of [undefined, 2]) {
  const { now: b } = compare({ key: 'front', id: 0, clip }, blade)
  check(!b.cross && b.turn < 12, 'blade ' + clip)
  console.log('blade', clip, b)
}
for (const c of casesI.slice(0, 8).concat(casesI.slice(16, 18), casesI.slice(21, 25))) {
  const { old: a, now: b } = compare(c, (x) => riding(x, c))
  check(b.gap > 0 && b.peak < 2 && b.first < 2, c.key + ' lance')
  console.log(
    c.key,
    c.id,
    c.side,
    'lance',
    ...[a.peak, b.peak, a.wrist, b.wrist, b.gap].map((x) => x.toFixed(2)),
  )
}
const record = {
  build: source.build,
  previous: source.previous,
  archive: sha(readFileSync(archive)),
  summary,
  failures,
}
writeFileSync(join(output, 'review.json'), JSON.stringify(record, null, 2))
writeFileSync(join(output, 'tracks.json'), JSON.stringify(tracks))
console.log('pairs', summary.length)
assert.deepEqual(failures, [])
