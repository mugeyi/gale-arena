// Additional legal formations. Use start state and real clip selection,
// including a delayed first attack to exercise RideBack on both sides.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Vector3 as V, Matrix4 as M } from 'three'
import { points } from '../bow-release/points.mjs'
import { open } from '../sword-shield/metrics.mjs'
import { old, current, output, hash } from './stage.mjs'
const load = (f, d = current) => import(pathToFileURL(join(d, f)))
const { run } = await load('combat-lab/trial/run.js')
const { run: baseline } = await load('combat-lab/trial/run.js', old)
const { mirror, trials } = await load('combat-lab/trial/cases.js')
const { pair } = await load('combat-lab/joint/fixtures.js')
const { weapon, arrowAt } = await load('combat-lab/flight/space.js')
const base = await open(current),
  prior = await open(old),
  cases = [],
  checks = []
const build = JSON.parse(readFileSync(join(current, 'trial.json'))).build
const stamp = (r) => hash([r.tape.events, r.notes, r.history, r.hp, r.mountHP, r.report])
function runFixed(key, input) {
  const r = run(input, 'J')
  const before = stamp(baseline(input, 'J')),
    after = stamp(r)
  assert.equal(before, after)
  checks.push({ key, input, before, after })
  return r
}
function supplement(key, input, k, flip) {
  const r = runFixed(key, input)
  const id = r.tape.seek(0).units.find((u) => u.team === flip && u.k === k).id
  const x = base.setup({ key, id, input, variant: 'J' })
  const ns = r.notes.filter((n) => n.id === id)
  const n =
    ns.find((n) => ['land', 'self', 'miss', 'release'].includes(n.code)) ?? ns.find((n) => n.code === 'break')
  const loss = r.log.find((e) => e.target === id && e.damage)
  const t = n?.hit?.t ?? n?.tick ?? loss?.tick
  assert(t, key)
  const tick = n?.tick ?? loss.tick
  const u = r.tape.seek(tick).units[id],
    f = t - tick + 1
  const { p } = x.at(t)
  const end = n?.code === 'release' ? arrowAt(n.arrow, t) : n?.hit ? weapon(u.field, u, t, f).blade.b : null
  const delta = end && p.weapon?.tip.distanceTo(new V(...end)) * 1000
  const frames = []
  for (const dt of [-1, -0.0625, 0, 0.0625, 0.25, 0.5, 1, 2]) {
    const y = x.at(t + dt)
    frames.push({
      t: t + dt,
      hit: y.unit.hit,
      layers: y.p.layers,
      kind: y.p.weapon?.kind,
      hand: y.p.hand.toArray(),
      tip: y.p.weapon?.tip?.toArray(),
      guide: y.p.root.userData.jointPose,
    })
  }
  const path = Array.from({ length: tick + 1 }, (_, i) => {
    const v = r.tape.seek(i).units[id]
    return { t: i, x: v.x, z: v.z, a: v.a, v: Math.hypot(v.vx, v.vz) }
  })
  const entry = {
    key,
    id,
    t,
    flip,
    result: n?.code ?? 'interrupted',
    clip: n?.key,
    layers: p.layers,
    loss,
    event: n,
    delta,
    path,
    frames,
  }
  if (n?.mode === 'shoot' || key.startsWith('hitDraw')) {
    const before = prior.setup({ key, id, input, variant: 'J' })
    const release = n.code === 'release'
    const at = (session, tick) => {
      const y = session.at(tick)
      const p = points(y, tick)
      if (!p?.tail) return { t: tick }
      return {
        t: tick,
        handMM: p.tail.distanceTo(p.hand) * 1e3,
        stringMM: p.gap * 1e3,
        headMM: p.hand.distanceTo(y.p.body.head) * 1e3,
        tipMM: release && tick === t ? p.tip.distanceTo(new V(...end)) * 1e3 : null,
      }
    }
    const times = Array.from({ length: release ? 27 : 57 }, (_, i) => t + (i - 16) / 16)
    entry.bow = times.map((t) => ({ before: at(before, t), after: at(x, t) }))
    for (let q of entry.bow) {
      const sample = q.after
      if (!release || sample.t <= t) assert(sample.handMM < 0.2, key + ' off hand ' + JSON.stringify(sample))
      if (release || sample.t <= t + 2)
        assert(sample.stringMM < 0.2, key + ' off string ' + JSON.stringify(sample))
    }
    before.dispose()
  }
  console.log(key, id, t.toFixed(3), entry.result, n?.key, delta?.toFixed(2), loss?.tick)
  assert(!ns.some((n) => n.key === 'ranger1Horse'))
  if (n?.code === 'self' || n?.code === 'miss')
    assert(!r.log.some((e) => e.id === id && e.tick <= tick && e.damage))
  if (key.startsWith('hitDraw')) assert(loss && !ns.some((n) => n.code === 'release' && n.tick <= 14))
  if (n?.code === 'release') assert(delta < 3)
  x.dispose()
  cases.push(entry)
}
const jobs = []
for (let z of [-0.9, 0.9]) {
  for (const [k, d, ready] of [
    [1, 1.12, 0],
    [1, 1.12, 69],
    [1, 1.32, 69],
    [5, 1.12, 69],
  ]) {
    const input = pair(5, k, d, { ready }, {}, ready + 24)
    if (k === 5) input.captains[1][1] = z
    else input.blue[0][2] = z
    jobs.push(['captain/' + [k, d, z, ready].join('/'), input, 5])
  }
}
for (let k of [3, 4]) {
  const input = pair(k, 1, 1, { kit: 1, defer: 999 }, {}, 26)
  input.blue[0][2] = -0.85
  jobs.push(['self/' + k, input, k])
}
for (let [key, d, z, a] of [
  ['runStop', 22.1, 0, 0],
  ['turn', 10, 5, 1.9],
  ['hitDraw', 8, 0, 0],
  ['hitAfter', 8, 0, 0],
]) {
  const input = pair(4, 1, d, { grounded: true, defer: 999 }, {}, 80)
  input.red[0][3] = a
  input.blue[0][2] = z
  if (key.startsWith('hit')) {
    input.blue = [
      [0, 0, 1.5, Math.PI / 2, { ready: key === 'hitDraw' ? 4 : 8 }],
      [2, 8],
    ]
    input.rules = structuredClone(trials.drawHit.input.rules)
    input.rules[0].rules[1].group = '*'
  }
  jobs.push([key, input, 4])
}
for (const [name, input, k] of jobs) {
  for (const flip of [0, 1]) supplement(name + '/' + flip, flip ? mirror(input) : input, k, flip)
}
const transitions = []
for (let [key, id] of [
  ['shutLine', 1],
  ['columnRide', 1],
  ['columnRide', 3],
  ['switchBow', 0],
  ['switchRider', 0],
  ['loseBow', 0],
  ['changeLance', 0],
]) {
  const input = trials[key].input,
    r = runFixed(key + '_' + id, input)
  const x = base.setup({ input, key, id, variant: 'J' })
  const n = r.notes.find((n) => n.id === id && ['yield', 'holdFire'].includes(n.code))
  const draw = r.log.find((e) => e.id === id && e.kind === 'draw-sword')
  const end = r.log.find((e) => e.id === id && e.kind === 'sword-ready')
  const times = n
    ? [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5].map((dt) => n.tick + dt)
    : [
        draw.tick,
        draw.tick + 0.25,
        end.tick - 1,
        end.tick - 0.0625,
        end.tick,
        end.tick + 0.0625,
        end.tick + 1,
      ]
  const samples = times.map((t) => {
    const y = x.at(t),
      p = y.p,
      m = new M(),
      a = y.group.getObjectByName('looseArrow')
    if (a?.count) a.getMatrixAt(0, m)
    return {
      t,
      step: y.b.tick,
      wind: y.unit.wind,
      visible: p.weapon?.kind ?? null,
      primary: y.unit.kit,
      clip: p.layers[0]?.name,
      arrow: a?.count ? new V(-0.689, 0, 0).applyMatrix4(m).distanceTo(p.hand) * 1000 : null,
      deltaY: p.weapon?.tip.y - p.hand.y,
    }
  })
  if (key === 'shutLine') {
    assert(!r.log.length && !r.tape.seek(r.last).units[id].shots)
    assert(samples.slice(0, 6).every((s) => s.arrow != null && s.arrow < 0.1))
  } else if (key === 'columnRide') {
    assert(!samples[5].clip?.includes('CavalryLance'))
  } else {
    assert(draw && end)
    assert(
      !r.notes.some(
        (n) =>
          n.id === id &&
          n.tick >= draw.tick &&
          n.tick < end.tick &&
          ['release', 'prepare', 'start', 'land'].includes(n.code),
      ),
    )
    // The interpolator presents the right endpoint of a step. The
    // prop can already be in the hand before the first legal attack.
    for (let tick = draw.tick; tick < end.tick; tick++) {
      const u = r.tape.seek(tick).units[id]
      assert(!u.wind && !u.kit)
    }
    assert(samples.filter((s) => s.t < end.tick).every((s) => !s.wind))
  }
  transitions.push({ key, id, n, draw, end, samples })
  x.dispose()
}
writeFileSync(join(output, 'supplement.json'), JSON.stringify({ build, checks, cases, transitions }, null, 2))
console.log(cases.length, transitions.length)
