import { probe, point } from './mesh-probe.js'
import { drawPosition } from './riding-pose.js'
import { changing } from './cavalry.js'
import { init, report, ground } from './sim.js'
import { plans } from './orders.js'
import { stepView } from './view-motion.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const draw = await probe()
const archive = JSON.parse(readFileSync('trend-901.json'))
const scenarios = [
  init(archive.seed, ...archive.plans, ...archive.counts, false, false, true, true, true),
  init(17, plans[0], plans[1]),
]
const count = Number(process.argv.find((x) => x.startsWith('--sub='))?.split('=')[1] ?? 6)
const until = Number(process.argv.find((x) => x.startsWith('--until='))?.split('=')[1] ?? 10000)
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
function record() {
  return { stats: {}, worst: {}, samples: 0 }
}
function push(group, id, t, key, n) {
  if (!Number.isFinite(n)) throw Error([id, t, key, n].join(' '))
  const list = group.stats[key] ?? (group.stats[key] = [])
  list.push(n)
  const worst = group.worst[key] ?? (group.worst[key] = [])
  if (worst.length < 6 || worst.at(-1).n < n) {
    worst.push({ id, t, n })
    worst.sort((a, b) => b.n - a.n)
    if (worst.length > 6) worst.pop()
  }
}
function summary(group) {
  const data = {}
  for (const key of Object.keys(group.stats)) {
    const list = group.stats[key].sort((a, b) => a - b)
    data[key] = {
      p99: list[Math.floor(0.99 * list.length)],
      p999: list[Math.floor(0.999 * list.length)],
      max: list.at(-1),
      worst: group.worst[key],
    }
  }
  return { samples: group.samples, data }
}
const output = []
for (const b of scenarios) {
  const posture = {
    quick: 0,
    quickFlat: 0,
    steady: 0,
    steadyFlat: 0,
    drawing: 0,
    handSword: 0,
    back: 0,
    impact: 0,
    impactFlat: 0,
  }
  const prev = [],
    groups = { 0: record(), 1: record(), 3: record() }
  while (!b.result && b.tick < until) {
    stepView(b)
    if (b.tick < 1) continue
    for (let sub = 1; sub <= count; sub++) {
      const t = b.tick - 1 + sub / count
      const parts = draw(b, t, -1, false)
      const counters = [0, 0, 0, 0, 0, 0]
      let j = -1
      for (const u of b.units) {
        if (u.dead && t - u.dead > 125) continue
        j++
        const k = u.k,
          i = counters[k]++
        if (!groups[k] || u.dead) continue
        const g = groups[k],
          gear = parts['gear' + k + '1'][i]
        const hand = point(parts.hand[j * 2 + 1])
        const grip = hand.clone().applyMatrix4(gear.clone().invert())
        const elbow = point(parts.arm1[j * 2 + 1])
        g.samples++
        let alt
        if (k === 3) {
          const q = drawPosition(u, t)
          const sword = parts.sabre3[i]
          const left = point(parts.hand[j * 2])
          const shield = parts['gear3-1'][i]
          push(g, u.id, t, 'shield', left.distanceTo(point(shield)))
          if (q <= 0.42) push(g, u.id, t, 'drift', grip.length())
          if (q >= 0.52) push(g, u.id, t, 'sword', hand.distanceTo(point(sword)))
          alt = point(sword, 0, 1).sub(point(sword)).normalize()
          if (changing(u)) posture.drawing++
          if (q >= 0.52) posture.handSword++
          if (q > 0.42) posture.back++
        } else push(g, u.id, t, 'drift', grip.length())
        if (k === 1) {
          const left = point(parts.hand[j * 2]).applyMatrix4(gear.clone().invert())
          left.y -= 0.424
          push(g, u.id, t, 'left', left.length())
        }
        const dir = point(gear, 0, 1, 0).sub(point(gear)).normalize()
        if (k === 3 && sub === count && !u.kit && !changing(u)) {
          const degrees = Math.abs((Math.asin(dir.y) * 180) / Math.PI)
          if (
            u.forward >= 6.25 &&
            b.units.every((v) => !v.hp || v.team === u.team || (v.x - u.x) ** 2 + (v.z - u.z) ** 2 > 64)
          ) {
            posture.quick++
            posture.quickFlat += +(degrees < 10)
            if (u.level >= 10) {
              posture.steady++
              posture.steadyFlat += +(degrees < 10)
            }
          }
          if (
            u.animEnd === b.tick &&
            b.events.some((e) => e[0] === b.tick && e[2] === u.id && e[1].startsWith('charge'))
          ) {
            posture.impact++
            posture.impactFlat += +(degrees < 15)
          }
        }
        const feet = []
        if (k !== 3)
          for (const index of [2 * j, 2 * j + 1]) {
            const shoe = parts.shoe[index]
            for (const x of [-0.074, 0.174]) {
              const p = point(shoe, x, -0.083)
              p.y -= ground(p.x, p.z)
              feet.push(p)
            }
          }
        const p = prev[u.id]
        if (p) {
          if (alt) push(g, u.id, t, 'swordAngle', (alt.angleTo(p.alt) * 180) / Math.PI)
          push(g, u.id, t, 'rotation', (dir.angleTo(p.dir) * 180) / Math.PI)
          push(g, u.id, t, 'elbow', elbow.distanceTo(p.elbow))
          push(g, u.id, t, 'hand', hand.distanceTo(p.hand))
        }
        if (feet.length && p) {
          let slide = 0,
            shoeStep = 0
          for (const [idx, a] of feet.entries()) {
            const q = p.feet[idx]
            shoeStep = Math.max(shoeStep, q.distanceTo(a))
            if (a.y <= 0.009 && q.y <= 0.009) slide = Math.max(slide, Math.hypot(q.x - a.x, q.z - a.z))
          }
          push(g, u.id, t, 'shoe', shoeStep)
          push(g, u.id, t, 'groundSlide', slide)
        }
        prev[u.id] = { hand, dir, elbow, feet, alt }
      }
    }
  }
  const results = Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, summary(g)]))
  console.log(b.seed, b.tick, b.events.length, posture)
  for (const [k, g] of Object.entries(results))
    console.log(
      k,
      g.samples,
      ...Object.entries(g.data).map(
        ([name, { max, p999, worst }]) =>
          name +
          ' ' +
          p999.toFixed(4) +
          '/' +
          max.toFixed(4) +
          ' #' +
          worst[0].id +
          '@' +
          worst[0].t.toFixed(2),
      ),
    )
  output.push({
    seed: b.seed,
    posture,
    tick: b.tick,
    events: b.events.length,
    hash: hash(report(b)),
    substeps: count,
    results,
  })
  if (b.result) {
    const detail = results[3].data
    assert(detail.shield.max < 1e-5 && detail.sword.max < 1e-5 && detail.drift.max < 1e-5)
    assert(posture.quick > 100 && posture.quickFlat > posture.quick * 0.9)
    if (count === 6) {
      assert(detail.rotation.max < 9, 'lance socket discontinuity at 120 Hz')
      assert(detail.hand.max < 0.1, 'wrist discontinuity at 120 Hz')
    }
  }
}
if (until === 10000 && count === 6)
  writeFileSync('ride-v22/field.json', JSON.stringify(output, null, 2) + '\n')
