import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { Matrix4, Vector3 as V } from 'three'
import { open } from '../sword-shield/metrics.mjs'
import { points } from './points.mjs'
import { previous, current, before, stage, sha, output } from './stage.mjs'
import { rig } from '../sword-shield/rig.mjs'

const source = stage()
const raw = readFileSync('.experiments/closing-motion-1797681984761/poses.json')
const baseline = JSON.parse(raw).samples.filter((s) => s.v === 'I' && s.mode === 'release')
assert.equal(baseline.length, 16)
const load = (dir, file) => import(pathToFileURL(resolve(dir, file)))
const { trials } = await load(previous, 'combat-lab/trial/cases.js')
const { arrowAt } = await load(previous, 'combat-lab/flight/space.js')
const sessions = {}
for (const [key, dir] of [
  ['old', previous],
  ['new', current],
  ['game', '.'],
  ['before', before],
]) {
  await load(dir, 'combat-lab/hook.mjs')
  const pool =
    key === 'before'
      ? await rig(
          (f) => load(dir, f),
          (f) => new Uint8Array(readFileSync(join(dir, f))).buffer,
          true,
        )
      : await open(dir)
  sessions[key] = {
    rig: pool,
    ...(await load(dir, 'horse-clock.js')),
    ...(await load(dir, 'view-motion.js')),
    display: (await load(dir, 'combat-lab/timeline.js')).display,
  }
}
const mm = (a, b) => a.distanceTo(b) * 1000
const deg = 180 / Math.PI
const sample = (r, key) => r.map((x) => x[key])
const summary = (values) => ({
  n: values.length,
  mean: values.reduce((sum, x) => sum + x, 0) / values.length,
  max: Math.max(...values),
})
const max = (r, k) => Math.max(...sample(r, k))
const v = (a) => new V().fromArray(a)
const pos = (r, s, k) => mm(v(r[k]), v(s[k]))
const rows = []
const failures = []
const eps = 1e-5
const offsets = [
  -4,
  -3,
  -2,
  -1.5,
  -1,
  -0.75,
  -0.5,
  -0.25,
  -eps,
  0,
  eps,
  ...Array.from({ length: 32 }, (_, i) => (i + 1) / 32),
  0.48,
  0.64,
  1 + eps,
]
offsets.sort((a, b) => a - b)
function record(c, version) {
  const { rig, strideAt, gaitWeights, riderAim, motionSample, display } = sessions[version]
  const { key, id } = c
  // The archived clip is a measurement. Forcing a diagnostic override
  // would clone the unit and lose its WeakMap gait history.
  const x = rig.setup({
    key,
    id,
    reverse: c.reverse,
    input: ['game', 'before'].includes(version) ? trials[key].input : undefined,
  })
  const { tape, notes } = x.trial
  const fire = tape.events.filter((e) => e[1] === 'fire' && e[2] === id)
  const w = c.t ?? fire[0]?.[0]
  const reason = key + '/' + id + '/' + version
  assert.equal(fire.filter((e) => e[0] === w).length, 1, reason)
  const arrow = tape.seek(w).arrows.find((a) => a.start === w && a.id === id)
  const n = notes?.find((n) => n.id === id && n.code === 'release' && n.tick === w)
  if (notes) assert.deepEqual(n.arrow, arrow)
  const signature = sha(JSON.stringify([tape.events, notes, x.trial.report]))
  function take(dt) {
    const t = w + dt,
      f = x.at(t),
      u = f.unit
    // A calibrated hit inside the next step leaves a short visible
    // tail in the display pass, even after removal from the cursor.
    f.b = display(x.trial, f.b, t, true)
    const p = points(f, t)
    assert(p?.tip && p.tail, reason + ' missing arrow at ' + dt)
    const frac = 1 + t - f.b.tick
    const pace = motionSample(f.b, u, frac).velocity
    const actual = Math.hypot(u.vx, u.vz)
    const projected = n && dt >= 0 ? arrowAt(arrow, t) : null
    let shield
    if (key === 'rideRear' && dt >= -1 && dt <= 0.64) {
      const mesh = f.group.getObjectByName('round4fine')
      assert.equal(mesh.count, 1)
      const inv = new Matrix4()
      mesh.getMatrixAt(0, inv)
      inv.invert()
      const start = p.tail.clone().applyMatrix4(inv)
      const line = p.tip.clone().applyMatrix4(inv).sub(start)
      const fraction = (0.05 - start.x) / line.x
      const plane = start.clone().addScaledVector(line, fraction)
      const radius = Math.hypot(plane.y, plane.z)
      shield = { fraction, radius, intersects: fraction >= 0 && fraction <= 1 && radius < 0.29 }
    }
    const row = {
      dt,
      t,
      clip: f.p.layers[0]?.name,
      pace,
      actual,
      shield,
      phase: strideAt(u, f.b.tick, frac),
      gait: u.mounted ? gaitWeights(pace) : undefined,
      yaw: u.mounted ? riderAim(u, f.b.tick, frac) * deg : undefined,
      type: p.flying ? 'flight' : 'held',
      heldAtString: p.nearby,
      count: f.b.arrows.filter((a) => a.id === id && a.start <= t && a.end > t).length,
      grip: p.handle.toArray(),
      hand: p.hand.toArray(),
      string: p.string.toArray(),
      limbs: p.ends.map((e) => e.toArray()),
      tip: p.tip.toArray(),
      tail: p.tail.toArray(),
      axis: p.axis.toArray(),
      head: f.p.body.head.toArray(),
      length: mm(p.tip, p.tail),
      overhang: p.overhang * 1000,
      clearance: p.clearance * 1000,
      gap: 1000 * p.gap,
      ahead: 1000 * p.lag,
      projected,
      error: projected ? mm(p.tip, v(projected)) : null,
    }
    return row
  }
  const frames = offsets.map(take)
  const at = (d) => frames.find((p) => p.dt === d)
  const before = at(-eps),
    W = at(0),
    after = at(eps),
    push = frames.filter((p) => p.dt <= 0.64)
  const first = frames.filter((p) => p.dt >= 0 && p.dt <= 1)
  const progress = first.filter((p) => (p.dt * 32) % 1 === 0)
  const summary = {
    separation: frames.find((p) => p.dt > 0 && p.gap > 0.1)?.dt,
    w,
    clip: W.clip,
    pace: W.pace,
    yaw: W.yaw,
    phase: W.phase,
    gait: W.gait,
    gap0: W.gap,
    gap24ms: at(0.48).gap,
    gap32ms: at(0.64).gap,
    maxGap: max(push, 'gap'),
    maxBehind: max(push, 'ahead'),
    hand: mm(v(W.hand), v(W.tail)),
    before: pos(before, W, 'tip'),
    after: pos(W, after, 'tip'),
    tailJump: Math.max(pos(before, W, 'tail'), pos(W, after, 'tail')),
    angle: v(before.axis).angleTo(v(W.axis)) * deg,
    protrusion: before.overhang,
    minOverhang: Math.min(...sample(push, 'overhang')),
    tip: W.error,
    one: at(1).error,
    dynamic: n ? max(first, 'error') : null,
    minForward: Math.min(
      ...progress.slice(1).map((p, i) => v(p.tip).sub(v(progress[i].tip)).dot(v(progress[i].axis)) * 1000),
    ),
  }
  const rewind = []
  for (const dt of [1, 0.64, 0.48, 0, -eps, -2, 0, 0.48]) {
    const r = take(dt)
    for (const k of ['grip', 'string', 'tail', 'tip']) rewind.push(pos(r, at(dt), k))
  }
  summary.seek = Math.max(...rewind)
  if (version === 'game' || version === 'new') {
    const require = (cond, label) => {
      if (!cond) failures.push(reason + ' ' + label)
    }
    require(summary.seek < 0.02, 'seek')
    require(summary.maxGap < 0.02, 'string gap')
    require(summary.separation > 0.64 && summary.separation < 0.9, 'release timing')
    require(at(1).gap > 1, 'string did not detach')
    require(!frames.some((f) => f.shield?.intersects), 'round shield')
    require(summary.hand < 0.02, 'hand gap')
    require(summary.before < 0.05 && summary.after < 0.05 && summary.tailJump < 0.05, 'handoff')
    require(summary.angle < 0.01, 'axis')
    require(summary.protrusion > 46, 'short arrow')
    require(summary.minForward > -0.05, 'reverse')
    require(!n || summary.one < 0.02, 'flight')
    require(frames.every((r) => Math.abs(r.length - 689) < 0.01), 'length')
    require(frames.every((r) =>
      r.dt < 0
        ? r.type === 'held' && r.count === 0 && r.heldAtString === 1
        : r.type === 'flight' && r.count === 1 && !r.heldAtString,
    ), 'count')
  }
  x.dispose()
  return { summary, signature, arrow, frames }
}
function compare(c, group) {
  const old = record(c, 'old'),
    edited = record(c, 'new')
  assert.equal(old.signature, edited.signature)
  assert.deepEqual(old.arrow, edited.arrow)
  if (group === 'reference') assert(Math.abs(old.summary.tip - c.error) < 0.18, c.key + ' baseline')
  const trim = (s) => s.toFixed(2)
  console.log(
    group,
    c.key,
    c.id,
    ...[old, edited].map((r) =>
      [r.summary.gap24ms, r.summary.before, r.summary.after, r.summary.tip, r.summary.minForward]
        .map(trim)
        .join('/'),
    ),
  )
  rows.push({ group, c, old, new: edited })
}
for (const c of baseline) compare(c, 'reference')
for (const [key, id, t] of [
  ['rideRight', 1],
  ['rideSlow', 0],
  ['ride1_0', 0],
  ['ride2_0', 0],
  ['ride3_0', 0],
  ['kite', 0, 69],
  ['shift', 0],
  ['posthumous', 0],
  ['forward', 0],
])
  compare({ key, id, t }, 'extra')
