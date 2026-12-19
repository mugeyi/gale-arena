import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import * as T from 'three'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const load = (name) =>
  new GLTFLoader().parseAsync(new Uint8Array(fs.readFileSync(name + '.glb')).buffer, '')
const { scene } = await load('human-motion/v4/company')
const mesh = scene.getObjectByName('Uniform')
const { bones } = mesh.skeleton
const byName = (n) => bones.find((b) => b.name === n)
const { position: p, skinIndex: idx, skinWeight: weight } = mesh.geometry.attributes
scene.updateMatrixWorld(true)
const regions = {}
for (const [label, name] of Object.entries({ shoulder: 'Upper', elbow: 'Forearm', knee: 'Calf' })) {
  for (const side of ['R', 'L']) {
    const origin = byName(name + side).getWorldPosition(new T.Vector3())
    const group = []
    for (let i = 0; i < p.count; i++) {
      const v = new T.Vector3().fromBufferAttribute(p, i)
      if (v.distanceTo(origin) > 0.118) continue
      const include = new RegExp(
        (label === 'knee' ? '^(Thigh|Calf|Quad)' : '^(Upper|Biceps|Forearm|Radius)') + side + '$',
      )
      if (
        ![0, 1, 2, 3].some(
          (j) => weight.getComponent(i, j) > 0 && include.test(bones[idx.getComponent(i, j)].name),
        )
      )
        continue
      group.push(i)
    }
    assert(group.length > 10)
    regions[label + side] = { group, bone: name + side, count: group.length, minRadius: 1, maxRadius: 0 }
  }
}
const lengths = bones.map((b) => b.position.length())
const { animations } = await load('human-motion/mocap/sword')
const mixer = new T.AnimationMixer(scene)
let error = 0
for (const clip of animations) {
  const action = mixer.clipAction(clip).play()
  for (let j = 0; j < Math.round(clip.duration * 120); j++) {
    action.time = j * 0.0083333
    mixer.update(0)
    scene.updateMatrixWorld(true)
    bones.forEach((b, i) => {
      if (b.name !== 'Pelvis') error = Math.max(error, Math.abs(lengths[i] - b.position.length()))
    })
    for (const r of Object.values(regions)) {
      const joint = byName(r.bone).getWorldPosition(new T.Vector3())
      const distance = r.group.map((i) =>
        mesh.getVertexPosition(i, new T.Vector3()).applyMatrix4(mesh.matrixWorld).distanceTo(joint),
      )
      const radius = Math.sqrt(distance.reduce((s, d) => s + d * d, 0) / distance.length)
      assert(Number.isFinite(radius))
      if (radius < r.minRadius) {
        r.minRadius = radius
        r.worst = [clip.name, j]
      }
      r.maxRadius = Math.max(r.maxRadius, radius)
    }
  }
  action.stop()
}
for (const region of Object.values(regions)) delete region.group
console.log(error, regions)
assert(error < 1e-5)
fs.writeFileSync('human-motion/chain/skin.json', JSON.stringify({ error, regions }, null, 2) + '\n')
