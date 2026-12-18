import { Matrix4, Quaternion, Vector3 } from 'three'
import { clamp, ground } from './sim.js'
import { ease } from './motion.js'
const V = Vector3,
  M = Matrix4,
  Q = Quaternion
const down = new V(0, -1, 0),
  up = new V(0, 1, 0),
  unit = new V(1, 1, 1),
  forward = new V(1, 0, 0)
function link(a, b, rest, orientation) {
  const d = b.clone().sub(a),
    length = d.length()
  const turn = new Q().setFromUnitVectors(down.clone().applyQuaternion(orientation), d.normalize())
  return new M().compose(a, turn.multiply(orientation), new V(1, length / rest, 1))
}
function blend(target, rest, weight) {
  const from = new V(),
    to = new V(),
    a = new Q(),
    b = new Q(),
    scaleA = new V(),
    scaleB = new V()
  target.decompose(from, a, scaleA)
  rest.decompose(to, b, scaleB)
  return target.compose(from.lerp(to, weight), a.slerp(b, weight), scaleA.lerp(scaleB, weight))
}
const footCycle = (phase, side) => (phase / (2 * Math.PI) + (side === 1 ? 0 : 0.5) + 1) % 1
// One half-cycle of linear stance cancels exactly the forward path travelled.
const strideX = (cycle) =>
  (Math.PI / (2 * 3.9)) * (cycle < 0.5 ? 1 - 4 * cycle : -Math.cos((cycle * 2 - 1) * Math.PI))
