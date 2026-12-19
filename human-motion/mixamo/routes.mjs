import assert from 'node:assert/strict'
import fs from 'node:fs'
import { plan, prepareCompany } from '../../company.js'

const read = (file) => new Uint8Array(fs.readFileSync('human-motion/' + file + '/company.glb')).buffer
const { clips } = await prepareCompany(read('v4'), read('mixamo'))
const selected = new Set()
function sample(k, age, overrides = {}) {
  const s = {
    k,
    u: { id: 0 },
    pre: 8,
    endTick: 240,
    m: k >= 3,
    bow: k === 2 || k === 4,
    phase: 1,
    metres: 3,
    velocity: 0,
    ...overrides,
  }
  const result = plan(s, s.endTick + age, 'mix')
  for (const layer of ['/base', '/upper']) {
    let total = 0
    const seen = new Set()
    for (const [name, time, w] of result.list) {
      if (!name.endsWith(layer)) continue
      assert(clips[name], name)
      assert(!seen.has(name), name)
      seen.add(name)
      assert(time >= 0 && time <= 1 && w > 0)
      if (name.startsWith('Mix')) selected.add(name.split('/')[0])
      if (s.m && layer === '/base') assert(name.startsWith('Ride'))
      total += w
    }
    assert(Math.abs(total - 1) < 0.00005, JSON.stringify(result.list))
  }
  return result
}
for (const k of [0, 1, 2, 3, 4]) {
  for (const portion of [0, 0.3, 0.6, 1]) {
    const acting = { portion, swordPose: k >= 2 && portion >= 0.5, passing: portion > 0 && portion < 1 }
    for (const endTick of [236, 279, 320])
      for (const velocity of [0, 1.35, 1.8, 2.12])
        for (const age of [-25, -6, -0.25, 0, 0.25, 7, 20]) sample(k, age, { acting, endTick, velocity })
  }
}
const used = (result, key) => result.list.some(([name]) => name === key + '/upper')
// C shares the stride clock but must use the separately baked bow grip on both layers.
for (const metres of [0, 0.79, 3.91]) {
  const travel = { velocity: 2.12, metres }
  const runner = sample(0, -20, travel)
  const archer = sample(2, -20, travel)
  assert.deepEqual(archer.list, runner.list.map(([key, time, weight]) => [
    key.replace('MixRun/', 'MixBowRun/'), time, weight,
  ]))
  assert(used(archer, 'MixBowRun'))
}
for (const [age, props, key] of [
  [-20, { velocity: 1.35 }, 'MixWalk'],
  [-20, { velocity: 2.12 }, 'MixRun'],
  [0, { endTick: 236 }, 'MixCross'],
  [0, { endTick: 279 }, 'MixDown'],
  [22, { guard: 1, guardTick: 240, endTick: 220 }, 'MixBlock'],
  [22, { hit: 1, hitTick: 240, endTick: 220 }, 'MixHit'],
])
  assert(used(sample(0, age, props), key), key)
const charge = sample(3, 0, {
  u: { id: 39, charge: true },
  acting: { aligned: 1, primaryGrip: true },
  velocity: 6,
})
assert(used(charge, 'RideBrace') && !used(charge, 'RideLance') && charge.attack === 0)
assert(used(sample(3, 0), 'RideLance'))
assert.equal(selected.size, 18)
assert(!clips['MixPower/base'])
console.log([...selected].sort())
