import assert from 'node:assert/strict'
import { init, hz } from '../../sim.js'
import { stepView, motionSample } from '../../view-motion.js'
import { plan } from '../../company.js'

// Replay the opening march at different render rates. The outer archer
// used to return to walk at frames 59, 89, ... 299 at 60 fps.
function march(fps) {
  const b = init(17)
  const trace = []
  for (let frame = 0; frame < 5 * fps; frame++) {
    const t = (frame * hz) / fps
    while (b.tick < Math.ceil(t)) stepView(b)
    const f = t - b.tick + 1
    for (const u of b.units) {
      if (u.k !== 2) continue
      const { velocity } = motionSample(b, u, f)
      const metres = u.path - (1 - f) * Math.hypot(u.vx, u.vz) / hz
      const { list } = plan({
        k: u.k, u, m: false, phase: 0, velocity, metres, bow: true, pre: 15, endTick: -100,
      }, t, 'mix')
      const weight = layer => list.find(([name]) => name === 'MixBowRun/' + layer)?.[2] ?? 0
      const run = weight('base')
      assert.equal(run, weight('upper'))
      if (u.id === 35 && t >= hz) assert.ok(run > 0.5, 'lost running gait at ' + t)
      if (Number.isInteger(t)) trace.push([u.id, t, run])
    }
  }
  assert.ok(trace.some(([id]) => id === 35))
  return trace
}
assert.deepEqual(march(60), march(20))
console.log('PASS bow march, shared gait and fixed-step sampling')
