import { cavalryPose } from './riding-pose.js'
import { ease, handOnShaft, sweepVariant } from './motion.js'
import { clamp } from './sim.js'
const mix = (a, b, t) => a + (b - a) * t
export const offhandSocket = 0.424
// The shield can prepare for a nearby, visible mounted motion. This anticipates
// an animation that is already in progress, never a future damage result.
export function highGuard(b, u, x, z, yaw, f, t) {
  let lift = 0
  const c = u.sign * Math.cos(yaw),
    s = u.sign * Math.sin(yaw)
  for (let j = 0; j < b.units.length; j++) {
    const v = b.units[j]
    if (v.team === u.team || (v.k !== 3 && v.k !== 5) || (v.dead && t - v.dead > 7)) continue
    const dx = mix(v.dead && b.tick > v.dead ? v.x : (v.px ?? v.x), v.x, f) - x
    const dz = mix(v.dead && b.tick > v.dead ? v.z : (v.pz ?? v.z), v.z, f) - z
    const distance = Math.hypot(dx, dz)
    if (distance > 4.7) continue
    const m = b.mounts?.[v.mount]
    const riding = m?.exit ? 1 - ease((t - m.exit) / 8) : 1
    if (!riding) continue
    const face = riding * ease(((dx * c + dz * s) / Math.max(0.05, distance) - 0.18) / 0.66)
    const age = t - (v.animEnd ?? -100)
    const incoming = v.aim === u.id ? ease(1 + age / (v.pre ?? 6)) * (1 - ease(age / 7)) : 0
    lift = Math.max(
      lift,
      face *
        ease((4.7 - distance) / 2.54) *
        (0.35 + 0.65 * incoming) *
        (v.dead ? 1 - ease((t - v.dead) / 7) : 1),
    )
  }
  return lift
}
export function actionFeedback(events, t) {
  const blocks = new Set()
  for (let i = events.length - 1; i >= 0; i--) {
    const [at, kind, source] = events[i]
    if (at < t - 17) break
    if (at <= t && kind !== 'arrow-block' && (kind.includes('block') || kind === 'checked'))
      blocks.add(source)
  }
  return blocks
}
// Each hand is an object-space socket. Orientation is shared with its glove
// and the corresponding render instance. Values here never enter sim.js.
function socket(x, y, z, angle = 0, rx = 0, ry = 0) {
  return { p: [x, y, z], r: [angle, rx, ry] }
}
export function contactPose(u, pose, s) {
  const [dx, dy, rx, pitch, twist, action, px, py, pz, arc, across, spin] = pose
  const { gap, phase, power, braced, breath, age, guard, high, collapse, blocked, aimHigh, variantTick } =
    s
  const mounted = u.k === 3,
    charge = mounted && (u.pre === 4 || u.pre === 2)
  const rock = power * Math.sin(phase),
    stride = power * Math.sin(phase - 0.58)
  const ready = ease(((mounted ? 7.3 : 5.45) - gap) / (mounted ? 3.9 : 2.55)) * (1 - collapse)
  const tight = ease(((mounted ? 2.84 : 2.45) - gap) / (mounted ? 1.38 : 1.27)) * (1 - collapse)
  const rebound = blocked
    ? ease(age / 1.64) * (1 - ease((age - 2) / 7)) * (s.air ? s.cancelWeight : 1)
    : 0
  const settled = 1 - power * 0.87
  const time = u.dead || (s.air ? s.t : age + variantTick)
  const idle = ready * settled * (1 - action) ** 2
  const watch = Math.sin(time * 0.138 + u.id * 2.04) * idle
  const balance = Math.cos(time * 0.155 + u.id * 0.79) * idle
  const common = {
    watch,
    balance,
    ready,
    tight,
    rebound,
    sway: 0.017 * rock + 0.006 * breath + 0.019 * balance,
    weight: action,
    foot: 0,
    hipYaw: 0,
    lift: 0,
    shift: dx,
    sink: dy,
    roll: rx,
    lean: pitch,
    turn: twist,
  }
  if (u.k === 0) {
    const variant = sweepVariant(u.id, variantTick)
    const close = ease((1.68 - gap) / 0.77)
    // Load the back leg, drive the hips, then let the shoulder overtake
    // them. Sample the same attack clock as the wrist, including cancels.
    const wind = age / s.pre
    const strength = (1 - collapse) * s.cancelWeight
    const load = ease((wind + 1) / 0.36) * (1 - ease((wind + 0.64) / 0.62)) * strength
    const drive = ease((wind + 0.68) / 0.5) * (1 - ease((age + 0.9) / 4.5)) * strength
    const shoulder = ease((wind + 0.51) / 0.51) * (1 - ease(age / 6)) * strength
    const brake = ease(age / 2) * (1 - ease((age - 2) / 6)) * strength
    const planted = 1 - 0.72 * power
    const raise = ready * 0.19,
      compressed = close * action
    const catchWeight = close * ease(action) * ease((age + 3.25) / 3.25)
    const held = blocked ? ease(age / 2.75) * (1 - ease((age - 12) / 4)) : 0
    const recover = ease((age - 2.6) / 9.6)
    const sway = 0.009 * breath
    const r = socket(
      0.236 +
        0.034 * ready +
        px -
        compressed * 0.096 -
        catchWeight * (variant === 2 ? 0.063 : 0.104) -
        (1 - ready) * 0.104 * rock,
      0.094 + raise + py + sway,
      0.332 + 0.036 * ready + pz + compressed * 0.04,
      -0.54 + 0.39 * ready + arc + 0.13 * rock * (1 - ready),
      0.075 + across,
      -0.105 + spin,
    )
    // Keep the wrist travelling in the same arc as the elbow, then let the
    // contact result choose a deflected recovery or the full follow-through.
    r.r[0] += catchWeight * [0.3, 0.27, 0.38][variant]
    r.r[1] += catchWeight * [0.23, 0.95, 0.73][variant]
    // High diagonal, outside sweep and rising cut. Open the elbow on
    // the backswing and converge on the original grip at impact.
    r.p[0] -= 0.047 * load
    r.p[1] += [0.085, 0.022, -0.045][variant] * load
    r.p[2] += [0.014, 0.071, 0.038][variant] * load
    r.r[0] += [0.16, -0.12, -0.17][variant] * load
    r.r[1] += [-0.08, 0.045, 0.09][variant] * load
    if (held) {
      const spring = Math.sin(Math.PI * recover)
      r.r[0] = mix(
        r.r[0],
        mix([-0.186, -0.778, -0.57][variant], -0.54 + 0.39 * ready, recover) + 0.28 * spring,
        held,
      )
      r.r[1] = mix(r.r[1], mix([0.65, 1.22, 0.83][variant], 0.075, recover), held)
      r.r[2] = mix(r.r[2], mix(0.22, -0.105, recover), held)
      r.p[0] = mix(r.p[0], mix(0.209, 0.236 + 0.034 * ready, recover) - 0.048 * spring, held)
      r.p[2] = mix(r.p[2], mix(0.478, 0.332 + 0.036 * ready, recover), held)
      r.p[1] = mix(
        r.p[1],
        mix([0.422, 0.287, 0.413][variant], 0.094 + raise, recover) + sway - 0.097 * spring,
        held,
      )
    }
    r.p[0] += 0.039 * watch
    r.p[1] += 0.038 * balance
    r.p[2] += 0.015 * watch
    r.r[0] += 0.126 * balance
    r.r[1] += 0.105 * watch
    const l = socket(
      0.327 + 0.054 * ready - 0.07 * action - 0.096 * guard - 0.033 * watch - 0.056 * rock * (1 - ready),
      0.173 + 0.121 * ready + 0.062 * guard - 0.053 * action + sway - 0.024 * balance + 0.333 * high,
      -0.244 - 0.093 * high - 0.128 * action + 0.072 * guard - 0.03 * rock,
      0.244 * guard - 0.114 * action - 0.08 + 0.198 * high,
      -0.11 * action + 0.055 * rock,
      -0.074 - 0.293 * action + 0.32 * guard + 0.112 * balance,
    )
    return {
      ...common,
      right: r,
      left: l,
      shift:
        (dx - 0.061 * load * planted + 0.024 * brake) * (1 - 0.41 * close) -
        0.127 * close -
        0.023 * rebound +
        0.018 * watch,
      sink:
        dy - 0.046 * ready - 0.039 * guard + 0.012 * balance - planted * (0.042 * load + 0.025 * brake),
      sway: common.sway + 0.048 * rx + 0.028 * action + 0.026 * (load - brake),
      roll: rx * 0.85 + 0.047 * guard,
      lean: (pitch - 0.095 * shoulder - 0.045 * load) * (1 - 0.33 * close) + 0.084 * rebound,
      hipYaw: -0.102 * ready + twist * 0.284 + 0.18 * drive - 0.105 * load,
      turn:
        -0.212 * ready +
        twist * 0.735 -
        0.158 * rebound +
        0.092 * watch +
        0.042 * guard +
        0.18 * (shoulder - drive) -
        0.13 * load,
      lift: action * 0.052,
      foot: drive * planted * 1.28,
      elbow: clamp(0.46 * ready + action * 0.5 + 0.152 * rebound, 0, 1),
    }
  }
  // A single rigid transform drives both sockets and the entire prop.
  // Changes in available space alter the pose, never the bind points.
  const toLine = (1 - (1 - ready) * (1 - braced) * (1 - action)) * (1 - collapse)
  const ride = mounted ? 1 : 0,
    reach = charge ? 0.154 * action : px * (1 - tight * (mounted ? 0.54 : 0.22))
  const tilt = mix(mounted ? 0.93 : 1.105, mounted ? -0.218 : 0.04, toLine)
  let elevation = tilt + arc * 0.36 + 0.027 * stride + 0.011 * breath + 0.034 * balance
  const angle = (mounted ? 0.018 : -0.055) + tight * (mounted ? 0.18 : 0.274) + 0.093 * rebound
  elevation += tight * (mounted ? 0.034 : 0.135) + 0.086 * rebound
  if (mounted) elevation += (0.207 * aimHigh - 0.042) * action
  const rot = elevation - Math.PI / 2
  const r = socket(
    (mounted ? 0.168 : -0.183) + reach + 0.028 * stride * (1 - toLine) - 0.031 * rebound + 0.023 * watch,
    (mounted ? 0.199 : 0.176) +
      py * (charge ? 0.53 : mounted ? 1 : 0.61) +
      0.018 * rock +
      0.01 * breath +
      0.025 * tight -
      0.038 * rebound,
    (mounted ? 0.372 : 0.282) + pz + 0.036 * tight + 0.031 * rebound,
    rot,
    0,
    -angle,
  )
  const l = mounted
    ? socket(0.35 - 0.03 * rock, 0.194 + 0.017 * rock, -0.164)
    : socket(...handOnShaft(...r.p, rot, -angle, offhandSocket), rot, 0, -angle)
  const saddle = ride
  const stance = (0.55 + 0.45 * toLine) * (1 - ride)
  const body = {
    ...common,
    right: r,
    left: l,
    shift: dx * (1 - 0.56 * tight) - 0.04 * tight - 0.037 * rebound,
    sink: dy * (1 - 0.17 * braced) - 0.044 * toLine * (1 - saddle),
    sway: common.sway + 0.024 * action,
    roll: rx * 0.6 + 0.082 * action * saddle,
    lean: (charge ? -0.12 * action : pitch) * (1 - 0.43 * tight) + 0.095 * rebound,
    hipYaw: mounted ? 0 : -0.192 * stance + twist * 0.138,
    turn:
      (mounted ? -0.112 : -0.44 * stance) +
      (charge ? 0.16 * action : twist * (mounted ? 0.62 : 0.47)) -
      0.19 * tight * (1 - saddle) -
      rebound * 0.12,
    lift: 0.017 * action,
    foot: (1 - ride) * settled * 0.5 * action,
    elbow: 0.094 + action * 0.32 + 0.23 * ride,
  }
  return mounted && u.level !== undefined ? cavalryPose(u, pose, s, body) : body
}
