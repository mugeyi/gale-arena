import assert from 'node:assert/strict'
import fs from 'node:fs'
import { prepareCompany, plan, riderPlan } from '../../company.js'

const read = file => new Uint8Array(fs.readFileSync(new URL('../' + file + '.glb', import.meta.url))).buffer
const { clips } = await prepareCompany(read('v4/company'), read('mixamo/company'), read('riders/riders'))
const names = new Set()
function sample(k, age, extra = {}) {
  const s = { k, bow: k === 4, u: { id: 7 }, metres: 2.5, phase: 0.63, velocity: 6, m: true, pre: 8, endTick: 317, ...extra }
  const t = s.endTick + age
  const result = riderPlan(plan(s, t, 'mix'), s, t)
  for (const layer of ['/upper', '/base']) {
    const rows = result.list.filter(([n]) => n.endsWith(layer))
    let total = 0
    for (const [n, p, w] of rows) {
      assert(clips[n] && w > 0 && p >= 0 && p < 1, n)
      if (n.startsWith('Cavalry')) names.add(n)
      total += w
    }
    assert(Math.abs(total - 1) < 0.00005)
  }
  return result.list
}
const used = (list, name) => list.some(([n]) => n === 'Cavalry' + name + '/upper')
for (let j = -40; j <= 80; j++) {
  const age = j / 4
  const charge = sample(3, age, { u: { id: 15, charge: true }, acting: { aligned: 1, primaryGrip: true } })
  assert(used(charge, 'Lance') && !used(charge, 'Point'))
  for (const k of [3, 4]) {
    const sword = sample(k, age, { acting: { swordPose: true } })
    const armed = sample(k, age, { velocity: k === 3 ? 0.5 : 6 })
    if (age === 0) {
      assert(used(sword, 'Cut'))
      assert(used(armed, k === 3 ? 'Point' : 'Shoot'))
    }
    const off = sample(k, age, { m: false, velocity: 0, u: { id: 15, dead: 317 },
      air: { down: true, age: Math.max(0, age), h: { exit: 317 } } })
    assert.equal(used(off, 'Fall'), age > 0 && age < 16)
    assert(!sample(k, age, { m: false }).some(([n]) => n.startsWith('Cavalry')))
  }
}
assert.equal(names.size, 12)
console.log('6 mounted clips, both layers, 121 fractional samples per case passed')