// Fit both hip sockets above the projected soles before posing the torso.
export function fitSupport(pelvis, frame, gait) {
  const root = pelvis.clone().multiply(frame)
  let drop = 0
  for (const [j, v] of gait.feet.entries()) {
    const hip = new V(0, 0, j ? 0.121 : -0.121).applyMatrix4(root)
    const pivot = v.roll < 0 ? 0.174 : -0.075
    const dx = pivot * (1 - Math.cos(v.roll)) - 0.083 * Math.sin(v.roll)
    const y = ground(v.x, v.z) + v.lift + 0.002 + 0.083 * Math.cos(v.roll) - pivot * Math.sin(v.roll)
    const span = (v.x + dx * Math.cos(v.yaw) - hip.x) ** 2 + (v.z + dx * Math.sin(v.yaw) - hip.z) ** 2
    const excess = hip.y - y - Math.sqrt(Math.max(0.42, 0.813 ** 2 - span))
    drop = Math.max(drop, excess)
  }
  pelvis.elements[13] -= Math.min(0.114, drop) * gait.freedom
}
// Seat and stirrup are in the same animated saddle space. Absorb the
// difference between pelvis and boot with knee flexion, not shin scaling.
function rideLeg(s, side) {
  const frame = s.actor.seat
  const q = new Q().setFromRotationMatrix(frame)
  const hip = new V(0, 0, 0.121 * side).applyMatrix4(s.seat)
  const ankle = new V(
    0.046 - 0.32 * s.rider.drive,
    1.046 + 0.12 * s.rider.rise,
    0.462 * side,
  ).applyMatrix4(frame)
  const axis = ankle.clone().sub(hip),
    length = Math.min(0.823, axis.length())
  axis.normalize()
  ankle.copy(hip).addScaledVector(axis, length)
  const pole = new V(1, 0, 0.6 * side).applyQuaternion(q)
  pole.addScaledVector(axis, -pole.dot(axis)).normalize()
  const x = (length * length + 0.438 ** 2 - 0.389 ** 2) / (2 * length)
  const knee = hip
    .clone()
    .addScaledVector(axis, x)
    .addScaledVector(pole, Math.sqrt(Math.max(0, 0.438 ** 2 - x * x)))
  const shoe = new M().compose(
    ankle,
    q
      .clone()
      .multiply(new Q().setFromAxisAngle(up, -side * 0.15))
      .multiply(new Q().setFromAxisAngle(new V(0, 0, 1), 0.045 + 0.39 * s.rider.tilt)),
    unit,
  )
  return { thigh: link(hip, knee, 0.438, q), shin: link(knee, ankle, 0.366, q), shoe }
}
// Separate the boot sole from the shin. The toe is the pivot when the rear
// heel lifts; stationary support points do not drift with the torso animation.
export function plantFeet(s, side, leg, boot) {
  const phase = s.march?.approachPhase ?? s.phase
  const { seat, base, acting, fall, m, air } = s
  if (m && s.rider && !air) return rideLeg(s, side)
  let shoe = boot.clone().multiply(new M().makeTranslation(0, -0.366, 0))
  if (m || fall >= 0.55 || (air && !air.feet)) return { thigh: leg, shin: boot, shoe }
  const cycle = footCycle(phase, side)
  const swing = Math.max(0, cycle * 2 - 1)
  const stride = ease(s.velocity / 1.84) * (1 - fall)
  const stance = acting?.ready ?? 0
  // Keep the lead leg from the final stride, so the feet never have to
  // trade places on the ground to match a single mirrored rest pose.
  const lead = 2 * ease(0.5 + Math.cos(phase + 0.86) * 1.12) - 1
  const planted = new V(
    (0.106 + 0.066 * stance) * lead * side,
    0,
    (0.126 + 0.045 * stance) * side,
  ).applyMatrix4(base)
  const landing = new V(strideX(cycle), 0, 0.126 * side).applyMatrix4(base).lerp(planted, 1 - stride)
  let lift = 0.144 * Math.sin(swing * Math.PI) * stride
  let roll = -0.52 * Math.sin(2 * Math.PI * swing) * Math.sin(Math.PI * swing) * stride
  const orient = new Q().setFromRotationMatrix(base)
  const flatYaw = -side * (0.08 + 0.17 * stance)
  const heading = orient.clone().multiply(new Q().setFromAxisAngle(up, flatYaw * (1 - stride)))
  const brake = s.stop
  if (brake && brake.age < 8) {
    const start = footCycle(brake.path * 3.9 + s.u.id * 2.31, side)
    const swing0 = Math.max(0, start * 2 - 1)
    const support = start < 0.5
    const a = brake.a,
      c = s.u.sign * Math.cos(a),
      d = s.u.sign * Math.sin(a)
    const x0 = strideX(start),
      z0 = 0.126 * side
    const x = brake.x + x0 * c - z0 * d,
      z = brake.z + x0 * d + z0 * c
    const distance = Math.hypot(planted.x - x, planted.z - z)
    const strength =
      (1 - ease((brake.age - 6) / 2)) *
      (1 - ease((s.velocity - 1.05) / 1.25)) *
      (1 - ease((distance - 0.67) / 0.29)) *
      (1 - ease(fall / 0.32))
    // The swinging foot finishes first. The support foot stays in world space
    // until the other sole has settled, then takes a short adjustment step.
    const amount = support ? ease((brake.age - 2.48) / 3.24) : ease(brake.age / 2.5)
    const y0 = 0.144 * Math.sin(swing0 * Math.PI)
    const correction = Math.min(0.074, 0.26 * distance) * Math.sin(amount * Math.PI)
    landing.lerp(new V(x, 0, z).lerp(planted, amount), strength)
    lift += (y0 * (1 - amount) + correction - lift) * strength
    roll +=
      (-0.52 * Math.sin(2 * Math.PI * swing0) * Math.sin(Math.PI * swing0) * (1 - amount) - roll) *
      strength
    const target = new Q().setFromAxisAngle(up, (s.u.team ? Math.PI : 0) - brake.a)
    target.slerp(orient.clone().multiply(new Q().setFromAxisAngle(up, flatYaw)), amount)
    heading.slerp(target, strength)
  }
  const nudge = s.start
  if (nudge && nudge.age < 8) {
    // A short movement after a settled pause gets two quick, staggered steps.
    // Cross-fade back into the normal travel cycle if movement continues.
    const a = nudge.a,
      c = s.u.sign * Math.cos(a),
      d = s.u.sign * Math.sin(a)
    const dx = base.elements[12] - nudge.x,
      dz = base.elements[14] - nudge.z
    const travel = Math.hypot(dx, dz)
    const strength =
      ease(nudge.age / 0.65) *
      (1 - ease((travel - 0.21) / 0.3)) *
      (1 - ease((nudge.age - 6.9) / 1.1)) *
      (1 - ease(fall / 0.33))
    const prevLead = 2 * ease(0.5 + Math.cos(nudge.path * 3.9 + s.u.id * 2.31 + 0.86) * 1.12) - 1
    const x0 = (0.106 + 0.066 * stance) * prevLead * side,
      z0 = (0.126 + 0.045 * stance) * side
    const prev = new V(nudge.x + x0 * c - z0 * d, 0, nudge.z + x0 * d + z0 * c)
    const leadStep = (prevLead >= 0 ? 1 : -1) === side
    const amount = leadStep ? ease(nudge.age / 3.87) : ease((nudge.age - 3.78) / 3.08)
    const contact = prev.clone().lerp(planted, amount)
    landing.lerp(contact, strength)
    const h = Math.sin(Math.PI * amount) * Math.min(0.085, 0.032 + 0.37 * travel)
    lift += (h - lift) * strength
    roll *= 1 - strength
    const origin = new Q().setFromAxisAngle(up, (s.u.team ? Math.PI : 0) - a + flatYaw)
    origin.slerp(orient.clone().multiply(new Q().setFromAxisAngle(up, flatYaw)), amount)
    heading.slerp(origin, strength)
  }
  if (s.march) {
    const gait = s.march,
      foot = gait.feet[side === 1 ? 1 : 0]
    const w = gait.freedom
    landing.lerp(new V(foot.x, 0, foot.z), w)
    lift += (foot.lift - lift) * w
    roll += (foot.roll - roll) * w
    heading.slerp(new Q().setFromAxisAngle(up, -foot.yaw), w)
  }
  if (air) {
    const low = side === air.side
    const foot = new V(
      low ? -0.31 : 0.284,
      0,
      side * (low ? 0.305 : 0.214) - 0.106 * air.side,
    ).applyMatrix4(base)
    landing.lerp(foot, air.tuck)
    lift = lift * air.restore + (low ? 0.016 : 0.074) * air.kick
    roll = roll * air.restore + (low ? -0.49 : 0.16) * air.tuck
  }
  const { x, z } = landing
  const gx = ground(x + 0.1, z) - ground(x - 0.1, z),
    gz = ground(x, z + 0.1) - ground(x, z - 0.1)
  const normal = new V(-gx, 0.2, -gz).normalize()
  landing.y = ground(x, z) + 0.002 + lift
  const flat = new Q().setFromUnitVectors(up, normal).multiply(heading)
  roll -=
    (1 - (s.march ? s.march.active * s.march.freedom : 0)) *
    0.27 *
    (acting?.foot ?? 0) *
    (0.5 - 0.5 * side * lead)
  const q = flat.clone().multiply(new Q().setFromAxisAngle(new V(0, 0, 1), roll))
  const pivot = roll < 0 ? 0.174 : -0.075
  const ankle = landing
    .add(new V(pivot, 0, 0).applyQuaternion(flat))
    .add(new V(-pivot, 0.083, 0).applyQuaternion(q))
  const hip = new V(0, 0, side * 0.121).applyMatrix4(seat)
  if (air && air.age < 13) ankle.y = Math.max(ankle.y, hip.y - 0.65)
  if (air && air.feet < 1) {
    ankle.lerp(new V().setFromMatrixPosition(shoe), 1 - air.feet)
    q.slerp(new Q().setFromRotationMatrix(shoe), 1 - air.feet)
  }
  // When a sudden displacement outruns the available leg span, shorten
  // the step in the ground plane instead of stretching the thigh.
  if (s.march?.blend > 0.99) {
    const horizontal = Math.hypot(ankle.x - hip.x, ankle.z - hip.z)
    const reach = Math.sqrt(Math.max(0, 0.826 ** 2 - (ankle.y - hip.y) ** 2))
    if (horizontal > reach) {
      const floor = ground(ankle.x, ankle.z)
      ankle.x = hip.x + ((ankle.x - hip.x) * reach) / horizontal
      ankle.z = hip.z + ((ankle.z - hip.z) * reach) / horizontal
      ankle.y += ground(ankle.x, ankle.z) - floor
    }
  }
  const sole = new M().compose(ankle, q, unit)
  const dir = ankle.clone().sub(hip),
    len = dir.length()
  dir.normalize()
  const a = 0.438,
    b = 0.389,
    stretch = Math.max(1, len / (a + b))
  const project = clamp(
    (len * len + stretch * stretch * (a * a - b * b)) / (2 * Math.max(0.05, len)),
    0,
    a * stretch,
  )
  const kneeDir = forward.clone().applyQuaternion(heading)
  if (air) {
    kneeDir.addScaledVector(new V(0, 0.15, side * 0.85).applyQuaternion(heading), air.tuck)
    const flex = new V().setFromMatrixPosition(boot).sub(hip)
    flex.addScaledVector(dir, -dir.dot(flex)).normalize()
    kneeDir.lerp(flex, 1 - air.feet)
  }
  kneeDir.addScaledVector(dir, -dir.dot(kneeDir)).normalize()
  const knee = hip
    .clone()
    .addScaledVector(dir, project)
    .addScaledVector(kneeDir, Math.sqrt(Math.max(0, (a * stretch) ** 2 - project ** 2)))
  const thigh = link(hip, knee, 0.438, heading),
    shin = link(knee, ankle, 0.366, heading)
  if (fall > 0) {
    const w = ease((fall - 0.08) / 0.47)
    blend(thigh, leg, w)
    blend(shin, boot, w)
    blend(sole, shoe, w)
  }
  return { thigh, shin, shoe: sole }
}
