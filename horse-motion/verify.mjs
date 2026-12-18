import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import * as T from 'three'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { silhouette } from './silhouette.mjs'
import { strides, horsePool, prepareHorses } from '../horse-runtime.js'
import { sampleStride, strideAt } from '../horse-clock.js'
import { init } from '../sim.js'
import { stepView, seekView } from '../view-motion.js'
import { recording } from '../replay.js'
const path = '.work/horse-v3/'
const raw = fs.readFileSync('horse-motion/horse.glb')
const digest = (b) => createHash('sha256').update(b).digest('hex')
const data = new Uint8Array(raw).buffer
const ref = JSON.parse(fs.readFileSync(path + 'blender.json'))
const g = await new GLTFLoader().parseAsync(data, '')
const skin = g.scene.getObjectByName('Coat')
const { bones } = skin.skeleton
const get = (n) => g.scene.getObjectByName(n)
const pos = (n) => new T.Vector3().setFromMatrixPosition(get(n).matrixWorld)
const shoes = []
g.scene.traverse((m) => {
  if (!m.isSkinnedMesh) return
  if (m.name.startsWith('hoof')) shoes.push(m)
  const { skinWeight, skinIndex } = m.geometry.attributes
  assert.equal(skinWeight.itemSize, 4)
  for (let i = 0; i < skinWeight.count; i++) {
    const w = new T.Vector4().fromBufferAttribute(skinWeight, i)
    assert(Math.abs(w.manhattanLength() - 1) < 1e-4)
    const sides = new Set()
    for (let j = 0; j < 4; j++)
      if (w.getComponent(j) > 0) {
        const b = bones[skinIndex.getComponent(i, j)].name
        if (/(F|H)[LR]$/.test(b)) sides.add(b.slice(-1))
      }
    assert(sides.size < 2)
  }
})
const gait = {
  Idle: [1, 1, 0, 0, 0, 0],
  Walk: [0.625, 0.635, 0, 0.5, 0.25, 0.75],
  Trot: [0.429, 0.429, 0, 0.5, 0.5, 0],
  Canter: [0.298, 0.3, 0, 0.274, 0.274, 0.531],
  Gallop: [0.265, 0.258, 0, 0.145, 0.366, 0.527],
}
const result = {
  glb: digest(raw),
  sim: digest(fs.readFileSync('sim.js')),
  node: process.version,
  bones: bones.length,
  actions: {},
}
const keys = ['HL', 'HR', 'FL', 'FR']
assert.equal(g.animations.length, 5)
assert.equal(shoes.length, 4)
const map = []
for (const clip of g.animations) {
  const mix = new T.AnimationMixer(g.scene)
  const a = mix.clipAction(clip)
  a.setLoop(T.LoopOnce, 1)
  a.clampWhenFinished = true
  a.play()
  const vis = silhouette(g.scene)
  const name = clip.name,
    foot = gait[name],
    planted = {},
    prev = {}
  let drift = 0,
    min = 1,
    scale = 0,
    parity = 0,
    loop = 0,
    angle = 0,
    peak = '',
    air = 0,
    start,
    join = 0,
    wrong = 0
  for (let i = 0; i <= 60; i++) {
    mix.setTime(i / 60)
    g.scene.updateMatrixWorld(true)
    if (i < 60) vis.sample(i)
    if (!i) start = bones.map((b) => b.matrixWorld.clone())
    for (const [j, b] of bones.entries()) {
      scale = Math.max(scale, ...b.scale.toArray().map((v) => Math.abs(v - 1)))
      let q = b.getWorldQuaternion(new T.Quaternion())
      if (i) {
        const delta = (prev[b.name].angleTo(q) * 180) / Math.PI
        if (delta > angle) {
          angle = delta
          peak = b.name + ' ' + i
        }
      }
      prev[b.name] = q
      if (i === 60)
        loop = Math.max(loop, ...b.matrixWorld.elements.map((v, k) => Math.abs(v - start[j].elements[k])))
    }
    let lowest = Infinity
    for (const shoe of shoes) {
      const k = bones[shoe.geometry.attributes.skinIndex.getX(0)].name.slice(-2)
      const f = k[0] === 'F',
        phase = (1 + i / 60 - foot[2 + keys.indexOf(k)]) % 1
      const chain = ['Upper', f ? 'Elbow' : 'Stifle', f ? 'Carpus' : 'Hock', 'Fetlock', 'Hoof'].map((n) =>
        pos(n + k),
      )
      const lengths = f ? [0.365, 0.373, 0.378, 0.151] : [0.387, 0.397, 0.385, 0.151]
      for (let j = 0; j < 4; j++)
        join = Math.max(join, Math.abs(chain[j].distanceTo(chain[j + 1]) - lengths[j]))
      const axis = chain[2].clone().sub(chain[1]).cross(chain[3].clone().sub(chain[2]))
      if (axis.z * (f ? 1 : -1) > 0.00001) wrong++
      const p = chain[4]
      p.x += (strides[name] * i) / 60
      if (phase < foot[f ? 0 : 1] - 1e-8) {
        if (planted[k]) drift = Math.max(drift, p.distanceTo(planted[k]))
        else planted[k] = p
      } else delete planted[k]
      for (let j = 0; j < shoe.geometry.attributes.position.count; j++)
        lowest = Math.min(
          lowest,
          shoe.getVertexPosition(j, new T.Vector3()).applyMatrix4(shoe.matrixWorld).y,
        )
    }
    min = Math.min(min, lowest)
    if (lowest > 0.005 && i < 60) air++
    if (i % 5 === 0) {
      const pts = ref[name][i]
      if (!map.length) {
        const v = Array.from({ length: skin.geometry.attributes.position.count }, (_, j) =>
          skin.getVertexPosition(j, new T.Vector3()).applyMatrix4(skin.matrixWorld),
        )
        for (const p of pts) {
          let idx = -1,
            d = Infinity
          const target = new T.Vector3(...p)
          for (let j = 0; j < v.length; j++) {
            let t = v[j].distanceToSquared(target)
            if (t < d) {
              d = t
              idx = j
            }
          }
          map.push(idx)
        }
      }
      for (const [j, p] of pts.entries())
        parity = Math.max(
          parity,
          skin
            .getVertexPosition(map[j], new T.Vector3())
            .applyMatrix4(skin.matrixWorld)
            .distanceTo(new T.Vector3(...p)),
        )
    }
  }
  result.actions[name] = {
    drift,
    min,
    scale,
    loop,
    parity,
    angle,
    peak,
    air,
    join,
    wrong,
    visibility: vis.report().min,
  }
  assert(
    drift < 1e-5 &&
      min > -0.001 &&
      scale < 1e-5 &&
      loop < 1e-5 &&
      parity < 0.0001 &&
      join < 1e-5 &&
      wrong === 0 &&
      angle < 13,
    name,
  )
  assert(Math.min(...Object.values(vis.report().min)) > 250)
  assert(air > 0 === !['Idle', 'Walk'].includes(name))
  console.log(name, result.actions[name])
  mix.stopAllAction()
}
const field = fs.readFileSync('horse-motion/field.glb')
const asset = await prepareHorses(data, new Uint8Array(field).buffer),
  scene = new T.Scene(),
  pool = horsePool(scene, asset)
