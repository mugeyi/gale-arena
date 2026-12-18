import * as T from 'three'
import { init, ground } from '../../sim.js'
import { soldiers } from '../../art.js'
import { prepareCompany, plan } from '../../company.js'
import { prepareHorses } from '../../horse-runtime.js'
import { stepView, motionSample } from '../../view-motion.js'
import { impacts } from '../../motion.js'
import { exchanges } from './exchanges.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const read = (p) => new Uint8Array(fs.readFileSync(p + '.glb')).buffer
const source = await prepareCompany(read('human-motion/v4/company'))
const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(40, 1.5, 0.01, 300)
const draw = soldiers(
  scene,
  await prepareHorses(read('horse-motion/horse'), read('horse-motion/field')),
  source,
)
const report = {},
  b = init(17),
  V = T.Vector3
for (let i = 1; i <= 700; i++) {
  stepView(b)
  for (const [name, id, start, az, count] of exchanges) {
    if (i <= start || i > start + count / 4) continue
    const u = b.units[id]
    const stats = (report[name] ??= { id, samples: 0, maxStep: 0, maxGap: 0 })
    for (let j = 1; j <= 6; j++) {
      const t = i - 1 + j / 6
      const v = motionSample(b, u, j / 6)
      const units = b.units.map((o) =>
        o === u || (name === 'charge' && o.id === 94) ? o : { ...o, dead: -200 },
      )
      cam.position.set(u.x, ground(u.x, u.z) + 1, u.z + 4)
      cam.lookAt(u.x, ground(u.x, u.z) + 1, u.z)
      draw(
        {
          ...b,
          units,
          mounts: b.mounts.map((h) =>
            h.owner === id || (name === 'charge' && h.owner === 94) ? h : null,
          ),
        },
        t,
        0,
        cam,
        true,
      )
      const model = scene.getObjectByName('Soldier-' + id)
      assert(model.visible)
      const point = (n) => new V().setFromMatrixPosition(model.getObjectByName(n).matrixWorld)
      const right = point('HandR'),
        left = point('HandL')
      if (stats.prev) stats.maxStep = Math.max(stats.maxStep, stats.prev.distanceTo(right))
      stats.prev = right
      stats.samples++
      const guard = impacts(b, t).get(id)
      const p = plan(
        {
          u,
          k: u.k,
          m: u.mounted,
          bow: [2, 4].includes(u.k),
          acting: { swordPose: u.kit, aligned: u.level / 11 },
          phase: 0,
          velocity: v.velocity,
          pre: u.pre,
          endTick: u.animEnd,
          guardTick: guard?.guardTick,
        },
        t,
      )
      if (name.startsWith('guard')) {
        if (guard?.guard > 0.95 && !stats.action) {
          stats.action = p.block
          stats.tick = guard.guardTick
        }
      } else if (t === u.animEnd) {
        stats.action = p.action
        stats.tick = t
        stats.event = b.events.find((e) => e[0] === t && e[2] === u.id)?.[1]
      }
      const gear =
        u.k === 1 ? 'gear11' : u.k === 3 && !u.kit ? 'gear31' : u.k === 2 && u.kit ? 'greatfine' : null
      if (gear) {
        const inst = scene.getObjectByName(gear)
        if (!inst?.count) continue
        const mat = new T.Matrix4()
        inst.getMatrixAt(0, mat)
        const handle = new V().setFromMatrixPosition(mat)
        stats.maxGap = Math.max(stats.maxGap, right.distanceTo(handle))
        if (u.k === 1 || u.k === 2)
          stats.maxGap = Math.max(
            stats.maxGap,
            left.distanceTo(new V(0, u.k === 1 ? 0.424 : -0.166, 0).applyMatrix4(mat)),
          )
        if (name === 'charge' || name === 'point') {
          const axis = new V(0, 1, 0).transformDirection(mat)
          const angle = (Math.asin(axis.y) * 180) / Math.PI
          const skin = scene.getObjectByName('Mount-' + id).getObjectByName('Coat').skeleton
          const joint = skin.bones.findIndex((o) => o.name === 'Saddle')
          const seat = skin.bones[joint].matrixWorld.clone().multiply(skin.boneInverses[joint])
          const local = right.clone().applyMatrix4(seat.invert())
          if ((name === 'charge' && t >= 256 && t <= 271) || (name === 'point' && t >= 280 && t <= 287)) {
            stats.minPitch = Math.min(stats.minPitch ?? 90, angle)
            stats.maxPitch = Math.max(stats.maxPitch ?? -90, angle)
            stats.minX = Math.min(stats.minX ?? 10, local.x)
            stats.maxX = Math.max(stats.maxX ?? -10, local.x)
          }
          if (name === 'charge' && Number.isInteger(t))
            (stats.line ??= []).push([t, +angle.toFixed(2), +local.x.toFixed(4)])
          if (name === 'charge' && t === 271) {
            const tip = handle.clone().addScaledVector(axis, 2.811)
            const target = b.units[94]
            stats.tipHorizontal = Math.hypot(target.x - tip.x, target.z - tip.z)
          }
        }
      }
    }
  }
}
for (const row of Object.values(report)) delete row.prev
console.table(report)
fs.writeFileSync('human-motion/v4/combat.json', JSON.stringify(report, null, 2) + '\n')
for (const key of ['cut', 'guard', 'great', 'pike', 'mounted', 'arch']) {
  const variants = ['A', 'B', 'C'].map((letter) => report[key + letter].action)
  assert(variants.every(Boolean) && new Set(variants).size === 3, key)
}
assert.equal(report.charge.action, 'RideBrace')
assert.equal(report.point.action, 'RideLance')
assert(report.charge.maxPitch < 0 && report.charge.minPitch > -10)
assert(report.charge.maxX - report.charge.minX < 0.01)
for (const row of Object.values(report)) assert(row.maxGap < 0.001)
assert(report.point.maxX - report.point.minX > 0.25)
