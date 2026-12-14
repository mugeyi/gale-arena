// Resolve visual overlaps against this frame's posed shields. Only local mesh
// transforms are modified. Shield transforms are immutable for the entire pass.
import * as T from 'three'
import { ease, sweepVariant } from './motion.js'
import { offhandSocket } from './contact-pose.js'
import { fitGrips } from './body-ik.js'
const V = T.Vector3,
  M = T.Matrix4
function rotation([angle, rx, ry]) {
  return new M().makeRotationFromEuler(new T.Euler(rx, ry, angle, 'YZX'))
}
export function shieldSurface({ acting, hands, fall, x, z, u }) {
  const { p, r } = acting.left
  const world = hands.clone().multiply(rotation(r).setPosition(...p))
  return { inverse: world.invert(), x, z, id: u.id, weight: 1 - ease(fall / 0.069) }
}
const xAxis = new V(1, 0, 0)
const yAxis = new V(0, 1, 0)
function applyRight(hand, inv, grip, frame) {
  const basis = inv.invert()
  hand.p = grip.applyMatrix4(basis).toArray()
  const e = new T.Euler().setFromRotationMatrix(frame.premultiply(basis), 'YZX')
  hand.r = [e.z, e.x, e.y]
}
function changeAxis(frame, old, next, weight) {
  next.lerp(old, 1 - weight).normalize()
  const q = new T.Quaternion().setFromUnitVectors(old, next)
  frame.premultiply(new M().makeRotationFromQuaternion(q))
}
function outside(acting, inv, weight, mounted, age) {
  const g = acting.right
  const grip = new V(...g.p).applyMatrix4(inv)
  const frame = inv.clone().multiply(rotation(g.r))
  const dir = yAxis.clone().transformDirection(frame)
  if (dir.x >= -0.1 || grip.x <= 0.12) return
  const t = (0.074 - grip.x) / dir.x
  const limit = mounted ? 2.811 : 2.361
  weight *= ease((limit + 0.74 - t) / 0.74) * ease((grip.x - 0.12) / 0.28) * ease((-dir.x - 0.1) / 0.39)
  if (weight <= 0) return
  const y = grip.y + dir.y * t,
    z = grip.z + dir.z * t
  const rimY = mounted ? 0.9 : 0.61,
    rimZ = -Math.sqrt(1 - rimY * rimY)
  // Relax away from the rim between gestures, instead of dragging along it.
  const accent = ease(1 + age / (mounted ? 3.45 : 4.65)) * (1 - ease(age / 3.6))
  const contour = (mounted ? 0.615 : 0.659) - (mounted ? 0.138 : 0.172) * accent * ease(acting.weight)
  const error = contour - (rimY * y + rimZ * z)
  if (error < 0) return
  // Slide over the contour by rotating about the socket, without changing length.
  weight *= ease((1.13 - Math.hypot(y, z)) / 0.63)
  if (weight <= 0) return
  const shift = Math.min(0.459, error / Math.max(0.28, t))
  const next = new V(dir.x, dir.y + shift * rimY, dir.z + shift * rimZ).normalize()
  changeAxis(frame, dir, next, weight)
  applyRight(g, inv, grip, frame)
  if (acting.linked) {
    acting.left.r = g.r.slice()
    acting.left.p = pointOnRig(g)
  }
  fitGrips(acting)
}
function shell(y, z) {
  const r = Math.hypot(y, z)
  return 0.127 + 0.086 * (1 - ease((r - 0.046) / 0.14)) - 0.99 * Math.max(0, r - 0.453)
}
const points = [
  [0.1, 0],
  [0.18, 0.01],
  [0.28, 0.02],
  [0.4, 0.032],
  [0.56, 0.052],
  [0.73, 0.068],
  [0.84, 0.11],
  [0.93, 0.15],
]
function front(acting, inv, weight) {
  const g = acting.right
  const grip = new V(...g.p).applyMatrix4(inv)
  const frame = inv.clone().multiply(rotation(g.r))
  const dir = yAxis.clone().transformDirection(frame)
  const dx = xAxis.clone().transformDirection(frame)
  const push = Math.min(0.254, Math.max(0, shell(grip.y, grip.z) + 0.078 - grip.x))
  grip.x += push * weight
  let add = 0
  for (const [a, b] of points) {
    const x = grip.x + dir.x * a + dx.x * b
    const min = shell(grip.y + dir.y * a + dx.y * b, grip.z + dir.z * a + dx.z * b)
    add = Math.max(add, (min - x) / a)
  }
  if (add <= 0 && !push) return
  if (add > 0) {
    // Use a bounded change of the normal component to avoid a direction
    // singularity when the uncorrected axis is almost normal to the disk.
    const side = Math.hypot(dir.y, dir.z)
    const amount = Math.min(0.42, add, Math.max(0, 0.47 - dir.x))
    const x = dir.x + amount
    const scale = Math.sqrt(1 - x * x) / Math.max(0.18, side)
    const next = new V(x, dir.y * scale, dir.z * scale).normalize()
    changeAxis(frame, dir, next, weight * ease((side - 0.1) / 0.51))
  }
  applyRight(g, inv, grip, frame)
  fitGrips(acting)
}
// Blend the unblocked clip toward the visible outline of its scene partner.
// Targeting, hit timing and damage have already been resolved by the simulator.
// Never change the actor position, the prop scale or the bind sockets.
function alignSilhouette(s, other, t) {
  const { acting, u, hands, pole, m, endTick, pre } = s
  const age = t - endTick
  if (!other || age < -pre || age > 4.5) return
  // Do not release the pose one fixed step early when a partner falls.
  const follow = other.u.dead ? 1 - ease((t - other.u.dead) / 4) : 1
  if (!follow) return
  const { right } = acting
  const rel = hands.clone().invert().multiply(other.root)
  const body = new V(0, other.m && !m ? -0.14 : 0.38, 0).applyMatrix4(rel)
  const facing = ease((body.x - 0.12) / 0.68)
  const shield = other.k === 0 ? ease((-rel.elements[0] - 0.05) / 0.6) : 0
  const moving = ease(1 + age / (pre * 0.82)) * (1 - ease(age / 4.5))
  const factor = facing * (1 - shield) * moving * ease(acting.weight) * follow
  if (factor < 0.001) return
  const frame = rotation(right.r),
    grip = new V(...right.p)
  const limit = pole ? (m ? 2.811 : 2.361) : 0.946
  const reach = body.distanceTo(grip)
  const excess = ease((limit - reach + 0.12) / 0.62)
  body.z += 0.115 + excess * 0.13
  if (pole && m && !other.m) body.y += 0.115
  if (!pole) body.y += sweepHeight(u.id, endTick)
  const to = body.sub(grip)
  const along = (pole ? yAxis.clone() : new V(0.152, 0.933, 0)).transformDirection(frame)
  const dir = to.normalize()
  const separation = along.angleTo(dir)
  if (!(separation > 0)) return
  const limitAngle = pole ? 0.41 : 0.99
  const w = factor * Math.min(1, limitAngle / separation)
  changeAxis(frame, along, dir, w)
  const e = new T.Euler().setFromRotationMatrix(frame, 'YZX')
  right.r = [e.z, e.x, e.y]
  if (acting.linked) {
    acting.left.r = right.r.slice()
    acting.left.p = pointOnRig(right)
    fitGrips(acting)
  }
}
function sweepHeight(id, tick) {
  return [0.122, 0.014, -0.055][sweepVariant(id, tick)]
}
function pointOnRig(g) {
  return new V(0, offhandSocket, 0)
    .applyMatrix4(rotation(g.r))
    .add(new V(...g.p))
    .toArray()
}
export function resolveOverlaps(s, shields, other, t) {
  alignSilhouette(s, other, t)
  const { acting, u, pole, m, hands, x, z, fall } = s
  if (!shields.length) return
  const range = pole ? (m ? 4.4 : 4) : 2.45
  const right = acting.right
  const hold = new V(...right.p).applyMatrix4(hands)

  const candidates = []
  let weightSum = 0
  for (const face of shields) {
    const dx = face.x - x,
      dz = face.z - z,
      d2 = dx * dx + dz * dz
    if (d2 > range * range) continue
    const fwd = dx * hands.elements[0] + dz * hands.elements[2]
    if (fwd < 0.03) continue
    const local = hold.clone().applyMatrix4(face.inverse)
    if (local.x <= -0.14) continue
    const inv = face.inverse.clone().multiply(hands)
    const distance = Math.sqrt(d2)
    const w =
      face.weight *
      (1 - ease(fall / 0.54)) *
      ease((range - distance) / 0.7) *
      ease((fwd - 0.03) / 0.62) *
      ease((local.x + 0.14) / 0.48) *
      ease((1.21 - Math.abs(local.z)) / 0.69) *
      ease((-inv.elements[0] - 0.16) / 0.58)
    if (!w) continue
    const priority = 1 / (0.17 + d2 + 0.7 * local.z * local.z)
    weightSum += w * priority
    candidates.push({ inv, w, priority })
  }
  if (!candidates.length) return
  // No discrete nearest-shield switch. A gradual blend gives the closer
  // surface more influence and total correction never exceeds one.
  for (const c of candidates) {
    const weight = (c.w * c.priority) / Math.max(c.priority, weightSum)
    if (pole) outside(acting, c.inv, weight, m, t - s.endTick)
    else front(acting, c.inv, weight)
  }
}
