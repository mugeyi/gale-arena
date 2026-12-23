import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AnimationMixer, Skeleton } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { prepareCompany } from './company.js'
import { updateSkin } from './pose-sampler.js'

const paths = ['v4/company', 'mixamo/company', 'riders/riders', 'arsenal/arsenal']
const source = await prepareCompany(
  ...paths.map((p) => new Uint8Array(readFileSync('human-motion/' + p + '.glb')).buffer),
)
const root = clone(source.root)
const ref = clone(source.root)
const mixer = new AnimationMixer(ref)
const skin = root.getObjectByName('Uniform').skeleton
const bones = Object.fromEntries(skin.bones.map((b) => [b.name, b]))
const sample = source.bindLayers(bones)
const clips = Object.keys(source.clips)
  .filter((n) => n.endsWith('/base'))
  .map((n) => n.slice(0, -5))
let count = 0
for (let i = 0; i < clips.length; i++) {
  const clip = clips[i],
    other = clips[(i + 7) % clips.length]
  for (const phase of [0, 0.125, 0.319, 0.5, 0.821, 0.999999, 1]) {
    for (const w of [1, 0.63, 0.17]) {
      mixer.stopAllAction()
      const rows = []
      for (const suffix of ['/base', '/upper']) {
        rows.push([clip + suffix, phase, w])
        if (w < 1) rows.push([other + suffix, 1 - phase, 1 - w])
      }
      for (const [name, t, weight] of rows) {
        const action = mixer.clipAction(source.clips[name]).play().setEffectiveWeight(weight)
        action.time = t * action.getClip().duration
      }
      mixer.update(0)
      // The compiled path does not restore last frame's pre-IK rotations.
      // Even an unchanged sample must replace a previous contact solve.
      bones.HandL.rotateY(0.37)
      bones.ForearmR.rotateX(-0.18)
      bones.CalfR.rotateZ(0.31)
      sample(rows)
      root.updateMatrixWorld(true)
      ref.updateMatrixWorld(true)
      const baseline = ref.getObjectByName('Uniform').skeleton
      Skeleton.prototype.update.call(baseline)
      updateSkin.call(skin)
      assert(
        skin.boneMatrices.every((v, j) => v === baseline.boneMatrices[j]),
        [clip, phase, w].join('/'),
      )
      count++
    }
  }
}
console.log('PASS', clips.length, 'clips,', count, 'skin comparisons with Three.js')
