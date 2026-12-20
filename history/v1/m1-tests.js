import assert from 'node:assert/strict'
import { init, finish, step, observe, report } from './sim.js'
import { validate, plans, decide } from './orders.js'
import { restore, archive } from './replay.js'
import { readFileSync } from 'node:fs'
import { uphill, ground } from './terrain.js'
import { value, verifyProgram } from './program.js'
const read = (f) => JSON.parse(readFileSync(f))
function test(name, fn) {
  fn()
  console.log('PASS', name)
}
test('v16 compatibility and auditable observations', () => {
  assert.deepEqual(plans.slice(0, 11), read('baseline-v16/plans.json'))
  assert.deepEqual(plans[11], validate(read('trend.json')))
  assert.equal(restore(read('paired-801.json')).b.tick, 1532)
})
test('transient, sustained, release and no re-entry', () => {
  for (const team of [0, 1]) {
    const [a, e] = observe(init().units, team),
      m = Array(16).fill(0)
    function at(t, n) {
      for (const v of e) {
        if (v.role === 0) v.x = 35 - t * 2
        if (v.role === 3) v.x = v.index < n ? 4 : 40
      }
      decide(plans[11], a, e, t, m)
      return m[0]
    }
    assert.equal(at(4, 0), 0)
    assert.equal(at(4.5, 0), 0)
    assert.equal(at(5, 6), 0)
    assert.equal(at(5.5, 0), 0)
    assert.equal(at(6, 0), 0)
    assert.equal(at(6.5, 0), 1)
    assert.equal(at(7, 6), 1)
    assert.equal(at(7.5, 6), 0)
    for (let t = 8; t <= 14; t += 0.5) assert.equal(at(t, 0), 0)
  }
})
test('slope sampling, symmetry and budget', () => {
  for (let x = -60; x <= 60; x += 3)
    for (let z = -40; z <= 40; z += 4) {
      const p = uphill(x, z, 1, -1)
      assert.equal(p, uphill(-x, -z, -1, 1))
      assert(p >= 0.82 && p <= 1)
      assert.equal(value(['pace', x, z, 1, -1], { slopes: 0 }), 1)
      assert(Math.abs(value(['pace', x, z, 1, -1], { slopes: 1 }) - p) < 0.00001)
      assert(Math.abs(value(['height', x, z], {}) - ground(x, z)) < 0.00001)
    }
  assert.throws(() => verifyProgram({ rules: [{ score: ['pace', 0, 0, 1, 1] }] }))
})
test('v7 full replay and mirror', () => {
  const file = read('trend-901.json')
  assert.equal(file.version, 7)
  const { b, tape } = restore(file)
  assert.deepEqual(report(tape.seek(b.tick)), report(b))
  const other = finish(
    init(901, plans[0], plans[11], undefined, undefined, false, false, true, true, true, 0),
  )
  assert.equal(b.tick, other.tick)
  for (const u of b.units) {
    const v = other.units[(u.id + 50) % 100]
    assert(u.hp === v.hp && u.x === -v.x && u.z === -v.z && u.dead === v.dead)
  }
  assert.throws(() => restore({ ...file, version: 6 }), /复算/)
})
test('multi-rank wheel capped for both sides', () => {
  const plan = validate({
    name: '转向',
    rules: [{ group: 'guard', mode: 'move', at: [-40, 0], face: 90, wheel: 30, cols: 7 }],
  })
  const b = init(9, plan, plan)
  for (let i = 0; i < 65; i++) {
    step(b)
    for (const u of b.units.filter((u) => !u.k))
      assert(Math.abs(u.cmd.face - (Math.min(6, Math.floor(i / 10) + 1) * Math.PI) / 12) < 1e-6)
  }
  assert.throws(() => validate({ name: '错', rules: [{ ...plan.rules[0], wheel: 700 }] }))
})
test('portable route sample chooses by terrain for both armies', () => {
  const p = validate(read('route.json'))
  for (const slopes of [true, false]) {
    const b = init(12, p, p, undefined, undefined, false, false, true, true, slopes)
    step(b)
    for (const team of [0, 1]) {
      const z = slopes ? 16 : 24
      assert.equal(b.memory[team][7], z)
      const g = b.groups[team].find((g) => g.id === 2)
      assert.equal(g.z, team ? -z : z)
    }
  }
})
