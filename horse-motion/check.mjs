import fs from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
const dir = '.work/horse-r2/'
const input = JSON.parse(fs.readFileSync(dir + 'input.json'))
const offsets = { HL: 0, HR: 0.145, FL: 0.366, FR: 0.527 }
const audit = { speed: input.speed, fps: input.fps, hashes: input.hashes, node: input.node }
for (const tag of ['old', 'transfer', 'run']) {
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
  const shoes = []
  g.scene.traverse((m) => {
    if (m.isSkinnedMesh) {
      meshes++
      bones = m.skeleton.bones
      if (m.name.startsWith('hoof')) shoes.push(m)
      const a = m.geometry.attributes.skinWeight
      for (let i = 0; i < a.count; i++) {
        const w = new T.Vector4().fromBufferAttribute(a, i)
        assert(Math.abs(w.manhattanLength() - 1) < 0.0001)
        if (w.y > 0) blend++
        verts++
      }
    }
  })
  assert.equal(shoes.length, 4)
  const pick = (n) => bones.find((b) => b.name === n)
  const pos = (n) => new T.Vector3().setFromMatrixPosition(pick(n).matrixWorld)
  const at = (i) => {
    mix.setTime(i / 120)
    g.scene.updateMatrixWorld(true)
    return bones.map((b) => b.matrixWorld.clone())
  }
  const prev = {},
    peaks = {},
    times = {},
    planted = {},
    centers = {},
    h = {},
    raw = {},
    air = []
  let gap = 100,
    min = 100,
    max = -100,
    drift = 0,
    error = 0,
    ref,
    loop = 0,
    scale = 0,
    contact = 0,
    ankleGap = 100
  for (let i = 0; i <= 144; i++) {
    const sample = at(i)
    if (i === 0) ref = sample
    if (i === 72 || i === 144)
      for (let j = 0; j < bones.length; j++)
        loop = Math.max(loop, ...sample[j].elements.map((x, k) => Math.abs(x - ref[j].elements[k])))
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
      scale = Math.max(scale, ...b.scale.toArray().map((x) => Math.abs(x - 1)))
    }
    let lowest = 100
    for (const m of shoes) {
      const idx = m.geometry.attributes.skinIndex.getX(0),
        b = m.skeleton.bones[idx],
        k = b.name.slice(-2)
      const v = pos('Hoof' + k)
      centers[k] = v
      const t = (((i / 72 - offsets[k]) % 1) + 1) % 1
      const old = input.frames[i].legs[k]
      const support = tag === 'run' ? t < (k[0] === 'F' ? 0.265 : 0.258) : old.contact
      if (tag !== 'run')
        error = Math.max(
          error,
          Math.abs(v.x - ((k[0] === 'F' ? 0.59 : -0.59) + old.x)),
          Math.abs(v.y - 0.135 - old.lift),
        )
      let y = 100
      for (let j = 0; j < m.geometry.attributes.position.count; j++) {
        const p = m.getVertexPosition(j, new T.Vector3()).applyMatrix4(m.matrixWorld)
        y = Math.min(y, p.y)
      }
      if (support) {
        const world = v.clone()
        world.x += (input.speed * i) / 120
        if (planted[k]) drift = Math.max(drift, world.distanceTo(planted[k]))
        else planted[k] = world
        contact = Math.max(contact, Math.abs(y))
      } else delete planted[k]
      lowest = Math.min(lowest, y)
      h[k] = Math.max(h[k] ?? 0, y)
      min = Math.min(min, y)
    }
    for (let side of ['L', 'R']) {
      const d = centers['F' + side].distanceTo(centers['H' + side])
      if (d < gap) {
        gap = d
        raw.closest = [i, side]
      }
      ankleGap = Math.min(ankleGap, pos('FetlockF' + side).distanceTo(pos('FetlockH' + side)))
    }
    max = Math.max(max, lowest)
    if (lowest > 0.005) air.push(i)
  }
  at(50)
  const rewind = at(0)
  for (let j = 0; j < bones.length; j++) assert(rewind[j].equals(ref[j]))
  const peak = Object.entries(peaks)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k, v]) => [k, Math.round(v * 10) / 10, times[k]])
  assert.equal(bones.length, 48)
  assert.equal(meshes, 19)
  assert(drift < 0.00001 && contact < 0.003 && min > -0.0011)
  if (tag === 'run') {
    assert(loop < 1e-5 && scale < 1e-5 && gap > 0.25 && air.length > 0)
    assert(Math.max(...Object.values(peaks)) < 8)
    error = null
  } else assert(error < 1e-5)
  audit[tag] = {
    meshes,
    verts,
    blend,
    drift,
    error,
    peak,
    min,
    max,
    h,
    contact,
    air: air.length,
    scale,
    gap,
    ankleGap,
    loop,
    ...raw,
  }
  console.log(tag, audit[tag])
}
fs.writeFileSync(dir + 'evidence.json', JSON.stringify(audit, null, 2) + '\n')
