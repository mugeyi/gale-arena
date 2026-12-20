// Independent of the trial, replay the same input on both packages.
// Keep the visible hilt, raw/final glove sockets, hit layers and authority
// parts together so no one has to infer a trajectory from the guided pose.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Vector3 as V, Raycaster as Raycast } from 'three'
import { open } from '../sword-shield/metrics.mjs'
import { inspectBlade, pierces } from '../sword-shield/contact.mjs'
import { output, old, current, hash, sha } from './stage.mjs'
import { shots } from './cases.mjs'
const read = (dir, f) => JSON.parse(readFileSync(join(dir, f)))
const save = (name, value) => writeFileSync(join(output, name), JSON.stringify(value, null, 2))
const { records, version } = read(output, 'suite.json')
const load = (path, dir = current) => import(pathToFileURL(join(dir, path)))
const { trials } = await load('combat-lab/trial/cases.js')
const { frame } = await load('combat-lab/fit/shape.js')
const { weapon } = await load('combat-lab/flight/space.js')
const { hedge } = await load('combat-lab/flight/close.js')
const { closest, segment } = await load('combat-lab/infantry/geometry.js')
const { run } = await load('combat-lab/trial/run.js')
const { run: original } = await load('combat-lab/trial/run.js', old)
const baseline = read(records.baseline.path, 'witness.json').rows
const { rows, build } = read(output, 'witness.json')
const life = read(records.lifecycle.path, 'cases.json')
const motion = read(records.motion.path, 'poses.json')
assert.equal(version.build, build)
assert.equal(motion.build, build)
assert.equal(life.build, build)
for (const [dir, b] of [
  [old, version.previous],
  [current, build],
]) {
  const m = read(dir, 'trial.json')
  assert.equal(m.build, b)
  assert.equal(hash(m.files), b)
  for (const [f, h] of Object.entries(m.files)) assert.equal(sha(readFileSync(join(dir, f))), h, f)
}
const bases = [await open(old), await open(current)]
const eventLog = [],
  contacts = [],
  sweeps = []
const fixed = (key) =>
  life.motion.find((x) => 'slot' + x.slot + '_' + x.flip === key)?.input ?? trials[key].input
