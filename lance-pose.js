import { Matrix4, Quaternion, Vector3 as V } from 'three'
import { ease } from './motion.js'
import { couched, thrusts } from './lance-keys.js'

const up = new V(0, 1, 0)
const length = 2.811
const pos = (m) => new V().setFromMatrixPosition(m)
const rot = (m) => new Quaternion().setFromRotationMatrix(m)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

// At full gallop the seat is still free to pitch and rise. Keep the
// counterweight tucked beneath the arm and absorb seat travel at the elbow.
// The last three steps advance the hand by 92 mm, dropping it by 59 mm.
function guide(keys, age, k, unit) {
  const d = clamp(4 * (age + 3), 0, 12)
  const i = Math.min(11, Math.floor(d))
  const at = (n) =>
    new V()
      .fromArray(keys[i], n)
      .lerp(new V().fromArray(keys[i + 1], n), d - i)
      .multiplyScalar(unit)
  return { hand: at(0), tip: at(k) }
}
function couch(s, t, age, yaw, sample) {
  const { u, pre, endTick, gap } = s
  const charge = u.charge && endTick >= 0 && age >= -pre
  // Take up slack before the short windup. Anticipate a bend from
  // recorded heading changes until a committed heading is available.
  const settle = charge ? ease((age + pre) / 0.35) : 0
  // The couch opens a step earlier against a mounted silhouette.
  const ready = s.mountAhead ? 0 : ease((4.45 - gap) / 0.5)
  const phase = charge ? clamp(age, -3, 0) - 3 * ease(age / 2.1) : -3
  const lead = (ready - (charge ? Math.max(0, 3 - pre) : 0)) * (1 - settle)
  const pose = guide(couched, phase + lead, 3, 0.0001)
  const tick = Math.ceil(t),
    f = t - tick + 1
  const rate = wrap(u.a - (u.pa ?? u.a)),
    last = sample(u, tick - 1)?.turn ?? rate
  const before = sample(u, tick - 2)?.turn ?? last
  const anticipate = (a, b) => clamp(a + 1.42 * clamp(a - b, -0.015, 0.015), -0.08, 0.08)
  const start = anticipate(last, before)
  const lean =
    (charge ? start - rate * f : start + (anticipate(rate, last) - start) * f) * ease((6 - gap) / 1.4)
  const lock = charge ? (sample(u, endTick - pre + 1)?.a ?? u.a) : yaw
  const turn = lean * (1 - settle) + clamp(wrap(lock - yaw), -0.18, 0.18) * settle * (1 - ease(age / 3))
  pose.hand.applyAxisAngle(up, -turn)
  pose.tip.applyAxisAngle(up, -turn)
  return pose
}

// The attack is keyed to the fixed-step windup, not the current gait.
// Establish the heading while loading. Do not steer after the lock.
function thrust(s, age, yaw, sample) {
  const { u, endTick, lanceShield } = s
  const keys = thrusts[((u.idx ?? u.id) + Math.floor(endTick / 45)) % 6]
  const k = lanceShield ? 3 : 6
  const { hand, tip: point } = guide(keys, age, k, 0.001)
  const aim = clamp(-Math.atan2(keys[10][k + 2], keys[10][k]), -0.18, 0.18)
  const lock = sample(u, endTick - 3)?.a ?? yaw
  const delta = wrap(lock - yaw) + aim
  hand.applyAxisAngle(up, -delta)
  point.applyAxisAngle(up, -delta)
  return { hand, tip: point }
}

