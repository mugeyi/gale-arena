import { probe, point } from './mesh-probe.js'
import { init, report, ground } from './sim.js'
import { plans } from './orders.js'
import { stepView } from './view-motion.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const old = process.argv.includes('--before'),
  version = old ? 'v20' : 'v21'
const draw = await probe(old ? 'v20' : 'now')
const archive = JSON.parse(readFileSync('trend-901.json'))
const scenarios = [
  init(archive.seed, ...archive.plans, ...archive.counts, false, false, true, true, true, 0),
  init(17, plans[0], plans[1], undefined, undefined, false, false, true, true, false, 0),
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
  const prev = [],
    groups = { 0: record(), 1: record(), 3: record() }
  while (!b.result && b.tick < until) {
    stepView(b)
    if (b.tick < 200) continue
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
        push(g, u.id, t, 'drift', grip.length())
        if (k === 1) {
          const left = point(parts.hand[j * 2]).applyMatrix4(gear.clone().invert())
          left.y -= old ? 0.44 : 0.424
          push(g, u.id, t, 'left', left.length())
        }
        const dir = point(gear, 0, 1, 0).sub(point(gear)).normalize()
        const feet = []
        if (k !== 3)
          for (const index of [2 * j, 2 * j + 1]) {
            const shoe = old ? parts.boot[index] : parts.shoe[index]
            for (const x of [-0.074, 0.174]) {
              const p = point(shoe, x, old ? -0.4485 : -0.083)
              p.y -= ground(p.x, p.z)
              feet.push(p)
            }
          }
        const p = prev[u.id]
        if (p) {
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
        prev[u.id] = { hand, dir, elbow, feet }
      }
    }
  }
  const results = Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, summary(g)]))
  console.log(b.seed, b.tick, b.events.length)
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
    tick: b.tick,
    events: b.events.length,
    hash: hash(report(b)),
    substeps: count,
    results,
  })
  if (b.seed === archive.seed && b.result) assert.equal(hash(report(b)), hash(report(archive)))
}
if (until === 10000 && count === 6)
  writeFileSync('poses-' + version + '/crowd.json', JSON.stringify(output, null, 2))
