// Same I inputs, same first positive sweep endpoint as converge/checks/motion.mjs.
// Only the tests and the film overlay have access to the logical weapon.
import { open, samples } from './inspect.mjs'
import { readPose, stats } from './metrics.mjs'
import { stage, lastReview, previous, current, output, sha } from './stage.mjs'
import { Vector3 as V, Ray } from 'three'
import { writeFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const stamp = stage()
const old = lastReview()
const load = (f) => import(pathToFileURL(resolve(current, 'combat-lab', f)))
const { trials, mirror } = await load('trial/cases.js')
const { frame } = await load('fit/shape.js')
const initial = await open(join(previous, 'lab')),
  edited = await open(current)
const fast = process.argv.includes('fast')
const original = JSON.parse(readFileSync(join(previous, 'tracks.json')))
assert.equal(original.build, old.build)
const anchor = samples.find((s) => s.key === 'closePike')
const start = original.runs.closePike11.newContact
const mm = (a, b) => 1000 * new V(...a).distanceTo(new V(...b))
const cache = new WeakMap()
// Ray from the actual front hand to its tip against rendered shield triangles.
// Positive = still in front. Null denotes a line going clear of the disk.
function faceGap(f, shield) {
  const g = shield.mesh.geometry
  if (!cache.has(g)) {
    const points = Array.from({ length: g.attributes.position.count }, (_, i) =>
      new V().fromBufferAttribute(g.attributes.position, i),
    )
    const tri = g.index ? Array.from(g.index.array, (i) => points[i]) : points
    cache.set(g, tri)
  }
  const tr = cache.get(g),
    inv = shield.mat.clone().invert()
  const hand = f.p.left.clone().applyMatrix4(inv),
    tip = f.p.weapon.tip.clone().applyMatrix4(inv)
  const ray = new Ray(hand, tip.clone().sub(hand).normalize()),
    pt = new V()
  let gap = Infinity
  for (let i = 0; i < tr.length; i += 3)
    if (ray.intersectTriangle(tr[i], tr[i + 1], tr[i + 2], false, pt))
      gap = Math.min(gap, pt.distanceTo(hand))
  return Number.isFinite(gap) ? (gap - hand.distanceTo(tip)) * 1000 : null
}
const results = []
const tracks = {}
const round = (v) => (v == null ? null : +v.toFixed(2))
for (const distance of [1, 0.94, 0.98, 1.04, 1.1, 1.16, 1.2, 1.24, 1.28, 1.34, 1.4, 1.46]) {
  const base = structuredClone(trials.closePike.input)
  base.blue[0][1] = distance
  for (const reverse of fast ? [false] : [false, true]) {
    const input = reverse ? mirror(base) : base,
      id = reverse ? 2 : 0
    const a = initial.setup(input, id),
      b = edited.setup(input, id)
    const hit = a.trial.notes.find((n) => n.id === id && n.hit)
    assert(
      hit.hit.outer === 'shield' && ['shield', 'bind'].includes(hit.code),
      'first sweep must meet shield',
    )
    assert.deepEqual(a.trial.report, b.trial.report)
    assert.deepEqual(a.trial.history, b.trial.history)
    assert.deepEqual(a.trial.tape.events, b.trial.tape.events)
    assert.deepEqual(a.trial.notes, b.trial.notes)
    const { t } = hit.hit,
      W = hit.end,
      tick = hit.tick
    const ref = frame(a.trial.tape.seek(tick).units[id], [], tick, t - tick + 1).path[2]
    const hitFrame = b.frame(t),
      priorFrame = a.frame(t)
    const oldPose = readPose(priorFrame, t, true),
      newPose = readPose(hitFrame, t, true)
    oldPose.faceGap = faceGap(priorFrame, priorFrame.other(hit.target).shield)
    newPose.faceGap = faceGap(hitFrame, hitFrame.other(hit.target).shield)
    assert(newPose.bounds[2] > 0, 'shaft clearance at first sweep')
    if (distance === 1 && !reverse) {
      assert.equal(t, anchor.t)
      assert(mm(ref, anchor.predicted) < 0.001)
      assert(mm(oldPose.tip, start.tip) < 0.001)
    }
    const rows = []
    for (let i = 0; i <= a.trial.last * 8; i++) {
      const time = i / 8,
        f = b.frame(time)
      const r = readPose(f, time, !fast || i % 12 === 0)
      if (!fast || distance === 1) r.faceGap = faceGap(f, f.other(hit.target).shield)
      if (time >= W - 3 && time < t) {
        const target = frame(f.u, [], f.b.tick, time - f.b.tick + 1).path[2]
        r.error = mm(r.tip, target)
        r.priorError = mm(a.frame(time).p.weapon.tip.toArray(), target)
      }
      rows.push(r)
    }
    const s = stats(rows, W)
    assert(
      s.maxShift < 0.00001 && s.spacing < 0.01 && s.off < 0.05 && s.length < 0.05,
      'rigid shaft and locked grip',
    )
    const lock = rows.filter((r) => r.error != null)
    const mean = (k) => lock.reduce((sum, r) => sum + r[k], 0) / lock.length
    const visible = [...rows, newPose].filter((r) => Number.isFinite(r.faceGap))
    const record = {
      distance,
      reverse,
      code: hit.code,
      t,
      grip: s.grip,
      prior: mm(oldPose.tip, ref),
      now: mm(newPose.tip, ref),
      // The contact of the swept volumes is distinct from either endpoint.
      priorPoint: mm(oldPose.tip, hit.hit.point),
      nowPoint: mm(newPose.tip, hit.hit.point),
      beforeMean: mean('priorError'),
      nowMean: mean('error'),
      bend: s.bend,
      turn: s.turn,
      at: s.angleTime,
      margin: s.margin,
      gap: visible.length ? Math.min(...visible.map((r) => r.faceGap)) : null,
    }
    results.push(record)
    tracks[distance + '-' + id] = {
      input,
      id,
      report: sha(JSON.stringify(b.trial.report)),
      W,
      hit,
      ref,
      oldPose,
      newPose,
      rows,
      summary: s,
    }
    a.dispose()
    b.dispose()
  }
}
console.table(
  results
    .filter((r) => !r.reverse)
    .map((r) =>
      Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? round(v) : v])),
    ),
)
for (const r of results) {
  const tag = r.distance + ' m, reverse=' + r.reverse
  assert(r.now < 20 && r.now < r.prior && r.nowMean < 20, tag + ' tip alignment')
  assert(r.nowPoint < 50 && r.nowPoint < r.priorPoint, tag + ' sweep contact')
  assert(r.bend < 30 && r.turn < 8 && r.margin > 0, tag + ' wrists and mesh clearance')
  if (!fast) assert(Number.isFinite(r.gap) && r.gap >= 0, tag + ' shield surface')
}
if (!fast) {
  writeFileSync(
    join(output, 'shield.json'),
    JSON.stringify(
      {
        build: stamp.build,
        previous: old.build,
        engine: stamp.engine,
        node: process.version,
        results,
        tracks,
      },
      (_, v) => (typeof v === 'number' ? +v.toFixed(8) : v),
    ),
  )
}