for (const [key, id] of [
  ['bowMove', 2],
  ['bowMove2', 3],
  ['rideLeft', 2],
  ['rideRight', 3],
  ['kite', 2],
])
  compare({ key, id, reverse: true }, 'reverse')
for (const [key, id] of [
  ['bow', 0],
  ['bowMove', 0],
  ['bowMove2', 1],
  ['rider', 0],
  ['rideLeft', 0],
  ['rideRight', 1],
  ['rideRear', 0],
  ['rideSlow', 0],
  ['kite', 0],
  ['faceAway', 0],
]) {
  const c = { key, id }
  const game = record(c, 'game')
  const before = record(c, 'before')
  assert.equal(before.signature, game.signature)
  assert.deepEqual(before.arrow, game.arrow)
  console.log('game', key, game.summary.w, game.summary.maxGap.toFixed(4), game.summary.tailJump.toFixed(4))
  rows.push({ group: 'game', c, before, game })
}
const cancelled = []
for (const [key, code, tick] of [
  ['drawHit', 'break', 13],
  ['rideRear', 'rear', 13],
  ['abort', 'cancel', 11],
]) {
  for (const version of ['old', 'new']) {
    const x = sessions[version].rig.setup({ key, id: 0 })
    const event = x.trial.notes.find((n) => n.id === 0 && n.code === code && n.tick === tick)
    assert(event)
    const frames = []
    for (let i = -4; i <= 32; i++) {
      const t = tick + i / 4,
        f = x.at(t)
      assert.notEqual(f.p.weapon?.kind, '飞箭')
      assert(!f.b.arrows.some((a) => a.id === 0))
      frames.push({ t, clip: f.p.layers[0]?.name, kind: f.p.weapon?.kind })
    }
    assert(!x.trial.tape.events.some((e) => e[1] === 'fire' && e[2] === 0 && e[0] <= tick + 8))
    cancelled.push({ key, version, event, frames })
    x.dispose()
  }
}
const stats = {}
for (const name of ['old', 'new', 'game']) {
  const group = rows.filter((r) => (name === 'game' ? r.game : r.group === 'reference'))
  const entries = group.map((r) => r[name].summary)
  stats[name] = Object.fromEntries(
    Object.keys(entries[0])
      .filter((k) => typeof entries[0][k] === 'number')
      .map((k) => [k, summary(sample(entries, k))]),
  )
}
const result = {
  engine: source.engine,
  game: source.game,
  old: source.previous,
  build: source.build,
  baseline: sha(raw),
  node: process.version,
  three: source.three,
  eps,
  stats,
  rows,
  cancelled,
  failures,
}
writeFileSync(join(output, 'tracks.json'), JSON.stringify(result))
console.log('summary', stats.old.tip, stats.new.tip, stats.new.maxGap)
assert.deepEqual(failures, [])
console.log('PASS', rows.length, 'releases and', cancelled.length, 'cancelled or withheld draws', output)