function pairedRun(key, input, variant = 'J') {
  const summarize = (r) => ({
    log: hash(r.tape.events),
    notes: hash(r.notes),
    hp: hash([r.hp, r.mountHP]),
    timeline: hash(r.history),
    result: hash(r.report),
  })
  const src = hash(input)
  const a = summarize(original(input, variant))
  const r = run(input, variant),
    b = summarize(r)
  assert.equal(hash(input), src)
  assert.deepEqual(a, b, key)
  eventLog.push({ key, variant, src, before: a, after: b })
  return r
}
const point = (mat, ...p) => new V(...p).applyMatrix4(mat)
const target = (p, press) => (press ? point(p.shield.mat, 0.06, 0, 0) : p.weapon.tip)
const valid = (r) => ['land', 'body', 'shield', 'wall'].includes(r.code)
function summary(rows) {
  const hits = rows.filter(valid),
    gap = hits.map((r) => r.separationMM)
  return {
    total: rows.length,
    valid: hits.length,
    over5: gap.filter((x) => x > 5).length,
    over100: gap.filter((x) => x > 100).length,
    min: Math.min(...gap),
    max: Math.max(...gap),
    maxTip: Math.max(...rows.map((q) => q.tipMM)),
  }
}
function sockets({ p, unit: u }, press = false) {
  const a = p.root.userData.jointPose
  return {
    layers: p.layers,
    hit: u.hit,
    guide: a,
    tip: target(p, press).toArray(),
    right: p.hand.toArray(),
    left: p.left.toArray(),
    spacing: p.hand.distanceTo(p.left),
    shield: p.shield?.mat.toArray(),
    grip: p.weapon.grip.toArray(),
    base: p.weapon.base?.toArray(),
    weapon: p.weapon.mat?.toArray(),
  }
}
function authority(b, n, t) {
  const h = n.hit,
    u = b.units[n.id],
    f = t - b.tick + 1
  if (n.field)
    return n.code === 'wall'
      ? [hedge(u, b.units[h.who], f, h.rear, b.trial.field).point]
      : [weapon(u.field, u, t, f).blade]
  return frame(u, [], b.tick, f).parts
}
function gap(parts, receiver) {
  return (
    1000 * Math.min(...parts.map((m) => closest(m.a, m.b, receiver.a, receiver.b).gap - m.r - receiver.r))
  )
}
// Reconstruct the two endpoints used by the swept test as well as the
// instantaneous pose. Quantized fractional time may lie between two knots.
function residual(b, n) {
  const u = b.units[n.id],
    v = b.units[n.hit.who],
    f = n.hit.t - b.tick + 1
  const steps = n.clip < 6 && u.stroke.fit.edge ? 8 : 2
  const start = Math.min(steps - 1, Math.floor(f * steps)) / steps
  const at = (f) => frame(u, [v], b.tick, f)
  const a = at(start),
    z = at(start + 1 / steps),
    exact = at(f)
  const mix = (p, q) => p.map((v, i) => v + (q[i] - v) * (f - start) * steps)
  const swept = a.parts.map((p, i) => ({ ...p, a: mix(p.a, z.parts[i].a), b: mix(p.b, z.parts[i].b) }))
  const receiver = exact.receivers.find((x) => x.zone === n.hit.zone).body
  const active = (parts) => parts.filter((p) => p.part === n.hit.part)
  return { steps, instantMM: gap(active(exact.parts), receiver), chordMM: gap(active(swept), receiver) }
}
const windows = shots(trials, rows)
for (const key of new Set(rows.map((r) => r.key))) {
  const input = fixed(key),
    r = pairedRun(key, input)
  for (const id of new Set(rows.filter((q) => q.key === key).map((q) => q.id))) {
    const sessions = bases.map((base) => base.setup({ key, id, input, variant: 'J' }))
    for (const [i, row] of rows.entries()) {
      if (row.key !== key || row.id !== id) continue
      const { t, mode, code } = row,
        n = r.notes.find((n) => n.id === id && n.hit?.t === t && n.code === code)
      assert(n)
      const b = r.tape.seek(n.tick)
      const u = b.units[id],
        j = n.field ? u.field : u.stroke
      const raw = authority(b, n, t)
      const pair = sessions.map((x) => sockets(x.at(t), mode === 'press'))
      for (let i = 0; i < 2; i++) {
        const delta = new V(...pair[i].tip).distanceTo(new V(...(i ? row : baseline[rows.indexOf(row)]).tip))
        assert(delta < 0.0003, key + ' ' + id + ' ' + t + ' ' + delta)
      }
      const out = {
        key,
        id,
        t,
        mode,
        code,
        target: row.who,
        zone: row.zone,
        hit: n.hit,
        selected: n.key ?? n.clip,
        active:
          code === 'wall'
            ? { step: [n.tick - 1, n.tick], cover: u.cover, held: n.held }
            : { start: n.start, from: j?.open ?? n.end - 3, until: n.end, axis: j?.axis, pull: j?.pull },
        raw,
        before: { ...baseline[i], pose: pair[0] },
        after: { ...row, pose: pair[1] },
      }
      if (valid(row) && row.separationMM > 5) {
        assert(!n.field && n.hit.bar < 0)
        out.residual = residual(b, n)
        assert(Math.abs(out.residual.instantMM - row.separationMM) < 0.2)
      }
      contacts.push(out)
    }
    for (const x of sessions) x.dispose()
  }
}
const stats = { before: summary(baseline), after: summary(rows) }
console.log(stats)
assert.equal(stats.before.valid, 90)
assert.equal(stats.after.over100, 0)
assert(stats.after.maxTip <= 0.5)
save('contacts.json', { build, stats, contacts })
for (const row of read(records.matrix.path, 'series.json').rows) {
  const r = pairedRun('matrix/' + row.id, row.input)
  assert.equal(hash(r.report), row.branches.J.hash)
}
for (const [key, c] of Object.entries(life.captures)) {
  const r = pairedRun('lifecycle/' + key, trials[key].input)
  assert.equal(hash(r.report), c.hash)
}
save('events.json', { build, eventLog })

