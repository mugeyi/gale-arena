// Reproduce the live rig on a flat track without the actor's world translation.
import { Sculpt } from '../art.js'
import { horse } from '../warhorse.js'
import * as T from 'three'
import { rigPool } from '../rig.js'
import { mountedPhase, hoofPath, solveLeg } from '../stride.js'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const speed = 6.35,
  fps = 120,
  frames = [],
  hashes = {}
for (const path of [
  'warhorse.blend',
  'warhorse.glb',
  'warhorse-data.js',
  'sim.js',
  'stride.js',
  'rig.js',
  'art.js',
]) {
  hashes[path] = createHash('sha256').update(readFileSync(path)).digest('hex')
}
const scene = new T.Scene(),
  pool = rigPool(scene, new T.MeshStandardMaterial())
const u = { k: 3, id: 0, team: 0, a: 0, pa: 0 }
for (let i = 0; i <= 144; i++) {
  const t = i / fps,
    phase = mountedPhase(speed * t, t)
  const y = 0.034 * (0.64 * Math.sin(2 * phase - 0.32) + 0.36 * Math.sin(phase))
  pool.begin()
  const actor = pool.pose(
    u,
    true,
    () => {
      const m = new Sculpt(true)
      horse(m, 3, true)
      return m.build()
    },
    new T.Color(),
    new T.Matrix4().makeTranslation(0, y, 0),
    t * 20,
    phase,
    1,
    0,
    0,
  )
  scene.updateMatrixWorld()
  const body = actor.mesh.skeleton.bones.map(
    (b, k) => b.matrixWorld.clone().multiply(actor.mesh.skeleton.boneInverses[k]).elements,
  )
  const legs = {}
  for (const side of [-1, 1])
    for (const end of [-1, 1]) {
      const path = hoofPath(phase, side, end, 1, 1, 0, speed)
      const angles = solveLeg(path.x, 1.31 + y - 0.135 - path.lift, end)
      legs[(end > 0 ? 'F' : 'H') + (side === 1 ? 'R' : 'L')] = { ...path, ...angles }
    }
  frames.push({ body, legs, y })
}
mkdirSync('.work/horse-r2', { recursive: true })
writeFileSync(
  '.work/horse-r2/input.json',
  JSON.stringify({ speed, fps, frames, hashes, node: process.version }),
)
console.log(frames.length, frames[0].legs.FR)