result.field = digest(field)
const actors = []
for (let i = 0; i < 100; i++)
  actors.push(pool.pose({ id: i, team: i % 2, k: 3 + (i % 3) }, new T.Matrix4(), 6.35, 4, 1))
assert.equal(new Set(actors.map((a) => a.mesh.skeleton)).size, 100)
assert.equal(new Set(actors.map((a) => a.mesh.geometry)).size, 6)
const b = init(17),
  tape = recording(b),
  samples = new Map()
for (let i = 1; i <= 112; i++) {
  stepView(b)
  tape.save(b)
  samples.set(i, strideAt(b.units[36], i, 0.35))
}
for (const tick of [103, 51, 68, 1, 59, 103]) {
  const replay = seekView(tape, tick)
  assert.equal(strideAt(replay.units[36], tick, 0.35), samples.get(tick))
}
const unit = { id: 0, k: 3, team: 0, path: 0, vx: 0, vz: 0 }
const state = { units: [unit], tick: 0 }
const base = new T.Matrix4()
let floorError = 0,
  rewind = 0,
  peakAngle = 0
const last = {}
sampleStride(state)
for (let i = 1; i <= 240; i++) {
  state.tick = i
  const speed = 4.1 - 4.1 * Math.cos((2 * Math.PI * i) / 240)
  unit.vx = speed
  unit.path += speed / 20
  sampleStride(state)
  for (let n = 0; n < 6; n++) {
    const f = n / 6,
      cycle = strideAt(unit, i, f)
    const actor = pool.pose(unit, base, speed, unit.path, (i + f) / 20, 0, 1, true, cycle)
    for (const k of keys) {
      const m = actor.bones['Hoof' + k].matrixWorld
      floorError = Math.max(floorError, 0.138 - m.elements[13])
      const q = new T.Quaternion().setFromRotationMatrix(m)
      if (last[k]) peakAngle = Math.max(peakAngle, (last[k].angleTo(q) * 180) / Math.PI)
      last[k] = q
    }
    if (n === 3) {
      const ref = actor.bones.HoofHL.matrixWorld.clone()
      pool.pose(unit, base, 1, 3, 1, 0, 1, false, 0.3)
      pool.pose(unit, base, speed, unit.path, (i + f) / 20, 0, 1, true, cycle)
      rewind = Math.max(
        rewind,
        ...ref.elements.map((x, j) => Math.abs(x - actor.bones.HoofHL.matrixWorld.elements[j])),
      )
    }
  }
}
result.runtime = {
  floorError,
  rewind,
  peakAngle,
  near: asset.palettes[6].attributes.position.count,
  far: asset.field[6].attributes.position.count,
}
console.log(result.runtime)
assert(floorError < 0.002 && rewind < 0.00001)
fs.writeFileSync('horse-motion/audit.json', JSON.stringify(result, null, 2) + '\n')
