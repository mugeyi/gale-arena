import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import * as T from 'three'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const reference = JSON.parse(fs.readFileSync('.work/mocap/reference.json'))
const result = await new GLTFLoader().parseAsync(
  new Uint8Array(fs.readFileSync('human-motion/mocap/sword.glb')).buffer,
  '',
)
const { scene, animations } = result
const mixer = new T.AnimationMixer(scene)
const skin = scene.getObjectByName('Uniform').skeleton
const report = { clips: animations.length, bones: skin.bones.length, checked: 0, error: 0 }
for (const c of animations) {
  assert(reference[c.name], c.name)
  const a = mixer.clipAction(c)
  a.setLoop(T.LoopOnce, 1)
  a.clampWhenFinished = true
  a.play()
  for (const [frame, ref] of Object.entries(reference[c.name])) {
    a.time = Math.min(c.duration, +frame * 0.0083333)
    mixer.update(0)
    scene.updateMatrixWorld(true)
    for (const [i, b] of skin.bones.entries()) {
      const m = b.matrixWorld.clone().multiply(skin.boneInverses[i])
      const e = Math.max(...m.elements.map((v, k) => Math.abs(v - ref[b.name][k])))
      assert(Number.isFinite(e))
      if (e > report.error) {
        report.error = e
        report.worst = [c.name, frame, b.name]
      }
      report.checked++
    }
  }
  a.stop()
}
console.log(report)
fs.writeFileSync('human-motion/mocap/parity.json', JSON.stringify(report, null, 2) + '\n')
assert.equal(report.clips, 3)
assert(report.error < 0.0001)