// Keep the wood, including the flared guard, outside the neck. Evaluate
// the lateral room at the live joints in metres. The hand carries the
// correction about the point so that the front of the blade stays aimed.
const neck = [
  ['Chest', 0.335],
  ['Withers', 0.313],
  ['Neck0', 0.293],
  ['Neck1', 0.275],
  ['Neck2', 0.239],
  ['Neck3', 0.207],
  ['Head', 0.193],
  ['Jaw', 0.172],
  ['BitR', 0.068],
]
function clearNeck(hand, tip, side, bones, deflect = false) {
  const axis = tip.clone().sub(hand).normalize()
  let shift = 0
  for (const [name, r] of neck) {
    const delta = pos(bones[name].matrixWorld).sub(hand)
    const along = clamp(delta.dot(axis), -1.035, length)
    const offset = delta.addScaledVector(axis, -along)
    const across = -offset.dot(side)
    const dist = Math.sqrt(Math.max(0, offset.lengthSq() - across * across))
    const guard = 1 - ease((Math.abs(along - 0.17) - 0.15) / 0.28)
    const radius = r + 0.062 + 0.098 * guard
    const cover = 1 - ease((dist - 0.19) / 0.28)
    const room = radius * cover - (across < 0 ? across * cover : across)
    if (deflect && along < 0.55) continue
    shift = Math.max(shift, room / Math.max(0.2, deflect ? along / length : 1 - along / length))
  }
  if (shift > 0) {
    const from = deflect ? hand : tip,
      to = deflect ? tip : hand
    to.addScaledVector(side, Math.min(0.32, shift)).sub(from).setLength(length).add(from)
  }
  return shift
}

// Leave a slight bend at extension. If the point is too far away, give
// up reach along the stroke before pulling the hand across the horse.
function fitArm(hand, shoulder, side, tip, drive) {
  const delta = hand.clone().sub(shoulder)
  const arm = 0.614
  if (delta.lengthSq() <= arm * arm) return
  const lateral = clamp(delta.dot(side), -0.5, 0.5)
  const span = Math.sqrt(arm * arm - lateral * lateral)
  delta.projectOnPlane(side).setLength(span)
  if (drive) {
    // Keep lateral clearance fixed. At full reach the two circles in
    // this plane describe the possible grip for a bent arm and rigid rod.
    const target = tip.clone().sub(shoulder).addScaledVector(side, -lateral)
    const rod2 = length * length - target.dot(side) ** 2
    const d = target.projectOnPlane(side).length()
    if (d > length - arm) {
      const along = (d * d + span * span - rod2) / (2 * d)
      const axis = target.normalize()
      const normal = delta.clone().projectOnPlane(axis)
      if (along < 0 && Math.abs(along) < span && normal.length() > 0.04) {
        // Raised hand behind the shoulder. Use the near intersection
        // instead of pulling the point away from a close target.
        const goal = normal.setLength(Math.sqrt(span * span - along * along)).addScaledVector(axis, along)
        delta.lerp(goal, drive).setLength(span)
      } else if (along > delta.dot(axis) && normal.length() > 0.1) {
        const h = Math.sqrt(Math.max(0.01, span * span - along * along))
        if (h < normal.length()) {
          const goal = normal.setLength(h).addScaledVector(axis, Math.sqrt(span * span - h * h))
          delta.lerp(goal, drive).setLength(span)
        }
      }
    }
  }
  hand.copy(shoulder).add(delta).addScaledVector(side, lateral)
}

