// Freeze the V1 second exchange at 120 Hz. Keep both opponents for shield correction.
import * as T from 'three'
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { duel, clips, advance } from '../pose-scenes.js'
import { soldiers } from '../art.js'
import { ground } from '../sim.js'
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(40, 1.5, 0.01, 50),
  draw = soldiers(scene)
const clip = clips.find((c) => c.name === 'second'),
  b = duel(clip)
const out = { frames: [], gear: {}, hashes: {}, node: process.version }
for (const name of [
  'soldier.blend',
  'soldier-data.js',
  'sim.js',
  'motion-data.js',
  'art.js',
  'rig.js',
  'contact-pose.js',
  'motion.js',
])
  out.hashes[name] = createHash('sha256').update(readFileSync(name)).digest('hex')
for (let i = 0; i <= 144; i++) {
  const t = clip.tick + (i - 54) / 6
  advance(b, t)
  const u = b.units[0],
    h = ground(u.x, u.z)
  const origin = new T.Matrix4().makeTranslation(-u.x, -h, -u.z)
  camera.position.set(u.x, h + 1, u.z + 4)
  camera.lookAt(u.x, h + 1, u.z)
  camera.updateMatrixWorld()
  draw(b, t, 0, camera, true)
  scene.updateMatrixWorld()
  const actor = scene.children.find((m) => m.isSkinnedMesh && m.visible)
  const frame = {
    body: actor.skeleton.bones.map(
      (bone, j) =>
        origin.clone().multiply(bone.matrixWorld).multiply(actor.skeleton.boneInverses[j]).elements,
    ),
  }
  for (const name of [
    'leg',
    'boot',
    'shoe',
    'arm0',
    'arm1',
    'fingers1',
    'fingers-1',
    'gear01',
    'gear0-1fine',
  ]) {
    const m = scene.getObjectByName(name)
    frame[name] = Array.from(
      { length: name.startsWith('gear') || name.startsWith('fingers') ? 1 : 2 },
      (_, j) => {
        const mat = new T.Matrix4()
        m.getMatrixAt(j, mat)
        return mat.premultiply(origin).elements
      },
    )
    if (i === 0 && name.startsWith('gear')) {
      const g = m.geometry
      out.gear[name] = {
        p: Array.from(g.attributes.position.array),
        c: Array.from(g.attributes.color.array),
        i: Array.from(g.index.array),
      }
    }
  }
  out.frames.push(frame)
}
out.events = b.events.filter((e) => e[0] === 75)
mkdirSync('.work/human-r1', { recursive: true })
writeFileSync('.work/human-r1/input.json', JSON.stringify(out))
console.log(out.events)
for (const i of [0, 33, 54, 80, 144]) {
  const f = out.frames[i]
  console.log(
    i,
    ...['body', 'arm0', 'arm1', 'fingers1', 'fingers-1', 'shoe'].map(
      (k) => k + ':' + f[k].map((a) => [a[12], -a[14], a[13]].map((v) => v.toFixed(2)).join()).join('|'),
    ),
  )
}
