import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gesture, reaction, impacts, handOnShaft } from './motion.js'
import { hoofPath } from './stride.js'
import { stats } from './sim.js'
for (let k = 0; k < 6; k++) {
  const pre = stats[k][5],
    sample = (dt, id = 0) => gesture(k, id, 100, pre, 100 + dt)
  for (let id = 0; id < (k === 0 ? 3 : 2); id++) {
    assert(sample(-pre, id).every((x) => x === 0))
    assert(sample(16, id).every((x) => x === 0))
    assert.equal(sample(0, id)[5], 1)
    if (k === 2 || k === 4) assert(sample(0, id)[11] === 1 && sample(3, id)[11] === 0)
    if (k === 1 || k === 3) assert(sample(0, id)[6] > sample(-pre * 0.5, id)[6] + 0.3)
    for (let i = -pre * 20; i < 320; i++) {
      const a = sample(i / 20, id),
        b = sample((i + 1) / 20, id)
      assert(a.every((x, j) => Number.isFinite(x) && Math.abs(x - b[j]) < 0.16))
    }
  }
  assert.notDeepEqual(sample(-pre * 0.5), sample(-pre * 0.5, 1))
}
console.log('PASS 13 clips, timing, interpolation, release and return')
assert.equal(reaction(-0.1), 0)
assert.equal(reaction(1.65), 1)
assert.equal(reaction(9), 0)
const units = [
  { x: 1, z: 1 },
  { x: 0, z: 0, a: 0, sign: 1 },
]
assert(impacts({ units, tick: 10, events: [[10, 'strike-block', 0, 1, 8]] }).get(1).block)
for (const pitch of [-0.25, -1, -1.5, -2]) {
  const hand = handOnShaft(0, 0, 0, pitch, 0.24, 0.44)
  assert(Math.abs(Math.hypot(...hand) - 0.44) < 1e-8)
}
const contacts = new Set()
for (const side of [-1, 1])
  for (const end of [-1, 1]) {
    const phase = Array.from(
      { length: 100 },
      (_, i) => hoofPath((i * Math.PI) / 50, side, end, 0.4, 0, 1).contact,
    )
    contacts.add(phase.join())
  }
assert.equal(contacts.size, 4)
console.log('PASS impact onset, grip constraint, four distinct walk phases')
const load = (v) => JSON.parse(readFileSync('movement-v' + v + '.json'))
assert.equal(load(20).flatMap((x) => x.shots).length, 40)
assert.deepEqual(load(19), load(20))
console.log('PASS 40 filmed checkpoints')
