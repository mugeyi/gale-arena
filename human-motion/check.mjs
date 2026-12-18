import fs from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
const dir = '.work/human-r1/'
const raw = JSON.parse(fs.readFileSync(dir + 'input.json'))
const results = {}
for (const tag of ['old', 'transfer', 'cut']) {
  const data = fs.readFileSync(dir + tag + '.glb')
  const g = await new GLTFLoader().parseAsync(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.length),
    '',
  )
  const mix = new T.AnimationMixer(g.scene),
    act = mix.clipAction(g.animations[0])
  act.setLoop(T.LoopOnce, 1)
  act.clampWhenFinished = true
  act.play()
  let bones,
    meshes = 0,
    verts = 0,
    blend = 0
  g.scene.traverse((m) => {
    if (m.isSkinnedMesh) {
      meshes++
      bones = m.skeleton.bones
      const a = m.geometry.attributes.skinWeight
      for (let i = 0; i < a.count; i++) {
        const w = new T.Vector4().fromBufferAttribute(a, i)
        assert(Math.abs(w.manhattanLength() - 1) < 0.0001)
        if (w.y > 0) blend++
        verts++
      }
    }
  })
  const pick = (n) => bones.find((b) => b.name === n)
  const pos = (n) => new T.Vector3().setFromMatrixPosition(pick(n).matrixWorld)
  const at = (i) => {
    mix.setTime(i / 120 + g.animations[0].tracks[4].times[0])
    g.scene.updateMatrixWorld(true)
    return bones.map((b) => b.matrixWorld.clone())
  }
  const prev = {},
    peaks = {},
    times = {}
  let grip = 0,
    drift = 0,
    error = 0,
    ref
  for (let i = 0; i <= 144; i++) {
    const sample = at(i)
    if (i === 54) ref = sample
    for (const b of bones) {
      const q = b.getWorldQuaternion(new T.Quaternion())
      if (i) {
        const d = (prev[b.name].angleTo(q) * 180) / Math.PI
        if (d > (peaks[b.name] ?? 0)) {
          peaks[b.name] = d
          times[b.name] = i
        }
      }
      prev[b.name] = q
    }
    for (const [side, sign] of [
      ['L', -1],
      ['R', 1],
    ]) {
      const a = pos('Hand' + side)
      grip = Math.max(grip, a.distanceTo(pos('Grip' + side)))
      if (tag !== 'cut')
        error = Math.max(
          error,
          a.distanceTo(
            new T.Vector3().setFromMatrixPosition(
              new T.Matrix4().fromArray(raw.frames[i]['fingers' + sign][0]),
            ),
          ),
        )
    }

    if (tag === 'cut') {
      const v = new T.Vector3(0.135, -0.909, -0.121)
        .applyMatrix4(
          g.scene.getObjectByName('doublet1').skeleton.boneInverses[bones.indexOf(pick('FootL'))],
        )
        .applyMatrix4(pick('FootL').matrixWorld)
        .sub(new T.Vector3(-0.308 + 0.135 * Math.cos(0.32), 0.002, -0.196 - 0.135 * Math.sin(0.32)))
      drift = Math.max(drift, v.length())
    }
  }
  at(10)
  let check = at(54)
  for (let j = 0; j < bones.length; j++) assert(check[j].equals(ref[j]))
  const peak = Object.entries(peaks)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k, v]) => [k, Math.round(v * 10) / 10, times[k]])
  assert.equal(bones.length, 62)
  assert.equal(meshes, 17)
  assert(grip < 1e-5 && drift < 1e-5 && error < 1e-5)
  if (tag === 'cut') assert(Math.max(...Object.values(peaks)) < 14)
  console.log(tag, meshes, verts, blend, grip, drift, error, peaks.ForearmR)
  results[tag] = { meshes, verts, blend, grip, drift, error, peak }
}
fs.writeFileSync(dir + 'verify.json', JSON.stringify(results, null, 2))