function crossing(group, id, start, end) {
  const coat = group.getObjectByName('Mount-' + id)?.getObjectByName('Coat')
  if (!coat) return
  const dir = end.clone().sub(start),
    n = dir.length()
  dir.normalize()
  const cast = (p, d) => new Raycast(p, d, 0, n).intersectObject(coat, false).length
  return !!(cast(start, dir) || cast(end, dir.negate()))
}
const series = []
// Scan both sides of the initial contact, including a backward seek onto
// the recorded fractional instant. The timeline advances at 20 Hz.
for (const c of [
  ...windows,
  { key: 'braceCav', id: 0, w: rows.find((r) => r.key === 'braceCav' && r.mode === 'longarm').t },
  ...rows
    .filter((q) => q.mode === 'great' || (q.mode === 'sabre' && q.t < 100))
    .map((q) => ({ key: q.key, id: q.id, w: q.t })),
]) {
  const { key, id, w } = c,
    input = fixed(key),
    row = rows.find((r) => r.key === key && r.id === id && r.t === w)
  const n = contacts.find((x) => x.key === key && x.id === id && x.t === w)
  const testSword = n.mode === 'cut' || n.mode === 'press'
  const checkLong = n.mode === 'longarm'
  const checkRider = n.mode === 'sabre'
  const sessions = bases.map((base) => base.setup({ key, id, input, variant: 'J' }))
  const instants = Array.from({ length: 145 }, (_, i) => w + (i - 64) / 16).filter(
    (t) => t > 0 && (!checkLong || Math.abs(w - t) <= 3),
  )
  const points = []
  let last,
    ownShield = 0,
    ownHorse = 0,
    shieldFrames = 0,
    horseFrames = 0,
    peak = 0,
    when,
    off = 0,
    grips = 0,
    rail = 0
  for (const t of instants) {
    const poses = sessions.map((x) => x.at(t))
    const y = poses[1],
      p = y.p,
      h = p.weapon,
      a = p.root.userData.jointPose
    if (!h) continue
    const palms = ['R', 'L'].map((k) => p.root.getObjectByName('Hand' + k).quaternion.clone())
    if (last) {
      const turn = (Math.max(...palms.map((q, i) => q.angleTo(last[i]))) * 180) / Math.PI
      if (turn > peak) {
        peak = turn
        when = t
      }
    }
    last = palms
    if (checkLong && p.shield) {
      shieldFrames++
      if (pierces(p.shield, h.base, h.tip)) ownShield++
      if (a?.weight === 1) {
        const d = p.hand.distanceTo(p.left)
        grips++
        off = Math.max(off, Math.abs(d - 0.424) * 1000)
        rail = Math.max(
          rail,
          1000 *
            p.hand
              .clone()
              .lerp(h.tip, 0.424 / h.tip.distanceTo(p.hand))
              .distanceTo(p.left),
        )
      }
    }
    if (n.mode === 'great' && a?.weight === 1) {
      grips++
      off = Math.max(off, Math.abs(p.hand.distanceTo(p.left) - 0.166) * 1000)
    }
    if (testSword && y.blade && p.shield) {
      const r = inspectBlade(y, p.shield)
      shieldFrames++
      if (r.centre || r.edge || r.back) ownShield++
    }
    if (checkRider) {
      const through = crossing(y.group, id, p.hand, h.tip)
      assert(through !== undefined)
      horseFrames++
      if (through) ownHorse++
    }
    const entry = {
      t,
      guide: a?.weight,
      phase: a?.phase,
      hit: a?.hit,
      raw: a?.raw,
      layers: p.layers,
      right: p.hand.toArray(),
      left: p.left.toArray(),
      tip: target(p, n.mode === 'press').toArray(),
    }
    if (testSword && n.mode === 'cut' && t >= n.active.from && t <= w) {
      const tick = Math.ceil(t),
        b = sessions[1].trial.tape.seek(tick),
        u = b.units[id],
        v = b.units[n.target]
      const z = frame(u, [v], tick, t - tick + 1)
      const receive = z.receivers.find((q) => q.zone === n.hit.zone)
      const against = n.hit.bar < 0 ? [receive.body] : receive.shield.rows
      entry.gap = poses.map(({ p }) =>
        Math.min(
          ...against.map((body) =>
            gap([segment(p.weapon.base.toArray(), p.weapon.tip.toArray(), 0.032, 'prop')], body),
          ),
        ),
      )
    }
    points.push(entry)
  }
  const seek = sessions[1].at(w)
  const seekMM = target(seek.p, n.mode === 'press').distanceTo(new V(...n.after.pose.tip)) * 1000
  const result = {
    key,
    id,
    t: w,
    mode: n.mode,
    count: points.length,
    peak,
    when,
    ownShield,
    shieldFrames,
    horseFrames,
    ownHorse,
    off,
    rail,
    grips,
    seekMM,
    beforeEntry: points.find((q) => q.gap?.[0] <= 0.1)?.t,
    afterEntry: points.find((q) => q.gap?.[1] <= 0.1)?.t,
  }
  console.log(
    key,
    w.toFixed(2),
    points.length,
    ownShield,
    ownHorse,
    off.toFixed(3),
    rail.toFixed(3),
    peak.toFixed(1),
    seekMM.toFixed(3),
    result.beforeEntry,
    result.afterEntry,
  )
  sweeps.push(result)
  series.push({ key, id, w, points })
  for (const x of sessions) x.dispose()
}
save('sweeps.json', { build, sweeps, series })
for (const r of sweeps) {
  assert(r.seekMM <= 0.15, r.key + ' seek')
  assert(r.ownShield === 0, r.key + ' shield')
  assert(r.ownHorse === 0, r.key + ' horse')
  assert(r.rail < 0.05 && r.off < 0.05, r.key + ' grip')
}