export function holdLance(a, s, state, t, sample, reach) {
  const { u, actor, base, acting, endTick, pre } = s
  if (!actor || !acting?.primaryGrip || s.fall || s.air || u.dead || s.transfer) return false
  const age = (s.interrupt?.tick ?? t) - endTick
  const active = !u.charge && endTick >= 0 && pre > 0 && age >= -pre && age < 3
  const drive = active
    ? ease((age + pre) / Math.max(1, pre - 3)) * (1 - ease(age / 3)) * (s.interrupt?.keep ?? 1)
    : 0
  const brace = state.brace + (1 - state.brace) * ease((state.brace - 0.55) / 0.35)
  const weight = (brace + (1 - brace) * drive) * (1 - ease((acting.portion ?? 0) / 0.35))
  const forward = new V(1, 0, 0).transformDirection(base).setY(0).normalize()
  const side = forward.clone().cross(up)
  const yaw = Math.atan2(u.sign * forward.z, u.sign * forward.x)
  const frame = new Matrix4().makeBasis(forward, up, side).setPosition(pos(base))
  const { hand, tip } = couch(s, t, age, yaw, sample)
  if (drive) {
    const next = thrust(s, age, yaw, sample)
    const mix = drive / (brace + (1 - brace) * drive)
    hand.lerp(next.hand, mix)
    tip.lerp(next.tip, mix)
  }
  hand.applyMatrix4(frame)
  tip.applyMatrix4(frame)
  // Follow the saddle on approach. Settle the shaft before the other
  // mount can reach it, even in a closing pair at a full gallop.
  if (brace && s.gap > 4.8) {
    const float = new V(0.045, 1.835, 0.413)
      .applyMatrix4(actor.seat)
      .sub(hand)
      .multiplyScalar(0.64 * brace * (1 - drive) * ease((s.gap - 4.8) / 3.2))
    hand.add(float)
    tip.add(float)
  }
  const grip = a.socket('HandR')
  const live = pos(grip)
  const axis = up.clone().transformDirection(grip)
  if (weight < 1) {
    tip.lerp(live.clone().addScaledVector(axis, length), 1 - weight)
    hand.lerp(live, 1 - weight)
  }
  hand.sub(tip).setLength(length).add(tip)
  const shoulder = pos(a.bones.UpperR.matrixWorld)
  // During the low thrust the hand passes very close to the shoulder.
  // Carry it in an arc around the point so the elbow has room to unfold.
  // Narrow the arc near either end of the arm's reach.
  if (drive) {
    const amount = drive * ease((age + 2.25) / 1.45)
    const line = tip.clone().sub(shoulder)
    const d = line.length()
    line.normalize()
    const across = 0.41 - 0.232 * ease((Math.abs(d - length) - 0.24) / 0.363)
    const lateral = side.clone().addScaledVector(up, -0.41).projectOnPlane(line).setLength(across)
    const hold = shoulder
      .clone()
      .add(lateral)
      .addScaledVector(line, d - Math.sqrt(length ** 2 - lateral.lengthSq()))
    hand.lerp(hold, amount).sub(tip).setLength(length).add(tip)
  }
  const shift = clearNeck(hand, tip, side, actor.bones)
  if (!shift && weight < 0.00001) return false
  fitArm(hand, shoulder, side, tip, drive)
  if (shift) {
    clearNeck(hand, tip, side, actor.bones)
    fitArm(hand, shoulder, side, tip, drive)
    // On a tight crossing turn the arm may run out of lateral reach.
    // Let the tip follow the horse out of the turn rather than clip its jaw.
    clearNeck(hand, tip, side, actor.bones, true)
  }
  const dir = tip.sub(hand).normalize()
  const q = rot(grip)
  if (brace && drive < 1) {
    const level = frame
      .clone()
      .multiply(new Matrix4().makeRotationY(0.108))
      .multiply(new Matrix4().makeRotationZ(-Math.PI / 2 - 0.0575))
    q.slerp(rot(level), brace * (1 - drive))
  }
  const swing = new Quaternion().setFromUnitVectors(up.clone().applyQuaternion(q), dir)
  grip.makeRotationFromQuaternion(swing.multiply(q)).setPosition(hand)
  const pole = pos(a.bones.ForearmR.matrixWorld)
    .sub(shoulder)
    .normalize()
    .lerp(new V(-1, -0.63, 0.62).transformDirection(base), brace * (1 - drive))
  if (drive) {
    // Lower the elbow progressively as the grip leaves the shoulder.
    const extension = ease((hand.clone().sub(shoulder).dot(forward) + 0.36) / 0.73)
    const outside = new V(-1, -0.15 - 0.62 * extension, 0.4).transformDirection(base)
    pole.lerp(outside, drive * ease((age + 2.3) / 1.35))
  }
  reach(a, 'UpperR', 'ForearmR', 'HandR', grip, pole)
  return true
}
