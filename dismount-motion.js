import { Matrix4, Vector3, Quaternion, Euler } from 'three'
import { ground, clamp } from './sim.js'
import { ease, reaction } from './motion.js'
import { releaseMotion } from './view-motion.js'
import { mountedPhase } from './stride.js'
const mix = (a, b, t) => a + (b - a) * t
const one = new Vector3(1, 1, 1)
const world = (x, y, z, yaw, lean, roll) =>
  new Matrix4().compose(
    new Vector3(x, y, z),
    new Quaternion().setFromEuler(new Euler(roll, yaw, lean, 'YZX')),
    one,
  )
const normal = (x, z, c, s) =>
  Math.atan2(ground(x + 0.69 * c, z + 0.69 * s) - ground(x - 0.69 * c, z - 0.69 * s), 1.38)
const mod = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))
export function followHeight(u, t, initial) {
  if (u.mount == null || u.mounted) return initial
  const age = t - (u.fall || u.dead)
  const up = u.stand - (u.fall || u.dead)
  const risen = !u.fall || (u.dead && !u.up) ? 0 : ease((Math.min(age, up) - up + 13) / 13)
  const before = u.k === 4 ? 1.84 : 1.5
  const after = u.k === 5 ? 1.36 : 1.18
  return mix(before, 0.93, ease(age / 15)) + (after - 0.93) * risen
}
export function departure(b, u, t, settle) {
  const h = b.mounts?.[u.mount]
  if (!h?.exit) return null
  // Lives are independent, including when the person goes down while
  // rising. No animation or clock can ever extend a recovery in the battle.
  const dead = !!u.dead && (!u.fall || u.dead < u.stand)
  const time = t + (dead ? settle : 0)
  const age = Math.max(0, time - h.exit)
  const ready = Math.max(30, u.stand - h.exit)
  if (!dead && age >= ready) return null
  const side = h.side
  const still = dead ? 1 - ease((time - u.dead) / 10) : 1
  const seat = 1 - ease(age / 9)
  const tilt = ease((age - 1) / 10)
  // The pelvis falls under gravity before the hip contacts the ground.
  // The knees tuck, the nearer foot sets, then the hips rise over it.
  const drop = Math.min(1, age / 11) ** 2
  const rebound = Math.sin(Math.PI * clamp((age - 11) / 4, 0, 1))
  const gather = ease((age - 12) / 8) * still
  const knee = ease((age - 16) / (ready - 21)) * still
  const stand = ease((age - 21) / (ready - 21)) * still
  const settleOnSide = tilt * (1 - gather) * (0.97 + 0.54 * (1 - still))
  const curl = tilt * (1 - stand)
  const c = Math.cos(h.a) * u.sign,
    s = Math.sin(h.a) * u.sign
  const carried = !u.fall || dead
  const desired = Math.min(0.58, 0.09 * h.speed)
  const dx = u.x - h.x,
    dz = u.z - h.z
  const remaining = carried ? 1 - still : 0
  const offset = remaining * clamp(side * 0.69 - (dz * c - dx * s), -0.8, 0.8) * ease(age / 10)
  const slide = remaining * clamp(desired - (dx * c + dz * s), -0.45, 0.45) * ease(age / 10)
  const y = 1.642 - 1.393 * drop + 0.042 * rebound + 0.121 * gather + 0.188 * knee + 0.326 * stand
  const gait = seat ? releaseMotion(b, u, h) : null
  const crouch = Math.sin(Math.PI * stand)
  return {
    h,
    gait,
    age,
    side,
    seat,
    down: dead,
    still,
    y,
    tx: slide + 0.118 * curl + 0.087 * crouch,
    tz: offset + side * (0.133 * tilt * (1 - knee) + 0.053 * Math.sin(Math.PI * drop)),
    bend: -0.064 * curl - 0.49 * gather * (1 - stand) - 0.111 * crouch,
    roll: side * (settleOnSide + 0.19 * gather * (1 - knee)),
    tuck: ease((age - 4) / 6) * (1 - ease((age - 17) / (ready - 17)) * still),
    feet: ease((age - 3) / 6),
    kick: Math.sin(Math.PI * tilt),
    floor: drop * (1 - gather),
    restore: stand,
    weight: 1 - seat - stand,
  }
}
// Keep a falling glove above the sampled ground plane. An equipped
// round shield needs clearance to the low point on its *tilted* rim.
// Move the wrist socket before the arm-length solve so the prop follows it.
export function groundHands(air, frame, pose, k) {
  if (!air || air.age < 4 || air.restore >= 0.99) return
  const weight = ease((air.age - 4) / 4) * (1 - air.restore)
  const inverse = frame.clone().invert()
  for (const hand of [pose.left, pose.right]) {
    const point = new Vector3(...hand.p).applyMatrix4(frame)
    let clearance = 0.093
    if (hand === pose.left && (k === 3 || pose.shieldGrip)) {
      const [a, rx, ry] = hand.r
      const n = new Vector3(1, 0, 0).applyEuler(new Euler(rx, ry, a, 'YZX')).transformDirection(frame)
      const rim = 0.29 * Math.sqrt(Math.max(0, 1 - n.y * n.y)) + 0.075 * Math.max(0, -n.y)
      const raise = k === 3 ? 1 : ease((pose.portion - 0.585) / 0.22)
      clearance += Math.max(0, rim - 0.075) * raise
    }
    const delta = ground(point.x, point.z) + clearance - point.y
    if (delta > 0) {
      point.y += delta * weight
      hand.p = point.applyMatrix4(inverse).toArray()
    }
  }
}
export function riderPhase(air, phase, id) {
  const h = air.h
  const old = mountedPhase(h.path, h.exit / 20) + id * 2.31
  const anchor = h.path * 3.9 + id * 2.31
  // Resolve the angular seam from the release pose exactly once. Passing
  // +/-pi while sliding must not exchange the leading foot mid-fall.
  return phase + mod(old - anchor) * air.seat
}
// Detached horses share the ordinary gait solver and models. The visual
// path has no colliders. After a short exit loose horses dissolve.
export function releasedHorse(b, u, h, t, settle) {
  const age = t - h.exit + settle
  if (age < 0 || age >= (h.dead ? 112 : 45)) return null
  const gait = age < 11 ? releaseMotion(b, u, h) : null
  const side = h.side,
    v = h.speed
  const loose = !!h.loose
  const fall = loose ? 0 : ease(age / 15)
  const tired = 1 - ease((age - 80) / 32)
  const alpha = loose ? 1 - ease((age - 26) / 19) : tired
  if (alpha <= 0.002) return null
  const c = u.sign * Math.cos(h.a),
    s = u.sign * Math.sin(h.a)
  const start = Math.min(1, age / 11)
  const run = v
  const drive = loose ? 2.8 : 0
  const lead =
    ((run * 11) / 20) * (start - 0.5 * start ** 2) +
    drive * (age / 20 - (11 / 20) * (start - 0.5 * start ** 2))
  const turn = loose ? -0.82 * side * ease(age / 29) : 0
  const across = loose ? 0.55 * lead * Math.sin(turn) : -side * 0.53 * ease((age - 0.7) / 12)
  const fore = loose ? lead * Math.cos(0.6 * turn) : lead + 0.078 * fall
  const x = h.x + fore * c - across * s,
    z = h.z + fore * s + across * c
  const yaw = h.a + turn
  const keep = 1 - ease(age / 10)
  const velocity = mix(mix(run, drive, start), gait?.speed ?? run, keep)
  const power = clamp(velocity / 2.6, 0, 1) * (1 - fall)
  const gallop = ease((velocity - 2.6) / 3.6) * (1 - fall)
  const phase =
    mountedPhase(h.path + lead, (h.exit + (loose ? age : Math.min(age, 14))) / 20) + u.id * 2.31
  const bob = power * (0.64 * Math.sin(phase * 2 - 0.32) + 0.36 * Math.sin(phase))
  const bend = normal(x, z, u.sign * Math.cos(yaw), u.sign * Math.sin(yaw))
  const hit = h.dead ? reaction(age) : 0
  const dip = Math.sin(Math.PI * fall)
  const bank = clamp((gait?.bend ?? 0) * velocity * 0.46, -0.19, 0.19) * 0.52 * keep
  const roll = bank - side * (1.528 * fall - 0.066 * dip)
  const pitch = bend - 0.158 * dip + 0.032 * gallop * Math.sin(phase) * (1 - fall)
  const center = 1.13 - 0.715 * fall - 0.031 * dip
  // Start the rotation about the ordinary ground frame, then carry
  // the pivot towards the barrel as the knees fold.
  const anchor = 1 - ease(age / 6)
  const base = world(
    x,
    ground(x, z) + center - 1.13 * anchor,
    z,
    -yaw + (u.team ? Math.PI : 0),
    pitch,
    roll,
  )
  base.multiply(new Matrix4().makeTranslation(0, -1.13 * (1 - anchor), 0))
  return { u, k: u.k, base, x, z, metres: h.path + lead, velocity, gallop, fall, bob, hit, phase, power, alpha, loose }
}
export function foldHoof(path, side, end, fall) {
  const fold = ease((fall - 0.035) / 0.8)
  path.x = mix(path.x, end * (0.126 + 0.068 * side), fold)
  path.lift = mix(path.lift, 0.275 + 0.111 * end + 0.048 * side, fold) + 0.113 * Math.sin(fall * Math.PI)
  return fold
}
