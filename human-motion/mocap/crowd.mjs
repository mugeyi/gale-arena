import * as T from 'three'
import { init } from '../../sim.js'
import { soldiers } from '../../art.js'
import { prepareCompany } from '../../company.js'
import { prepareHorses } from '../../horse-runtime.js'
import { stepView, seekView } from '../../view-motion.js'
import { recording } from '../../replay.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const read = (file) => new Uint8Array(fs.readFileSync(file + '.glb')).buffer
const scene = new T.Scene()
const draw = soldiers(
  scene,
  await prepareHorses(read('horse-motion/horse'), read('horse-motion/field')),
  await prepareCompany(read('human-motion/v4/company'), read('human-motion/mocap/sword')),
)
const cam = new T.PerspectiveCamera(45, 1.5, 0.01, 300)
const b = init(17),
  tape = recording(b)
function snapshot(b) {
  const u = b.units[0]
  cam.position.set(u.x, 3, u.z + 6)
  cam.lookAt(u.x, 1, u.z)
  const old = JSON.stringify(b)
  draw(b, b.tick - 0.31, 0, cam, true)
  assert.equal(old, JSON.stringify(b), 'view mutated the battle')
  const actors = scene.children
    .filter((o) => o.visible && o.name.startsWith('Soldier-'))
    .sort((a, b) => a.name.localeCompare(b.name))
  const bodies = actors.map((o) => o.getObjectByName('Uniform'))
  assert.equal(new Set(bodies.map((o) => o.skeleton)).size, actors.length)
  assert(new Set(bodies.map((o) => o.geometry)).size <= 2)
  const arr = Float64Array.from(
    bodies.flatMap((o) => o.skeleton.bones.flatMap((b) => b.matrixWorld.elements)),
  )
  assert(arr.every(Number.isFinite))
  return arr
}
function difference(a, b) {
  assert.equal(a.length, b.length)
  return a.reduce((d, v, i) => Math.max(d, Math.abs(v - b[i])), 0)
}
const ref = new Map(),
  result = []
for (const tick of [80, 210, 235, 271, 320, 399, 454, 580]) {
  while (b.tick < tick) {
    stepView(b)
    tape.save(b)
  }
  const m = snapshot(b)
  ref.set(tick, m)
  result.push({ tick, actors: m.length / 16 / 71, pause: difference(m, snapshot(b)) })
}
for (const row of result.slice().reverse())
  row.seek = difference(ref.get(row.tick), snapshot(seekView(tape, row.tick)))
console.table(result)
fs.writeFileSync('human-motion/mocap/crowd.json', JSON.stringify(result, null, 2) + '\n')
for (const row of result) assert(row.pause < 1e-5 && row.seek < 1e-5)
