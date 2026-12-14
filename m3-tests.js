import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { hoofPath, solveLeg, carry } from './stride.js'
const read = (f) => JSON.parse(readFileSync(f))
const tau = 2 * Math.PI
// Isolate the longitudinal component on a level belt, at steady speed.
// Old stance defined by zero requested hoof lift, samples strictly inside each support window.
function trial(speed, version) {
  const power = Math.min(speed / 2.6, 1),
    t = Math.max(0, Math.min(1, (speed - 2.6) / 3.6)),
    g = t * t * (3 - 2 * t)
  let drift = 0,
    travel = 0,
    worstStretch = 1
  for (const end of [1, -1])
    for (const side of [1, -1]) {
      let prev
      for (let i = 0; i <= 1440; i++) {
        const phase = (tau * i) / 720
        let dx, contact
        if (version === 18) {
          const p =
            phase +
            (side === 1 ? 0 : Math.PI - 1.94 * g) +
            (end === 1 ? 0 : 3.05 - 0.94 * Math.max(0, Math.min(1, (speed - 2) / 4)))
          const a =
            (0.36 + 0.16 * Math.max(0, Math.min(1, (speed - 2) / 4))) * Math.sin(p) * power - 0.126 * end
          const b = a + 0.231 * end - 0.71 * Math.max(0, Math.cos(p)) * power * end
          const h = 1.31 + 0.034 * power * Math.sin(phase * 2) - 0.612 * Math.cos(a)
          const scale =
            1 +
            Math.min(
              0.45,
              Math.max(-0.27, (h - 0.674 * Math.cos(b) - 0.16 * Math.max(0, Math.cos(p)) * power) * 1.54),
            )
          dx = 0.612 * Math.sin(a) + 0.674 * scale * Math.sin(b)
          contact = Math.cos(p) <= 0
        } else {
          const r = hoofPath(phase, side, end, power, g)
          dx = r.x
          contact = r.contact
          const y = 1.31 + 0.034 * power * Math.sin(phase * 2) - r.lift - 0.135
          const { upper, lower, scale } = solveLeg(dx, y, end)
          assert(Math.abs(scale * (0.626 * Math.sin(upper) + 0.613 * Math.sin(lower)) - dx) < 1e-9)
          assert(Math.abs(scale * (0.626 * Math.cos(upper) + 0.613 * Math.cos(lower)) - y) < 1e-9)
          worstStretch = Math.max(worstStretch, scale)
        }
        const x = phase / 1.94 + dx
        if (contact && prev?.contact) {
          drift += Math.abs(x - prev.x)
          travel += tau / 720 / 1.94
        }
        prev = { contact, x }
      }
    }
  return {
    speed,
    version,
    driftPerMeter: drift / travel,
    worstStretch: version === 18 ? null : worstStretch,
  }
}
const rows = []
for (const speed of [2.6, 4.5, 6.35]) {
  const a = trial(speed, 18),
    b = trial(speed, 19)
  assert(b.driftPerMeter < a.driftPerMeter)
  assert(b.worstStretch < 1.16)
  rows.push(a, b)
}
console.table(rows)
writeFileSync('m3-stride.json', JSON.stringify(rows, null, 2))
console.log('PASS support slip and inverse kinematics')
for (const riding of [true, false]) {
  assert.equal(carry(10, riding, 0, false), 1)
  assert.equal(carry(1, riding, 0, false), 0)
  assert.equal(carry(10, riding, 1, false), 0)
  assert.equal(carry(10, riding, 0, true), 0)
}
console.log('PASS approach, animation contact and formation poses')
const before = read('baseline-v18/shots.json').frames,
  after = read('m3-shots.json').frames
assert.equal(after.length, 11)
for (const [i, f] of after.entries()) {
  const old = before[i]
  assert(f.hash === old.hash && f.t === old.t && f.id === old.id)
  assert(f.camera.every(Number.isFinite))
}
console.log('PASS 11 pre/post visual checkpoint states')
