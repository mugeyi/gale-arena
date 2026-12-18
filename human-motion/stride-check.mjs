import { init, ground } from '../sim.js'
import { stepView, seekView, motionSample } from '../view-motion.js'
import { recording } from '../replay.js'
import { soldiers } from '../art.js'
import { prepareHorses, horsePool } from '../horse-runtime.js'
import { gaitWeights, strides } from '../horse-clock.js'
import { marchAt, riderMotion } from '../locomotion.js'
import * as T from 'three'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(40, 1.5, 0.01, 300)
const load = (name) => new Uint8Array(fs.readFileSync('horse-motion/' + name + '.glb')).buffer
const source = await prepareHorses(load('horse'), load('field'))
const draw = soldiers(scene, source)
const battle = init(17),
  tape = recording(battle)
const report = {}
function instance(n, i) {
  const m = scene.getObjectByName(n)
  assert(m?.count > i, n)
  const mat = new T.Matrix4()
  m.getMatrixAt(i, mat)
  assert(mat.elements.every(Number.isFinite))
  return mat
}
const P = (m, x = 0, y = 0, z = 0) => new T.Vector3(x, y, z).applyMatrix4(m)
function pose(b, id, f) {
  const u = b.units[id],
    units = b.units.map((o) => (o === u ? u : { ...o, dead: -200 }))
  motionSample(b, u, f)
  camera.position.set(u.x, ground(u.x, u.z) + 1, u.z + 4)
  camera.lookAt(u.x, ground(u.x, u.z) + 1, u.z)
  draw({ ...b, units }, b.tick - 1 + f, 0, camera, true)
  scene.updateMatrixWorld(true)
  return [0, 1].map((i) => [instance('leg', i), instance('boot', i), instance('shoe', i)])
}
let last = {},
  cases = []
for (let i = 1; i <= 540; i++) {
  stepView(battle)
  tape.save(battle)
  for (const [label, id, a, b] of [
    ['walk', 5, 289, 312],
    ['run', 18, 326, 348],
    ['start', 0, 1, 25],
    ['march', 0, 35, 65],
    ['archer', 28, 68, 92],
    ['turn', 31, 517, 539],
    ['lancer', 36, 40, 74],
    ['mountedBow', 43, 35, 63],
    ['captain', 49, 60, 89],
  ]) {
    if (i < a || i > b) continue
    const stats = (report[label] ??= {
      count: 0,
      maxScale: 0,
      maxTravel: 0,
      slip: 0,
      plants: 0,
      stirrup: 0,
      air: 0,
      ground: Infinity,
      knee: 0,
    })
    for (let j = 1; j <= 6; j++) {
      const parts = pose(battle, id, j / 6),
        g = marchAt(battle.units[id], i, j / 6)
      let airborne = true
      for (const [side, [leg, shin, foot]] of parts.entries()) {
        const name = label + side,
          prev = last[name]
        const v = P(foot),
          plant = g?.feet[side]
        stats.maxScale = Math.max(stats.maxScale, new T.Vector3().setFromMatrixScale(leg).y)
        const k = P(shin)
        if (prev) {
          const d = v.distanceTo(prev.v)
          if (d > stats.maxTravel) {
            stats.maxTravel = d
            stats.at = [i, j, side]
          }
          stats.knee = Math.max(stats.knee, k.distanceTo(prev.k))
          if (
            plant &&
            plant.lift === 0 &&
            prev.plant?.lift === 0 &&
            Math.abs(plant.roll) + Math.abs(prev.plant.roll) < 0.001
          ) {
            stats.plants++
            stats.slip = Math.max(stats.slip, d)
          }
        }
        if (g) {
          const geo = scene.getObjectByName('shoe').geometry.attributes.position
          let low = 1
          for (let j = 0; j < geo.count; j++) {
            const p = new T.Vector3().fromBufferAttribute(geo, j).applyMatrix4(foot)
            low = Math.min(low, p.y - ground(p.x, p.z))
          }
          stats.ground = Math.min(stats.ground, low)
          if (low < 0.009) airborne = false
        } else {
          stats.stirrup = Math.max(stats.stirrup, v.distanceTo(P(instance('stirrup', side))))
        }
        last[name] = { v, k, plant }
      }
      if (g && airborne) stats.air++
      stats.count++
      if (i === a + 3 && j === 3) cases.push([i, id, parts])
    }
  }
}
let max = 0
for (const [i, id, ref] of cases.reverse()) {
  const test = pose(seekView(tape, i), id, 0.5)
  for (let side of [0, 1])
    for (let j = 0; j < 3; j++)
      max = Math.max(max, ...test[side][j].elements.map((x, k) => Math.abs(x - ref[side][j].elements[k])))
}
const pool = horsePool(new T.Scene(), source, ground),
  base = new T.Matrix4(),
  gaits = new Set()
let previous,
  phase = 0,
  peak = 0
for (let i = 0; i <= 1440; i++) {
  const speed = 6.6 * Math.sin((Math.PI * i) / 1440) ** 2
  const weights = gaitWeights(speed)
  phase +=
    speed /
    120 /
    Math.max(
      0.82,
      weights.reduce((s, [name, w]) => s + strides[name] * w, 0),
    )
  const actor = pool.pose({ id: 36, k: 3, team: 0 }, base, speed, 0, i / 120, 0, 1, true, phase)
  for (const [name, w] of weights) if (w > 0.999) gaits.add(name)
  const { drive, rise } = riderMotion(actor, speed, 0)
  const hip = P(actor.seat, 0.59 * drive - 0.018, 1.642 + rise, 0)
  if (previous) peak = Math.max(peak, hip.distanceTo(previous))
  previous = hip
}
const ramp = { gaits: [...gaits], peak }
console.log(report, 'replay', max, ramp)
fs.mkdirSync('.work/motion3', { recursive: true })
fs.writeFileSync('.work/motion3/metrics.json', JSON.stringify({ report, max, ramp }, null, 2))
assert(max < 1e-5)
assert.equal(gaits.size, 5)
assert(peak < 0.05)
assert.equal(report.walk.air, 0)
assert(report.run.air > 0)
for (const [name, s] of Object.entries(report)) {
  assert(s.maxScale < 1.001, name)
  if (s.plants) assert(s.slip < 0.001 && s.ground > -0.012, name)
  else assert(s.stirrup < 0.001, name)
}
