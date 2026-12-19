import * as T from 'three'
import { init, ground } from '../../sim.js'
import { soldiers } from '../../art.js'
import { prepareCompany } from '../../company.js'
import { prepareHorses } from '../../horse-runtime.js'
import { stepView, seekView, motionSample } from '../../view-motion.js'
import { marchAt } from '../../locomotion.js'
import { recording } from '../../replay.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const read = (p) => new Uint8Array(fs.readFileSync(p + '.glb')).buffer
const mix = process.argv.includes('--mixamo')
const source = await prepareCompany(read('human-motion/v4/company'), mix ? read('human-motion/mixamo/company') : undefined)
const horse = await prepareHorses(read('horse-motion/horse'), read('horse-motion/field'))
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(40, 1.5, 0.01, 300)
const draw = soldiers(scene, horse, source),
  b = init(17),
  tape = recording(b)
const report = { node: process.version, files: {}, cases: {}, weights: 0, events: [], replay: 0 }
for (const file of [
  'sim.js',
  'art.js',
  'company.js',
  'human-motion/v4/company.glb',
  'human-motion/v4/company.blend',
  ...(mix ? ['human-motion/mixamo/company.glb', 'motion.js', 'view-motion.js'] : []),
])
  report.files[file] = createHash('sha256').update(fs.readFileSync(file)).digest('hex')
for (const n of source.meshes) {
  const m = source.root.getObjectByName(n),
    w = m.geometry.attributes.skinWeight
  for (let i = 0; i < w.count; i++) {
    const sum = w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)
    assert(Math.abs(sum - 1) < 0.0001)
    report.weights++
  }
}
const p = (m) => new T.Vector3().setFromMatrixPosition(m)
const test = [
  ['walk', 5, 289],
  ['run', 18, 326],
  ['cut', 0, 226],
  ['pike', 14, 226],
  ['shoot', 26, 205],
  ['lance', 39, 259],
  ['sabre', 39, 309],
  ['horsebow', 43, 192],
  ['ride', 36, 49],
  ['guard', 0, 213],
  ['captain', 49, 70],
  ['fall', 4, 419],
]
function render(b, id, f) {
  const u = b.units[id]
  motionSample(b, u, f)
  camera.position.set(u.x, ground(u.x, u.z) + 1, u.z + 4)
  camera.lookAt(u.x, ground(u.x, u.z) + 1, u.z)
  const units = b.units.map((o) => (o === u ? u : { ...o, dead: -200 }))
  draw({ ...b, units }, b.tick - 1 + f, 0, camera, true)
  const model = scene.getObjectByName('Soldier-' + id)
  assert(model?.visible)
  return model.getObjectByName('Uniform').skeleton.bones
}
const last = {},
  checks = []
for (let i = 1; i <= 444; i++) {
  stepView(b)
  tape.save(b)
  for (const [name, id, start] of test) {
    if (i <= start || i > start + 25) continue
    const stats = (report.cases[name] ??= {
      count: 0,
      flatSamples: 0,
      flatDrift: 0,
      maxGrip: 0,
      maxHandStep: 0,
      low: 1,
      maxLegError: 0,
      minTail: 99,
    })
    for (let j = 1; j <= 6; j++) {
      const bones = render(b, id, j / 6)
      const points = Object.fromEntries(bones.map((o) => [o.name, p(o.matrixWorld)]))
      stats.count++
      const u = b.units[id]
      for (const [side, key] of [
        ['L', 'left'],
        ['R', 'right'],
      ]) {
        const a = points['Thigh' + side],
          k = points['Calf' + side],
          f = points['Foot' + side]
        stats.maxLegError = Math.max(
          stats.maxLegError,
          Math.abs(a.distanceTo(k) - 0.438),
          Math.abs(k.distanceTo(f) - 0.389),
        )
        const h = points['Hand' + side]
        if (last[name + key]) {
          const delta = h.distanceTo(last[name + key])
          if (delta > stats.maxHandStep) {
            stats.maxHandStep = delta
            stats.at = [i, j, side]
          }
        }
        last[name + key] = h
        if (!u.mounted) {
          const foot = bones.find((o) => o.name === 'Foot' + side)
          const skin = scene.getObjectByName('Soldier-' + id).getObjectByName('Uniform').skeleton
          const mat = foot.matrixWorld
            .clone()
            .multiply(skin.boneInverses[bones.indexOf(foot)])
            .setPosition(f)
          const g = marchAt(u, i, j / 6)
          if (name === 'walk' || name === 'run') {
            const anchor = g.feet[side === 'L' ? 0 : 1]
            const flat = anchor.lift < 0.00001 && Math.abs(anchor.roll) < 0.001
            const tag = name + side + 'Flat'
            if (flat && last[tag]) {
              stats.flatSamples++
              stats.flatDrift = Math.max(stats.flatDrift, f.distanceTo(last[tag]))
            }
            last[tag] = flat ? f : null
          }
          for (const x of [-0.074, 0.174]) {
            const v = new T.Vector3(x, -0.082, 0).applyMatrix4(mat)
            stats.low = Math.min(stats.low, v.y - ground(v.x, v.z))
          }
        }
      }
      if (u.k === 1) {
        const gear = scene.getObjectByName('gear11'),
          m = new T.Matrix4()
        gear.getMatrixAt(0, m)
        const tip = new T.Vector3(0, 0.424, 0).applyMatrix4(m)
        stats.maxGrip = Math.max(
          stats.maxGrip,
          tip.distanceTo(points.HandL),
          p(m).distanceTo(points.HandR),
        )
        const tail = new T.Vector3(0, -1.035, 0).applyMatrix4(m)
        stats.minTail = Math.min(stats.minTail, tail.y - ground(tail.x, tail.z))
      }
      if (i === start + 12 && j === 3) checks.push([id, i, bones.flatMap((o) => o.matrixWorld.toArray())])
    }
  }
}
for (const [id, i, mat] of checks.reverse()) {
  const now = render(seekView(tape, i), id, 0.5).flatMap((o) => o.matrixWorld.toArray())
  console.log(id, i, Math.max(...now.map((v, j) => Math.abs(v - mat[j]))))
  report.replay = Math.max(report.replay, ...now.map((v, j) => Math.abs(v - mat[j])))
}
report.events = b.events
  .filter(([tick, kind, id]) =>
    test.some(([name, k, start]) => id === k && tick >= start && tick <= start + 25),
  )
  .map((e) => e.slice(0, 4))
draw(b, b.tick, 0, camera, true)
const visible = scene.children.filter((o) => o.visible && o.name.startsWith('Soldier-'))
report.visible = visible.length
assert(new Set(visible.map((o) => o.getObjectByName('Uniform').skeleton)).size === visible.length)
console.table(report.cases)
console.log(report.replay, report.visible, report.events)
if (mix) fs.mkdirSync('.work/mix/live', { recursive: true })
fs.writeFileSync(mix ? '.work/mix/live/audit.json' : 'human-motion/v4/audit.json', JSON.stringify(report, null, 2) + '\n')
assert(report.replay < 0.00001)
for (const v of Object.values(report.cases)) {
  assert(v.maxLegError < 0.0001)
  assert(v.maxGrip < 0.001)
  assert(v.minTail > 0)
  assert(v.maxHandStep < 0.25)
}
