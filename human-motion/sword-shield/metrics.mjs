import { Vector3 as V, Quaternion as Q, Matrix4 } from 'three'
import { readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { rig } from './rig.mjs'
export async function open(dir) {
  const load = (f) => import(pathToFileURL(resolve(dir, f)))
  // Observe the active layer names. The lab's wrist override is limited
  // to mounted cuts. Sword infantry retain the stock mixer.
  await load('combat-lab/hook.mjs')
  return rig(load, (f) => new Uint8Array(readFileSync(join(dir, f))).buffer, dir === '.')
}
const D = 180 / Math.PI
const v = (a) => new V().fromArray(a)
const point = (m, ...a) => new V(...a).applyMatrix4(m)
const axis = (m, ...a) => new V(...a).transformDirection(m)
const rot = (m) => new Q().setFromRotationMatrix(m).normalize().toArray()
const turn = (a, b) => D * new Q().fromArray(a).angleTo(new Q().fromArray(b))
export function pose({ p, blade, unit }, t) {
  const base = p.root.matrixWorld,
    inv = base.clone().invert()
  const bone = (n) => new V().setFromMatrixPosition(p.root.getObjectByName(n).matrixWorld)
  const r = {
    t,
    clip: p.layers[0]?.name,
    root: point(base).toArray(),
    fore: axis(base, 1, 0, 0).toArray(),
    elbow: bone('ForearmR').toArray(),
    shoulder: bone('UpperR').toArray(),
    hand: bone('WeaponR').toArray(),
    left: bone('WeaponL').toArray(),
    elbowL: bone('ForearmL').toArray(),
    head: p.body.head.toArray(),
    wrist: rot(new Matrix4().makeRotationFromQuaternion(p.root.getObjectByName('HandR').quaternion)),
  }
  if (blade) {
    const h = point(blade),
      tip = point(blade, 0.152, 0.933, 0)
    const edge = axis(blade, 0.933, -0.152, 0)
    Object.assign(r, {
      tip: tip.toArray(),
      grip: h.toArray(),
      local: tip.clone().applyMatrix4(inv).toArray(),
      bevel: h.clone().lerp(tip, 0.5).addScaledVector(edge, 0.09453).toArray(),
      edge: edge.toArray(),
      normal: axis(blade, 0, 0, 1).toArray(),
      rot: rot(blade),
    })
  }
  if (p.shield) {
    const m = p.shield.mat
    r.disc = {
      face: point(m, 0.06).toArray(),
      up: axis(m, 0, 1, 0).toArray(),
      normal: axis(m, 1, 0, 0).toArray(),
      rot: rot(m),
      local: point(m, 0.06).applyMatrix4(inv).toArray(),
      n: axis(inv.clone().multiply(m), 1, 0, 0).toArray(),
    }
  }
  return r
}
export function annotate(rows) {
  const sample = (p, r = 0.7) => v(p.grip).lerp(v(p.tip), r)
  for (const [i, p] of rows.entries()) {
    const a = rows[i - 1],
      b = rows[i + 1]
    if (a) {
      p.turn = turn(a.rot, p.rot)
      p.roll = turn(a.wrist, p.wrist)
      p.step = v(p.tip).distanceTo(v(a.tip)) * 1000
      if (p.disc) p.swing = turn(a.disc.rot, p.disc.rot)
    }
    if (!a || !b) continue
    const vel = sample(b)
      .sub(sample(a))
      .multiplyScalar(20 / (b.t - a.t))
    const e = vel.dot(v(p.edge)),
      f = vel.dot(v(p.normal))
    p.speed = vel.length()
    p.across = Math.hypot(e, f)
    p.cos = e / (p.across || 1)
    p.twist = D * Math.atan2(f, e)
    p.thrust = vel.dot(v(p.tip).sub(v(p.grip)).normalize()) / (p.speed || 1)
  }
  return rows
}
export function sweep(session, from, to, rate = 16) {
  const rows = []
  for (let i = from * rate; i <= to * rate; i++) rows.push(pose(session.at(i / rate), i / rate))
  return annotate(rows)
}
