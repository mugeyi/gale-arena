import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import { Matrix4, Quaternion, Vector3 as V } from 'three'
import { open } from '../sword-shield/metrics.mjs'
import { stage, previous, current, output, sha } from './stage.mjs'
import { cases, contact, originals } from './cases.mjs'
import { clearance } from './neck.mjs'

const source = stage()
const load = (dir, file) => import(pathToFileURL(resolve(dir, file)))
const { trials } = await load(previous, 'combat-lab/trial/cases.js')
const { weapon } = await load(previous, 'combat-lab/flight/space.js')
const { motionSample } = await load(current, 'view-motion.js')
const { strideAt, gaitWeights } = await load(current, 'horse-clock.js')
const archive = JSON.parse(readFileSync('.experiments/closing-motion-1797681984761/poses.json')).samples
const a = await open(previous),
  b = await open(current)
const rows = [],
  summary = []
const mm = (p, q) => 1000 * new V(...p).distanceTo(new V(...q))
const xyz = (o) => o.getWorldPosition(new V()).toArray()
const turn = (x, y) => (new Quaternion(...x).angleTo(new Quaternion(...y)) * 180) / Math.PI
const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x))
const frac = (x) => x - Math.floor(x)
function capture(y, ref) {
  const { p, group, unit: u } = y
  const horse = group.getObjectByName('Mount-' + u.id)
  const bone = (name) => p.root.getObjectByName(name)
  const m = p.weapon.mat
  assert.equal(p.weapon.kind, '骑枪')
  const axis = new V(0, 1, 0).transformDirection(m),
    tip = p.weapon.tip.toArray()
  const hand = p.hand.toArray(),
    butt = p.weapon.base.toArray()
  const grip = new V().setFromMatrixPosition(m).toArray()
  assert(Math.abs(mm(tip, butt) - 3846) < 0.01 && mm(grip, hand) < 0.01)
  return {
    tip,
    hand,
    butt,
    gripError: mm(grip, hand),
    axis: axis.toArray(),
    tipError: ref && mm(tip, ref.blade.b),
    handError: ref && mm(hand, ref.hand),
    shoulder: xyz(bone('UpperR')),
    elbow: xyz(bone('ForearmR')),
    wrist: bone('HandR').quaternion.toArray(),
    hip: p.body.hip.toArray(),
    head: p.body.head.toArray(),
    neck: clearance(horse, m),
    saddle: xyz(horse.getObjectByName('Saddle')),
    neckBase: xyz(horse.getObjectByName('Neck0')),
    poll: xyz(horse.getObjectByName('Neck3')),
    layers: p.layers,
  }
}
function stats(frames, k) {
  let gap = Infinity,
    shaft = Infinity,
    guard = Infinity,
    wrist = 0,
    elbow = 0,
    step = 0,
    peak = 0,
    grip = 0
  let prev
  for (const f of frames) {
    const s = f[k]
    grip = Math.max(grip, s.gripError)
    gap = Math.min(gap, s.neck.clearance)
    guard = Math.min(guard, s.neck.guard)
    shaft = Math.min(shaft, s.neck.shaft)
    if (f.active) peak = Math.max(peak, s.tipError)
    if (prev) {
      const dt = f.t - prev.t
      if (dt < 0.0001) step = Math.max(step, mm(s.tip, prev[k].tip))
      if (dt <= 1 / 16 + 1e-8) {
        wrist = Math.max(wrist, turn(s.wrist, prev[k].wrist))
        elbow = Math.max(elbow, mm(s.elbow, prev[k].elbow))
      }
    }
    prev = f
  }
  return { gap, shaft, guard, wrist, elbow, step, peak, grip }
}
for (const [index, c] of cases(trials).entries()) {
  const { key, id, side, reverse } = c
  const label = key + '-' + id + (side ? 'pass' + side : reverse ? 'swap' : '')
  const old = a.setup(c),
    now = b.setup(c)
  const x = old.trial,
    y = now.trial
  const signature = (z) => sha(JSON.stringify([z.report, z.tape.events, z.notes]))
  assert.equal(signature(x), signature(y), label)
  const { event, field } = contact(x, id)
  const T = event.hit.t,
    W = field.end
  if (side) {
    const passed = (t) => {
      const u = y.tape.seek(t).units
      return u[0].x > u[2].x
    }
    assert(!passed(0) && passed(17))
  }
  const times = new Set([T])
  const start = Math.max(1 / 16, Math.floor(Math.min(T - 3, W - 3, field.start - 1) * 16) / 16)
  const stop = Math.min(y.last, Math.ceil(Math.max(T + 3, W + 12) * 16) / 16)
  for (let t = start; t <= stop; t += 1 / 16) {
    times.add(t)
    if (Number.isInteger(t) && t < stop) times.add(t + 0.000001)
  }
  const frames = []
  for (const t of [...times].sort((a, b) => a - b)) {
    const actor = y.tape.seek(Math.ceil(t)).units[id]
    if (actor.dead || actor.fall || !actor.mounted) {
      assert(t > W + 3)
      break
    }
    const f = now.at(t),
      g = old.at(t),
      u = f.unit
    if (f.p.weapon?.kind !== '骑枪' || g.p.weapon?.kind !== '骑枪') {
      assert(t > W + 3 && t > T + 3, label + ' lost grip ' + t)
      continue
    }
    const tick = t === T ? event.tick : Math.max(1, Math.ceil(t)),
      lambda = t - tick + 1
    const ref = t >= field.open && t <= W ? weapon(field, x.tape.seek(tick).units[id], t, lambda) : undefined
    const before = capture(g, ref),
      after = capture(f, ref)
    assert.deepEqual(before.saddle, after.saddle)
    assert.deepEqual(before.hip, after.hip)
    const { velocity } = motionSample(f.b, u, lambda)
    const stride = strideAt(u, tick, lambda)
    const gait = gaitWeights(velocity).map(([name, w]) => [
      name,
      w,
      frac((name === 'Idle' ? t / 72 : stride) + id * 0.3677),
    ])
    const yaw = u.a + wrap(u.pa - u.a) * (1 - lambda)
    frames.push({
      t,
      gait,
      velocity,
      yaw,
      lockDelta: wrap(field.axis - yaw),
      level: u.prevLevel + (u.level - u.prevLevel) * lambda,
      active: t >= field.open && t <= T,
      reference: ref && { tip: ref.blade.b, hand: ref.hand },
      before,
      after,
    })
  }
  const at = frames.find((f) => f.t === T)
  const historical =
    index < originals.length
      ? archive.find((r) => r.key === key && r.v === 'I' && r.id === id && r.mode === event.mode)
      : null
  if (historical) {
    assert.equal(historical.t, T)
    assert(mm(historical.predicted, at.reference.tip) < 0.01)
  }
  const before = stats(frames, 'before'),
    after = stats(frames, 'after')
  const row = {
    label,
    T,
    W,
    code: event.code,
    mode: field.key,
    old: at.before.tipError,
    now: at.after.tipError,
    oldPeak: before.peak,
    peak: after.peak,
    oldGap: before.gap,
    gap: after.gap,
    wrist: after.wrist,
    elbow: after.elbow,
    jump: after.step,
  }
  console.log(
    label,
    ...Object.values(row)
      .slice(5)
      .map((n) => n.toFixed(2)),
  )
  summary.push(row)
  rows.push({ label, c, event, field, historical, signature: signature(x), before, after, frames })
  old.dispose()
  now.dispose()
}
const changes = []
for (const key of ['opposed', 'rideThrough']) {
  const session = b.setup({ key, id: 0 })
  for (let t = 65; t <= Math.min(104, session.trial.last); t += 1 / 16) {
    const { p, group, unit } = session.at(t),
      mesh = group.getObjectByName('gear31'),
      m = new Matrix4()
    assert(mesh.count)
    mesh.getMatrixAt(0, m)
    if (p.weapon?.kind === '骑枪')
      assert(mm(new V().setFromMatrixPosition(m).toArray(), p.hand.toArray()) < 0.01)
    const horse = group.getObjectByName('Mount-0')
    changes.push({
      key,
      t,
      mode: p.weapon?.kind ?? 'switch',
      change: unit.change,
      mount: xyz(horse),
      grip: new V().setFromMatrixPosition(m).toArray(),
      ...clearance(horse, m),
    })
  }
  session.dispose()
}
writeFileSync(
  join(output, 'contact.csv'),
  [Object.keys(summary[0]), ...summary.map((r) => Object.values(r))].map((r) => r.join(',')).join('\n') +
    '\n',
)
writeFileSync(
  join(output, 'tracks.json'),
  JSON.stringify({ build: source.build, previous: source.previous, summary, rows, changes }, (k, v) =>
    typeof v === 'number' ? Math.round(v * 1e8) / 1e8 : v,
  ),
)
console.log(
  'Samples',
  rows.reduce((a, b) => a + b.frames.length, 0),
  'Switch',
  changes.length,
  'gap',
  Math.min(...changes.map((s) => s.clearance)),
)
assert(changes.length && changes.every((s) => s.clearance > 0))
// Preserve sub-millimetre precision in the already aligned straight controls.
assert(summary.every((r, i) => r.gap > 0 && r.now < (i < 18 ? 3 : 32) && r.now < Math.max(1, r.old)))
assert(summary.every((r) => r.peak < 32 && r.jump < 2))
