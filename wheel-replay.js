// Compare every recovered step against a second live simulation. Include
// inverse scrubs, both sides and interpolation history at fractional times.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { cases, playExample } from './wheel-cases.js'
import { screenRecording } from './wheel-frames.js'
import { createTrack } from './wheel-tape.js'
import { recording } from './replay.js'
import { motionSample, riderAim, stepView, seekView, renderFraction } from './view-motion.js'
import { report } from './sim.js'
const file = 'mounts-v24/wheel/cache.json'
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const packet = (b) => ({ end: sha(report(b)), events: sha(b.events) })
const rows = []
function sample(b, t) {
  return b.units
    .filter((u) => !u.dead || u.dead + 25 >= b.tick)
    .map((u) => {
      const f = renderFraction(u, b, t)
      return [u.id, motionSample(b, u, f), u.k === 4 ? riderAim(u, b.tick, f) : 0]
    })
}
for (const c of cases)
  for (const right of [false, true]) {
    const q = createTrack(c, right, screenRecording)
    while (!q.advance()) {}
    const live = playExample(c, right)
    const ordinary = recording(live)
    const copy = q.tape.seek(0)
    // The ordinary checkpoint API moves plans, decisions and events to
    // the end of the container. The simulation report has fixed key order.
    const top = Object.keys(live)
    const ordered = (b) => JSON.stringify(Object.fromEntries(top.map((key) => [key, b[key]])))
    assert.deepEqual(Object.keys(copy).sort(), top.slice().sort())
    const ticks = createHash('sha256'),
      motion = createHash('sha256')
    let samples = 0
    for (;;) {
      const state = ordered(copy)
      if (state !== JSON.stringify(live)) {
        console.log('State mismatch at', c.slug, right, live.tick)
        assert.deepEqual(copy, live)
        throw Error('unexpected property order')
      }
      ticks.update(state)
      if (live.tick % 7 === 0 || live.result) {
        const p = sample(live, live.tick - 0.36)
        assert.deepEqual(sample(copy, live.tick - 0.36), p)
        motion.update(JSON.stringify(p))
        samples += p.length
      }
      if (live.result) break
      stepView(live)
      ordinary.save(live)
      stepView(copy, q.tape.advanceFrame)
    }
    assert.deepEqual(packet(q.b), packet(live))
    const jumps = new Set([
      live.tick,
      1,
      0,
      19,
      20,
      21,
      31,
      32,
      33,
      live.tick - 1,
      ...q.b.mounts.map((m) => m.exit).filter(Boolean),
    ])
    for (let t = live.tick; t > 0; t -= 89) jumps.add(t)
    for (const t of [...jumps].sort((a, b) => b - a)) {
      const normal = seekView(ordinary, t),
        cached = seekView(q.tape, t)
      assert.deepEqual(cached, normal)
      assert.deepEqual(sample(cached, t - 0.72), sample(normal, t - 0.72))
    }
    assert.deepEqual(q.tape.seek(-1), playExample(c, right))
    assert.deepEqual(packet(q.tape.seek(live.tick + 1)), packet(live))
    const row = {
      slug: c.slug,
      right,
      states: live.tick + 1,
      samples,
      jumps: jumps.size,
      ...q.tape.costs,
      all: ticks.digest('hex'),
      motion: motion.digest('hex'),
      ...packet(live),
    }
    rows.push(row)
    console.log(row.slug, row.right, row.states, row.samples, row.jumps, row.typedBytes)
  }
if (process.argv.includes('--save')) writeFileSync(file, JSON.stringify(rows, null, 2) + '\n')
else assert.deepEqual(rows, JSON.parse(readFileSync(file)))
const sum = (k) => rows.reduce((n, r) => n + r[k], 0)
console.log(
  'PASS cached states',
  sum('states'),
  'motion poses',
  sum('samples'),
  'reverse seeks',
  sum('jumps'),
)
