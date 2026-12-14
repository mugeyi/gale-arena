// Every mounted archer in 48 complete games. Record both the old clamp
// and the new presentation from identical, already resolved inputs.
import { init, wrap, clamp } from './sim.js'
import { plans, presets } from './orders.js'
import { stepView, riderTurn, riderAim } from './view-motion.js'
import { drawPosition } from './riding-pose.js'
import { ease } from './motion.js'
import { writeFileSync } from 'node:fs'
import { Worker, workerData, isMainThread, parentPort } from 'node:worker_threads'
import assert from 'node:assert/strict'
import { probe, point } from './mesh-probe.js'
import { Vector3 } from 'three'
const draw = !isMainThread ? await probe() : null
const degree = 180 / Math.PI
const round = (x) => +x.toFixed(5)
const fields = [0, 1, 2, 11]
const pairs = plans.flatMap((_, i) => fields.map((j) => [i, j]))
const steady = (u, t, f) => (1 - ease(drawPosition(u, t - 1 + f) / 0.35)) * riderTurn(u, t, f)
const prior = (u, t, f) => {
  const look = u.look + wrap(u.oldLook - u.look) * (1 - f)
  const yaw = u.a + wrap(u.pa - u.a) * (1 - f)
  return (1 - ease(drawPosition(u, t - 1 + f) / 0.35)) * clamp(wrap(look - yaw), -2.15, 2.15)
}
function study(i, j) {
  const b = init(17, plans[i], plans[j], presets.mounted, presets.mounted)
  let count = 0,
    jumps = 0,
    wind = 0,
    before = 0,
    after = 0,
    abrupt = 0,
    peak = 0,
    key,
    shots = 0,
    high = 0,
    worst = {},
    error = [0, 0],
    aim = [0, 0],
    cursor = 0
  let seam = 0
  const physical = { live: 0, mean: 0, max: 0, bind: 0, key: [], jumps: [0, 0] }
  const last = []
  while (!b.result) {
    stepView(b)
    const t = b.tick
    for (const u of b.units) {
      if (!u.hp || u.k !== 4) continue
      count++
      const a = wrap(u.look - u.a),
        p = wrap(u.oldLook - u.pa)
      if (Math.abs(a - p) > Math.PI) {
        jumps++
        if (u.wind) wind++
      }
      const head = steady(u, t, 0),
        tail = steady(u, t, 1)
      if (last[u.id] !== undefined) seam = Math.max(seam, Math.abs(last[u.id] - head))
      last[u.id] = tail
      let now = 0,
        step = head
      for (let h = 1; h <= 6; h++) {
        const v = steady(u, t, h / 6)
        now = Math.max(now, degree * Math.abs(v - step))
        step = v
      }
      if (now > peak) {
        peak = now
        key = [u.id, t]
      }
      if (now > 20) abrupt++
      if (Math.abs(a - p) > Math.PI) {
        let prev = prior(u, t, 0)
        for (let f = 1; f <= 6; f++) {
          const next = prior(u, t, f / 6)
          before = Math.max(before, degree * Math.abs(wrap(next - prev)))
          prev = next
        }
        after = Math.max(after, now)
        let lastGrip = null
        for (let n = 0; n <= 6; n++) {
          const m = draw(b, t - 1 + n / 6, u.id)
          const grips = [point(m['fingers1'][0]), point(m['fingers-1'][0])]
          if (lastGrip)
            for (const side of [0, 1])
              physical.jumps[side] = Math.max(
                physical.jumps[side],
                grips[side].distanceTo(lastGrip[side]),
              )
          lastGrip = grips
        }
      }
    }
    while (cursor < b.events.length) {
      const e = b.events[cursor++],
        u = b.units[e[2]]
      if (e[1] !== 'fire' || u.k !== 4) continue
      shots++
      if (!u.dead) {
        const m = draw(b, t - 1e-5, u.id)
        const arrow = m.looseArrow[0]
        const axis = new Vector3().setFromMatrixColumn(arrow, 0)
        const angle = Math.abs(wrap(Math.atan2(axis.z * u.sign, axis.x * u.sign) - u.look)) * degree
        const bind = point(arrow, -0.689).distanceTo(point(m.fingers1[0]))
        physical.bind = Math.max(physical.bind, bind)
        physical.live++
        physical.mean += angle
        if (angle > physical.max) {
          physical.max = angle
          physical.key = [u.id, t]
        }
      }
      const a = wrap(u.look - u.a)
      if (Math.abs(a) > 2.15) high++
      for (const [k, x] of [prior(u, t, 1), riderAim(u, t, 1)].entries()) {
        const v = degree * Math.abs(wrap(x - a))
        error[k] += v
        if (v > aim[k]) {
          aim[k] = v
          if (k) worst = { u: u.id, t, a, x }
        }
      }
    }
  }
  return {
    i,
    j,
    count,
    jumps,
    wind,
    before,
    after,
    abrupt,
    peak,
    key,
    shots,
    high,
    aim,
    error,
    worst,
    seam,
    physical,
  }
}
if (!isMainThread) {
  for (const p of workerData) parentPort.postMessage(study(...p))
} else {
  const rows = []
  await Promise.all(
    [0, 1, 2].map(
      (k) =>
        new Promise((ok, fail) => {
          const w = new Worker(new URL(import.meta.url), {
            workerData: pairs.filter((_, i) => i % 3 === k),
          })
          w.on('message', (s) => rows.push(s))
          w.on('error', fail)
          w.on('exit', (c) => (c ? fail(Error('exit ' + c)) : ok()))
        }),
    ),
  )
  rows.sort((a, b) => a.i - b.i || a.j - b.j)
  const sum = (f) => rows.reduce((a, s) => a + f(s), 0)
  const high = (f) => Math.max(...rows.map(f))
  const results = {
    pairs: rows.length,
    ticks: sum((s) => s.count),
    crossings: sum((s) => s.jumps),
    duringDraw: sum((s) => s.wind),
    max120Hz: [high((s) => s.before), high((s) => s.after)].map(round),
    peak: round(high((s) => s.peak)),
    seam: high((s) => s.seam),
    sudden: sum((s) => s.abrupt),
    releases: sum((s) => s.shots),
    rear: sum((s) => s.high),
    actual: {
      measured: sum((s) => s.physical.live),
      mean: round(sum((s) => s.physical.mean) / sum((s) => s.physical.live)),
      max: round(high((s) => s.physical.max)),
      gripError: round(high((s) => s.physical.bind)),
      handStep: [0, 1].map((k) => round(high((s) => s.physical.jumps[k]))),
    },
    averageAngleError: [0, 1].map((k) => round(sum((s) => s.error[k]) / sum((s) => s.shots))),
    maxAngleError: [0, 1].map((k) => round(high((s) => s.aim[k]))),
  }
  console.log(results)
  assert(results.peak < 9 && results.max120Hz[1] < results.max120Hz[0] * 0.1)
  assert(results.actual.measured > 6000 && results.actual.max < 3 && results.actual.gripError < 0.00002)
  assert(Math.max(...results.actual.handStep) < 0.17)
  writeFileSync('bows-v23/look.json', JSON.stringify({ results, rows }, null, 2) + '\n')
  assert.equal(rows.length, pairs.length)
  assert(results.crossings > 0 && results.seam < 1e-6 && results.sudden === 0)
}
