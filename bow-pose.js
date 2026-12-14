// Continuous local-space poses for the two archers. All clips are sampled
// from the current simulation tick (including fractional and reverse seeks).
import { Euler, Vector3 } from 'three'
import { fitGrips } from './body-ik.js'
import { ease } from './motion.js'
import { drawPosition, sabre, beltRest } from './riding-pose.js'
const socket = (x, y, z, zr = 0, xr = 0, yr = 0) => ({ p: [x, y, z], r: [zr, xr, yr] })
const mix = (a, b, t) => a + (b - a) * t
const swing = (a, b, t, h = 0, side = 0, forward = 0) => {
  const arc = Math.sin(Math.PI * t),
    p = a.p.map((v, i) => mix(v, b.p[i], t))
  p[0] += arc * forward
  p[1] += arc * h
  p[2] += arc * side
  return { p, r: a.r.map((v, i) => mix(v, b.r[i], t)) }
}
export const secondGrip = -0.166
export const gripPoint = (g, offset = secondGrip) => {
  const [rz, rx, ry] = g.r
  return new Vector3(0, offset, 0)
    .applyEuler(new Euler(rx, ry, rz, 'YZX'))
    .add(new Vector3(...g.p))
    .toArray()
}
const shoulder = socket(-0.317, 0.322, -0.153, 0.04, -0.57, -0.06)
const saddle = socket(-0.156, 0.067, -0.492, -1.15, 0.05, 0)
const sheath = socket(0.068, 0.052, 0.304, 2.22, 0.08, 0.05)
export const backShield = socket(-0.333, 0.304, -0.098, 0.05, 0.05, 2.99)
const liftSword = socket(0.402, 0.363, 0.513, 0.78, 0.21, -0.18)
const meet = socket(0.413, 0.322, 0.127, -0.372, 0.46, 0.02)
export const bowsAtRest = (k) => (k === 2 ? shoulder : saddle)
export const bladeAtRest = (k) => (k === 2 ? sheath : beltRest)
const wave = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)))
// Lead with the shoulders. The left palm keeps a fixed location on the
// same rigid hilt, including the short recoil and both follow-throughs.
function overhead(u, s) {
  const { age, variantTick, breath, phase, power, blocked, collapse } = s
  const active = u.kit === 1 && u.change?.to === 1 && variantTick > u.change.end
  const life = active ? 1 - collapse : 0
  const wide = (u.idx + Math.floor(variantTick / 40)) & 1
  const load = wave(age, -8, -5.1, -5.1, -0.35) * life
  const fall = wave(age, -5.06, 0, 0.02, blocked ? 3.65 : 5.92) * life
  const carry = wave(age, 0.01, 3.62, 3.7, 10.95) * life
  const turn = wave(age, -8, -5.1, -4.8, -1.63) * life
  const weight = wave(age, -5.9, -0.8, 0, 5.8) * life
  const check = blocked ? carry : 0
  const high = s.aimHigh * (0.67 * load + fall + 0.45 * carry)
  const rock = Math.sin(phase) * power
  const hand = socket(
    0.357 + 0.018 * rock - 0.165 * load + 0.145 * fall + 0.036 * carry - 0.061 * check - 0.106 * high,
    0.287 +
      0.023 * breath +
      (wide ? 0.119 : 0.31) * load +
      0.057 * fall -
      0.113 * carry +
      0.213 * check +
      0.122 * high,
    0.074 +
      0.022 * rock +
      (wide ? 0.36 : 0.213) * load +
      0.004 * fall -
      (wide ? 0.265 : 0.162) * carry +
      0.139 * check +
      0.257 * high,
    -0.568 + (wide ? 0.176 : 0.934) * load - 1.014 * fall - 1.539 * carry + 1.02 * check + 0.47 * high,
    0.418 + (wide ? 0.818 : 0.168) * load - 0.26 * fall - 0.484 * carry + 0.337 * check,
    -0.039 - 0.37 * load - 0.058 * fall + 0.736 * carry - 0.528 * check,
  )
  return {
    hand,
    activeWeight: weight,
    lean: 0.055 * load - 0.183 * fall - 0.135 * carry + 0.104 * check,
    turn: -0.24 * turn - 0.153 * load + 0.29 * fall + 0.414 * carry - 0.31 * check,
    roll: -0.12 * load + 0.073 * fall + 0.148 * carry - 0.095 * check,
    shift: -0.031 * load + 0.064 * fall + 0.024 * carry - 0.052 * check,
    sink: -0.035 * load - 0.039 * fall - 0.044 * carry + 0.041 * check,
    lift: 0.074 * load + 0.024 * fall - 0.016 * carry,
    foot: 0.56 * fall + 0.75 * carry - 0.48 * check,
  }
}
function mountedStroke(u, s) {
  const base = sabre(u, s)
  if (u.fall || !u.kit || !u.change?.to || s.variantTick <= u.change.end) return base
  const { age, phase, blocked, power, breath, collapse } = s
  const large = (u.idx + Math.floor(s.variantTick / 39)) & 1
  const lift = wave(age, -6, -4.52, -4.52, -0.6) * (1 - collapse)
  const stroke = wave(age, -4.51, 0, 0, blocked ? 3.7 : 5.6) * (1 - collapse)
  const end = wave(age, 0.03, 3.75, 3.76, 10.7) * (1 - collapse)
  const stop = blocked ? end : 0
  const hand = socket(
    0.236 +
      0.05 * power * Math.sin(phase - 0.95) -
      0.035 * lift +
      0.155 * stroke +
      0.045 * end -
      0.061 * stop,
    0.21 +
      0.018 * breath +
      0.025 * power * Math.cos(phase) +
      (large ? 0.223 : 0.141) * lift -
      0.111 * stroke -
      0.112 * end +
      0.163 * stop,
    0.406 + 0.125 * lift + 0.074 * stroke - 0.052 * end + 0.128 * stop,
    -0.64 + (large ? 0.283 : 0.112) * lift - 1.364 * stroke - 1.706 * end + 1.17 * stop,
    0.17 + 0.18 * lift - 0.078 * stroke - 0.432 * end + 0.307 * stop,
    0.08 - 0.275 * lift + 0.24 * stroke + 0.501 * end - 0.4 * stop,
  )
  return {
    ...base,
    hand,
    lean: 0.058 * lift - 0.185 * stroke - 0.117 * end + 0.102 * stop,
    shift: -0.008 * lift + 0.047 * stroke - 0.025 * stop,
  }
}
// Keep the nocked arrow facing the same way as the simulated look.
// Rotate both grips about the same pivot before fitting the elbows.
export function turnBow(pose, delta) {
  if (!pose.primaryGrip || pose.passing) return
  const a = delta * ease(pose.draw)
  const c = Math.cos(a),
    s = Math.sin(a)
  for (const hand of [pose.left, pose.right]) {
    const [x, , z] = hand.p
    hand.p[0] = c * x - s * z
    hand.p[2] = s * x + c * z
    hand.r[2] -= a
  }
  pose.sight = a
  pose.turn -= 0.21 * a
}
// Account for the moving saddle, bank and arm-length limit after the
// shoulder solve. Align the string with the *visible* look direction,
// not the sampled landing point of an arrow, which can still miss.
export function settleDraw(pose, root, yaw, sign) {
  if (!pose.primaryGrip || pose.passing || pose.draw < 0.58) return
  const [rz, rx, ry] = pose.left.r
  const notch = new Vector3(0, 0.017, -0.025)
    .applyEuler(new Euler(rx, ry, rz, 'YZX'))
    .add(new Vector3(...pose.left.p))
    .applyMatrix4(root)
  const hand = new Vector3(...pose.right.p).applyMatrix4(root)
  const x = notch.x - hand.x,
    z = notch.z - hand.z,
    d = Math.hypot(x, z)
  const c = sign * Math.cos(yaw),
    s = sign * Math.sin(yaw)
  const dx = x - c * d,
    dz = z - s * d
  const w =
    ease((pose.draw - 0.58) / 0.38) *
    ease(((x * c + z * s) / Math.max(d, 0.01) - 0.74) / 0.19) *
    Math.min(1, 0.128 / Math.max(0.001, Math.hypot(dx, dz)))
  hand.x += dx * w
  hand.z += dz * w
  pose.right.p = hand.applyMatrix4(root.clone().invert()).toArray()
  fitGrips(pose)
}
export function bowPose(u, keys, s) {
  const foot = u.k === 2
  const { t, breath, phase, power, guard, collapse, age } = s
  const q = drawPosition(u, u.dead ? Math.min(t, u.dead) : t)
  const rack = ease(q / (foot ? 0.42 : 0.36))
  const exchange = ease((q - 0.36) / 0.225)
  const settle = ease((q - 0.585) / 0.415)
  const handed = ease((q - 0.81) / 0.19)
  const body = ease((q - 0.42) / 0.58)
  const carrying = q > 0 && q < 1
  const rocking = Math.sin(phase) * power
  const bowAction = u.kit === 0 && (!u.change || u.change.to === 1 || s.variantTick > u.change.end)
  const gesture = bowAction ? 1 - rack : 0
  const [forward, sink, roll, lean, turn, draw, hx, hy, hz, arc] = keys.map((x) => x * gesture)
  const relaxed = (1 - draw) * (1 - collapse)
  const bowHand = socket(
    0.381 + 0.201 * draw + 0.038 * rocking * relaxed,
    0.135 + 0.441 * draw + 0.024 * breath * relaxed,
    -0.264 + 0.197 * draw - 0.037 * power * relaxed,
    -0.52 + arc - 0.058 * power * relaxed,
    0.051 * relaxed,
    -0.016,
  )
  let hook = socket(
    0.302 + hx + 0.055 * draw - 0.062 * rocking * relaxed,
    0.14 + hy - 0.023 * draw + 0.018 * breath * relaxed,
    0.225 + hz - 0.057 * draw,
    -0.242 - 0.76 * draw,
    0.142 + 0.31 * draw,
    -0.266 * draw,
  )
  // Follow an arc outside the right shoulder. A direct interpolation
  // from the quiver to the string takes the wrist through the elbow pole.
  if (bowAction && age >= -s.pre && age < -0.37 * s.pre) {
    const progress = 1 + age / s.pre
    const loose = socket(0.302 - 0.062 * rocking, 0.14 + 0.018 * breath, 0.225, -0.242, 0.142, 0)
    const take = socket(-0.117, 0.704, 0.354, 0.26, 0.296, 0.047)
    const clear = socket(0.264, 0.649, 0.268, -0.336, 0.593, -0.107)
    let path = swing(loose, take, ease(progress / 0.288), 0.021, 0.115)
    path = swing(path, clear, ease((progress - 0.288) / 0.202), 0.053, 0.021)
    hook = swing(path, hook, ease((progress - 0.49) / 0.14))
    if (s.cancelled) hook = swing(loose, hook, s.cancelWeight, 0.025, 0.087)
  }
  // A new march cancels an already visible attack. Return from that
  // exact phase without playing its contact or snapping to the idle hands.
  const stroke = s.cancelled ? { ...s, collapse: 1 - (1 - collapse) * s.cancelWeight } : s
  const blade = foot ? overhead(u, stroke) : mountedStroke(u, stroke)
  const rest = bladeAtRest(u.k)
  const shield = socket(
    0.306 + 0.031 * Math.cos(phase) * power - 0.025 * guard,
    0.217 + 0.091 * guard + 0.017 * breath,
    -0.396 + 0.039 * guard,
    0.044 + 0.065 * guard,
    0.046 * rocking,
    0.58 - 0.212 * guard,
  )
  const rackPose = bowsAtRest(u.k)
  const bearing = ease((q - 0.36) / 0.307)
  const face = ease((q - 0.667) / 0.155)
  let right = swing(hook, rest, ease(q / 0.36), 0.034, 0.089)
  right = swing(right, liftSword, bearing, 0.061, 0.086, 0.063)
  right = swing(right, foot ? meet : blade.hand, face, 0.041, 0.066)
  if (foot) right = swing(right, blade.hand, handed)
  let left = swing(bowHand, rackPose, rack, foot ? 0.125 : 0.055, foot ? -0.271 : -0.126)
  if (foot) {
    const goal = { p: gripPoint(right), r: right.r }
    left = swing(
      left,
      socket(0.152, 0.238, -0.334, -0.04, 0.189, 0.043),
      ease((q - 0.42) / 0.216),
      -0.042,
      -0.239,
    )
    left = swing(left, goal, ease((q - 0.636) / 0.174), -0.017, -0.033)
  } else {
    left = swing(left, backShield, exchange, 0.018, -0.163, -0.078)
    left = swing(left, shield, settle, 0.058, -0.253)
  }
  const press = Math.sin(Math.PI * rack)
  const side = Math.sin(Math.PI * settle)
  return {
    age,
    release: s.cancelWeight ?? 1,
    archery: true,
    diagonal: !!((u.idx + Math.floor(s.variantTick / 40)) & 1),
    portion: q,
    draw,
    loaded: bowAction && age >= -s.pre * 0.55 && age < 0 && !u.dead && !s.cancelled,
    passing: carrying,
    primaryGrip: q <= (foot ? 0.42 : 0.36),
    swordPose: q >= 0.36,
    shieldGrip: q >= 0.585,
    contactBlend: ease((q - 0.84) / 0.16),
    bladeLength: foot ? 1.04 : 0.826,
    linked: foot && q >= 0.81,
    gripOffset: foot ? secondGrip : 0,
    weight: carrying ? 0 : body * blade.activeWeight,
    right,
    left,
    ready: foot ? body : 0,
    foot: foot ? body * blade.foot : u.fall ? body * blade.activeWeight * (1 - power) : 0,
    shift: mix(forward, blade.shift, body) - 0.012 * press + 0.018 * side,
    sink: mix(sink, blade.sink, body) - 0.033 * press - 0.02 * side,
    roll: mix(roll, blade.roll, body) - 0.052 * press + 0.058 * side,
    lean: mix(lean, blade.lean, body) - 0.044 * press - 0.048 * side,
    turn: mix(turn, blade.turn, body) + 0.19 * press - 0.157 * side,
    lift: blade.lift * body + 0.048 * press,
    elbow: 0.32 + 0.271 * draw + 0.191 * body * blade.activeWeight,
  }
}
