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
// Raise a shield towards visible, committed movement. Do not read any
// future hit result. Several simultaneous motions share one shield pose.
export function bowGuards(poses, t) {
  let incoming
  for (const a of poses) {
    if (!a?.acting?.archery || !a.u.kit || a.acting.passing || a.endTick <= a.u.change?.end) continue
    const age = a.acting.age
    if (age < -a.pre || age > 6) continue
    const d = poses[a.u.aim]
    if (!d || (d.k !== 0 && !d.u.buckler) || d.fall > 0.15) continue
    const x = a.x - d.x,
      z = a.z - d.z
    const c = d.u.sign * Math.cos(d.u.a),
      s = d.u.sign * Math.sin(d.u.a)
    const r = Math.max(0.1, Math.hypot(x, z)),
      front = (x * c + z * s) / r
    const side = (z * c - x * s) / r
    const w =
      a.acting.release *
      ease((front - (d.m ? 0.58 : 0.18)) / 0.18) *
      ease((2.4 - r) / 0.54) *
      ease(1 + age / (a.pre * 0.85)) *
      (1 - ease((age - 0.42) / 5.5)) *
      (1 - ease((a.fall + d.fall) / 0.15))
    if (w <= 0) continue
    incoming ??= new Map()
    const q = incoming.get(d) ?? { x: 0, z: 0, total: 0, foot: 0 }
    q.x += w * front
    q.z += w * side
    q.total += w
    if (!a.m) q.foot += w
    incoming.set(d, q)
  }
  if (!incoming) return
  for (const [d, q] of incoming) {
    const { acting, m } = d
    const { p, r } = acting.left
    const a = Math.atan2(q.z, q.x)
    const foot = q.foot / q.total
    const w = Math.min(1, q.total) * Math.max(m ? 1 : 0, ease(Math.abs(a) / 0.5))
    if (!w) continue
    const c = Math.cos(a),
      s = Math.sin(a)
    const out = m ? 0.411 : 0.28
    const across = m ? 0.394 : 0.195
    const x = c * out + s * across
    const z = s * out - c * across
    p[0] += (x - p[0]) * w
    p[2] += (z - p[2]) * w
    if (m) p[1] += (0.204 - 0.08 * foot - p[1]) * w
    r[2] += ((m ? 0.29 : 0.13) - a - r[2]) * w
    fitGrips(acting)
  }
}
export function shieldSurface({ acting, hands, fall, x, z, u }) {
  const { p, r } = acting.left
  const world = hands.clone().multiply(rotation(r).setPosition(...p))
  return {
    inverse: world.invert(),
    x,
    z,
    id: u.id,
    size: u.buckler ? 0.66 : 1,
    weight: 1 - ease(fall / 0.069),
  }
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
function outside(acting, inv, weight, mounted, age, size) {
  const g = acting.right
  const grip = new V(...g.p).applyMatrix4(inv)
  const frame = inv.clone().multiply(rotation(g.r))
  const dir = yAxis.clone().transformDirection(frame)
  if (dir.x >= -0.1 || grip.x <= 0.12) return
  const t = (0.074 * size - grip.x) / dir.x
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
  const error = contour * size - (rimY * y + rimZ * z)
  if (error < 0) return
  // Slide over the contour by rotating about the socket, without changing length.
  weight *= ease((1.13 - Math.hypot(y, z) / size) / 0.63)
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
const bladePoints = [0.1, 0.2, 0.3, 0.44, 0.56, 0.63, 0.72, 0.78, 0.826].map((d) => [d, 0])
function traceRim(frame, grip, size, weight) {
  const along = yAxis.clone().transformDirection(frame)
  if (along.x >= -0.08) return
  const across = Math.hypot(along.y, along.z)
  if (across < 0.06) return
  const y = along.y / across,
    z = along.z / across,
    offset = grip.y * z - grip.z * y
  const radius = 0.449 * size
  const room = radius * radius - offset * offset
  if (room <= 0) return
  // Project onto the tangent to the round rim in the plane of the swing.
  // The length and the two handle sockets are invariant under this rotation.
  const span = Math.sqrt(room) - grip.y * y - grip.z * z
  const depth = grip.x - 0.086 * size
  if (span <= 0 || depth < 0.06) return
  const slope = depth / Math.hypot(span, depth)
  if (along.x >= -slope) return
  const easeIn = ease((1.19 - depth / -along.x) / 0.15) * ease(room / 0.037)
  const side = Math.sqrt(1 - slope * slope)
  changeAxis(frame, along, new V(-slope, y * side, z * side), weight * easeIn)
}
function restoreHands(acting) {
  if (acting.linked) {
    acting.left.r = acting.right.r.slice()
    acting.left.p = pointOnRig(acting.right, acting.gripOffset)
  }
  fitGrips(acting)
}
// Two-handed follow-through stops at the visible rim. A mounted short
// blade instead checks its tip against the lower face. Approach before
// impact and recover on the same arc to avoid a one-frame normal flip.
function bowContact(acting, inv, weight, size, age) {
  const foot = acting.linked
  const influence = ease(weight / 0.76)
  const blend =
    acting.release *
    influence *
    ease((age + (foot ? 5.7 : 2.25)) / (foot ? 3.75 : 2.07)) *
    (1 - ease((age - 0.28) / (foot ? 6.2 : 1.64)))
  if (!foot && (age < -4 || age > 4)) return
  const g = acting.right
  const grip = new V(...g.p).applyMatrix4(inv)
  const frame = inv.clone().multiply(rotation(g.r))
  const along = yAxis.clone().transformDirection(frame)
  const apart = 1 - ease(1 - Math.abs(age) / (foot ? 3.6 : 2.12))
  if (foot) {
    const wide = acting.diagonal
    const scale = size * (0.45 + 0.19 * apart)
    const aim = new V(
      0.073 * size + 0.11 * apart,
      scale * (wide ? 0.526 : 0.887),
      -scale * (wide ? 0.851 : 0.462),
    )
    const press = Math.max(0, 0.42 * size - grip.x)
    grip.x += (press + 0.038) * blend
    const ray = aim.sub(grip).normalize()
    changeAxis(frame, along, ray, blend)
    traceRim(frame, grip, size, influence)
  } else {
    const aim = new V(
      0.091 * size + 0.048 * (1 - size) + 0.15 * apart,
      (-0.125 + 0.264 * apart) * size,
      -0.178 * size,
    )
    const ray = aim.clone().sub(grip)
    const adj = Math.max(-0.124, Math.min(0.126 + 0.17 * (1 - size), ray.length() - acting.bladeLength))
    ray.normalize()
    grip.addScaledVector(ray, adj * blend)
    changeAxis(frame, along, ray, blend)
    const tip = yAxis.clone().transformDirection(frame).multiplyScalar(acting.bladeLength).add(grip)
    const radius = Math.hypot(tip.y, tip.z)
    const pad = 0.094 * size + 0.109 * size * (1 - ease((radius / size - 0.044) / 0.139))
    const error = pad - tip.x
    const margin = (error + Math.sqrt(error * error + 0.000225)) * 0.5
    const incoming =
      0.137 * ease((age + 3.92) / 1.91) * (1 - ease((age + 1.47) / 1.42)) * ease((1.32 - grip.x) / 0.39)
    grip.x +=
      influence *
      Math.max(incoming, ease((0.559 * size - radius) / (0.12 * size)) * Math.min(0.155, margin))
  }
  applyRight(g, inv, grip, frame)
  restoreHands(acting)
}
function front(acting, inv, weight, size, age) {
  const edge = bladePoints
  const g = acting.right
  const grip = new V(...g.p).applyMatrix4(inv)
  const frame = inv.clone().multiply(rotation(g.r))
  const dir = yAxis.clone().transformDirection(frame)
  const dx = xAxis.clone().transformDirection(frame)
  // The shorter mounted clip can cross the shield normal. Solve small
  // residuals in arm space before applying the bounded angular correction,
  // including at the point where a rotation would have no stable axis.
  if (acting.swordPose) {
    let overlap = -Infinity
    for (const [a] of edge) {
      const height = (grip.y + dir.y * a) / size,
        lateral = (grip.z + dir.z * a) / size
      const d = Math.hypot(height, lateral)
      const target =
        (0.116 + 0.075 * (1 - ease((d - 0.075) / 0.115)) - Math.max(0, d - 0.42) * 0.91) * size
      overlap = Math.max(overlap, target - grip.x - dir.x * a)
    }
    const contact = ease((age + 2.4) / 2.4) * (1 - ease(age / 2.2)) * ease(acting.weight)
    // Ease into the stop as the wrist enters an expanded shield volume.
    // The swept tip crosses the rim much faster than the hand. Solving from
    // tip penetration alone can translate the whole arm in one subframe.
    const anticipate =
      ease((1.14 - grip.x) / 0.42) *
      ease((1.05 - Math.hypot(grip.y, grip.z) / size) / 0.63) *
      ease((0.06 - dir.x) / 0.73) *
      ease(acting.weight)
    const correction = overlap > 0 ? Math.min(0.17, overlap) : Math.max(-0.095, overlap) * contact
    const adjust = weight * Math.max(correction, 0.17 * anticipate - 0.095 * (1 - anticipate))
    grip.x += adjust
    if (overlap <= 0.17) {
      if (Math.abs(adjust) > 1e-6) {
        applyRight(g, inv, grip, frame)
        restoreHands(acting)
      }
      return
    }
    weight *= ease((overlap - 0.17) / 0.11)
  }
  const push = Math.min(0.254, Math.max(0, shell(grip.y / size, grip.z / size) * size + 0.078 - grip.x))
  grip.x += push * weight
  let add = 0
  for (const [a, b] of acting.swordPose ? edge : points) {
    const x = grip.x + dir.x * a + dx.x * b
    const min =
      shell((grip.y + dir.y * a + dx.y * b) / size, (grip.z + dir.z * a + dx.z * b) / size) * size
    add = Math.max(add, (min - x) / a)
  }
  if (add <= 0 && !push && !acting.swordPose) return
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
  restoreHands(acting)
}
// Blend the unblocked clip toward the visible outline of its scene partner.
// Targeting, hit timing and damage have already been resolved by the simulator.
// Never change the actor position, the prop scale or the bind sockets.
function alignSilhouette(s, other, t) {
  const { acting, u, hands, pole, m, endTick, pre } = s
  const age = t - endTick
  if (!other || acting.passing || age < -pre || age > 4.5) return
  // Do not release the pose one fixed step early when a partner falls.
  const follow = other.u.dead ? 1 - ease((t - other.u.dead) / 4) : 1
  if (!follow) return
  const { right } = acting
  const rel = hands.clone().invert().multiply(other.root)
  const body = new V(0, other.m && !m ? -0.14 : 0.38, 0).applyMatrix4(rel)
  const facing = ease((body.x - 0.12) / 0.68)
  const shield = other.k === 0 || other.u.buckler ? ease((-rel.elements[0] - 0.05) / 0.6) : 0
  const moving = ease(1 + age / (pre * 0.82)) * (1 - ease(age / 4.5))
  const factor = facing * (1 - shield) * moving * ease(acting.weight) * follow
  if (factor < 0.001) return
  const frame = rotation(right.r),
    grip = new V(...right.p)
  const limit = pole ? (m ? 2.811 : 2.361) : acting.swordPose ? (acting.bladeLength ?? 0.826) : 0.946
  const reach = body.distanceTo(grip)
  const excess = ease((limit - reach + 0.12) / 0.62)
  body.z += 0.115 + excess * 0.13
  if (pole && m && !other.m) body.y += 0.115
  if (!pole) body.y += sweepHeight(u.id, endTick)
  const to = body.sub(grip)
  const along = (pole || acting.swordPose ? yAxis.clone() : new V(0.152, 0.933, 0)).transformDirection(
    frame,
  )
  const dir = to.normalize()
  const separation = along.angleTo(dir)
  if (!(separation > 0)) return
  const limitAngle = pole ? 0.41 - 0.36 * (acting.aligned ?? 0) : acting.swordPose ? 0.5 : 0.99
  const w = factor * Math.min(1, limitAngle / separation)
  changeAxis(frame, along, dir, w)
  const e = new T.Euler().setFromRotationMatrix(frame, 'YZX')
  right.r = [e.z, e.x, e.y]
  if (acting.linked) {
    acting.left.r = right.r.slice()
    acting.left.p = pointOnRig(right, acting.gripOffset)
    fitGrips(acting)
  }
}
function sweepHeight(id, tick) {
  return [0.122, 0.014, -0.055][sweepVariant(id, tick)]
}
function pointOnRig(g, offset = offhandSocket) {
  return new V(0, offset, 0)
    .applyMatrix4(rotation(g.r))
    .add(new V(...g.p))
    .toArray()
}
export function resolveOverlaps(s, shields, other, t) {
  alignSilhouette(s, other, t)
  const { acting, u, pole, m, hands, x, z, fall } = s
  if (!shields.length || acting.contactBlend === 0) return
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
    const directed = acting.archery && face.id === u.aim
    if (local.x <= (directed ? -0.23 : -0.14)) continue
    const inv = face.inverse.clone().multiply(hands)
    const distance = Math.sqrt(d2)
    const w =
      face.weight *
      (1 - ease(fall / 0.54)) *
      ease((range - distance) / 0.7) *
      ease((fwd - 0.03) / 0.62) *
      (directed ? ease((local.x + 0.23) / 0.3) : ease((local.x + 0.14) / 0.48)) *
      ease((1.21 - Math.abs(local.z)) / 0.69) *
      ease((-inv.elements[0] - 0.16) / 0.58)
    if (!w) continue
    const priority = (directed ? 12 : 1) / (0.17 + d2 + 0.7 * local.z * local.z)
    weightSum += w * priority
    candidates.push({ inv, w, priority, size: face.size, selected: face.id === u.aim })
  }
  if (!candidates.length) return
  // No discrete nearest-shield switch. A gradual blend gives the closer
  // surface more influence and total correction never exceeds one.
  if (acting.archery) candidates.sort((a, b) => +a.selected - +b.selected)
  for (const c of candidates) {
    const weight = ((acting.contactBlend ?? 1) * (c.w * c.priority)) / Math.max(c.priority, weightSum)
    if (acting.archery) bowContact(acting, c.inv, weight, c.size, acting.age)
    else if (pole) outside(acting, c.inv, weight, m, t - s.endTick, c.size)
    else front(acting, c.inv, weight, c.size, t - s.endTick)
  }
}
