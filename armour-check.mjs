import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { prepareCompany } from './company.js'
import { equip, fieldKit } from './armour.js'
import { Sculpt } from './art.js'

const source = await prepareCompany(new Uint8Array(readFileSync('human-motion/v4/company.glb')).buffer)
// In the rest pose the cuff and fingers sit against the hip. An edge between
// them stretches into a sheet as soon as the archer raises the bow.
function checkLimbSeparation(mesh) {
  const { index, attributes: a } = mesh.geometry
  const regions = mesh.skeleton.bones.map(({ name }) =>
    /^(Forearm|Radius|Wrist|Hand|Thumb|Finger)/.test(name) ? 1 :
    /^(Pelvis|Thigh|Quad|Calf)/.test(name) ? 2 : 0,
  )
  let bridges = 0
  for (let i = 0; i < index.count; i += 3) {
    let mask = 0
    for (let j = i; j < i + 3; j++) mask |= regions[a.skinIndex.getX(index.getX(j))]
    if (mask === 3) bridges++
  }
  assert.equal(bridges, 0, 'triangles connecting arms to hips or legs')
}
function check(mesh) {
  const { index, attributes: a } = mesh.geometry
  for (const i of index.array) assert(i < a.position.count)
  for (const attr of Object.values(a)) {
    assert.equal(attr.count, a.position.count)
    assert(attr.array.every(Number.isFinite))
  }
  const bones = mesh.skeleton.bones.length
  for (let i = 0; i < a.position.count; i++) {
    let total = 0
    for (let d = 0; d < 4; d++) {
      assert(a.skinIndex.getComponent(i, d) < bones)
      total += a.skinWeight.getComponent(i, d)
    }
    assert(Math.abs(total - 1) < 0.001)
  }
}
for (let k = 0; k < 6; k++) {
  for (const team of [0, 1]) {
    const root = clone(source.root),
      body = root.getObjectByName('Uniform'),
      kit = root.getObjectByName('sallet1')
    body.geometry = source.palettes.Uniform[team]
    const original = body.geometry
    const dress = equip(source, root, { k, team })
    dress(true)
    checkLimbSeparation(body)
    check(kit)
    const detailed = kit.geometry
    dress(false)
    check(body)
    checkLimbSeparation(body)
    assert(!kit.visible && !root.getObjectByName('hood1').visible)
    assert(body.geometry.index.count < original.index.count)
    dress(true)
    assert(kit.visible)
    assert.equal(kit.geometry, detailed)
    assert.equal(body.geometry, original)
  }
  for (const near of [false, true]) {
    const model = new Sculpt(true)
    fieldKit(model, k, near)
    assert(model.i.length > 0 && model.i.every((i) => i >= 0 && i < model.p.length / 3))
  }
}
console.log('PASS six roles, both teams, near-field-near, weights, indices and fallback torsos')
