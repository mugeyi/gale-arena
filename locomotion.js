// Fixed-step visual samples only. Replaying a checkpoint never depends on
// how often a camera has rendered the unit.
const history = new WeakMap()
const tau = Math.PI * 2
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const mix = (a, b, t) => a + (b - a) * t
const sat = (x) => Math.max(0, Math.min(1, x))
const smooth = (x) => {
  x = sat(x)
  return x * x * (3 - 2 * x)
}
const sides = [-1, 1]
function placement(x, z, yaw, side, ahead, lateral, width) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const out = side * width + lateral
  return {
    x: x + c * ahead - s * out,
    z: z + s * ahead + c * out,
    yaw: yaw + side * 0.084,
    lift: 0,
    roll: 0,
  }
}
function neutral(u) {
  const a = (u.pa ?? u.a) + (u.team ? Math.PI : 0)
  return {
    x: u.px ?? u.x,
    z: u.pz ?? u.z,
    yaw: a,
    phase: (u.id * 0.3677) % 1,
    pace: 0,
    run: 0,
    turn: 0,
    feet: sides.map((side) => placement(u.px ?? u.x, u.pz ?? u.z, a, side, 0.1 * side, 0, 0.131)),
  }
}
export function recordMarch(u, tick) {
  const old = history.get(u)
  if (old?.tick === tick) return
  const prev = old?.b ?? neutral(u)
  const yaw = u.a + (u.team ? Math.PI : 0),
    angle = wrap(yaw - prev.yaw)
  const dx = u.x - prev.x,
    dz = u.z - prev.z
  const speed = Math.hypot(dx, dz) * 20
  const turn = mix(prev.turn, angle, 0.48)
  const pace = mix(prev.pace, speed, 0.49)
  const run = smooth((pace - 1.52) / 0.94)
  const move = smooth((pace - 0.021) / 0.56)
  const rotating = smooth((Math.abs(turn) - 0.009) / 0.137)
  const stride = mix(0.68, 1.43, smooth(pace / 2.6))
  const hz = Math.min(2.34, Math.max(speed / stride, Math.abs(angle) * 9.7, 0.8 * move))
  const cycle = prev.phase + hz / 20
  const duty = 0.622 - 0.218 * run
  const forward = (dx * Math.cos(yaw) + dz * Math.sin(yaw)) * 20
  const lateral = (dz * Math.cos(yaw) - dx * Math.sin(yaw)) * 20
  const feet = sides.map((side, j) => {
    const last = prev.feet[j]
    const phase = (cycle + (j ? 0 : 0.5)) % 1
    const width = 0.128 - 0.029 * run + 0.028 * rotating
    const remaining = phase < duty ? -phase : 1 - phase
    const travel = Math.min(0.46, (pace * (duty * 0.45 + remaining)) / Math.max(hz, 0.35))
    const aim = yaw + turn * Math.min(2, 1 + remaining * 3)
    const goal = placement(
      u.x,
      u.z,
      aim,
      side,
      (travel * forward) / Math.max(0.1, speed),
      Math.max(-0.08, Math.min(0.08, (travel * lateral) / Math.max(0.1, speed))),
      width,
    )
    // Turn the leading toe into a lateral step without crossing the trailing leg.
    goal.yaw += Math.min(0.39, Math.max(-0.39, lateral * 0.19)) * Math.max(0, Math.sign(lateral * side))
    const strength = Math.max(move, rotating)
    if (strength < 0.025) {
      // Finish the outstanding step before settling into the planted guard.
      const target = placement(u.x, u.z, yaw, side, 0.105 * side, 0, 0.128)
      if (last.lift < 0.001 && Math.hypot(last.x - target.x, last.z - target.z) < 0.015) return last
      return {
        x: mix(last.x, target.x, 0.32),
        z: mix(last.z, target.z, 0.32),
        yaw: last.yaw + wrap(target.yaw - last.yaw) * 0.34,
        lift: last.lift * 0.52,
        roll: last.roll * 0.54,
      }
    }
    if (phase < duty) {
      // Never drag the planted pivot with the root. Roll to toe-off around it.
      const origin = last.origin ? goal : last
      if (last.origin) {
        const d = Math.hypot(goal.x - last.x, goal.z - last.z)
        const w = Math.min(1, 0.085 / Math.max(0.001, d))
        goal.x = mix(last.x, goal.x, w)
        goal.z = mix(last.z, goal.z, w)
        goal.yaw = last.yaw + wrap(goal.yaw - last.yaw) * w
      }
      const heel = smooth((phase / duty - 0.72) / 0.28)
      const toe = smooth(1 - phase / duty / 0.18)
      const roll = (0.145 * toe - (0.32 + 0.18 * run) * heel) * move
      return { x: origin.x, z: origin.z, yaw: origin.yaw, lift: 0, roll }
    }
    const t = (phase - duty) / (1 - duty),
      origin = last.origin ?? last
    const amount = smooth(t)
    const arc = Math.sin(Math.PI * t)
    const raise = (0.082 + 0.126 * run) * move + 0.053 * rotating * (1 - move)
    return {
      origin,
      x: mix(origin.x, goal.x, amount) - Math.sin(yaw) * side * 0.024 * arc,
      z: mix(origin.z, goal.z, amount) + Math.cos(yaw) * side * 0.024 * arc,
      yaw: origin.yaw + wrap(goal.yaw - origin.yaw) * amount,
      lift: raise * arc * (1 + 0.31 * Math.cos(Math.PI * t)),
      roll: mix(-0.32 - 0.18 * run, 0.145, smooth((t - 0.28) / 0.62)) * move - 0.21 * arc * move,
    }
  })
  history.set(u, { tick, a: prev, b: { x: u.x, z: u.z, yaw, phase: cycle, pace, run, turn, feet } })
}
export function copyMarch(from, to) {
  const old = history.get(from)
  if (old) history.set(to, old)
}
export function marchAt(u, tick, f) {
  const state = history.get(u)
  if (state?.tick !== tick) return null
  const { a, b } = state
  const q = mix(a.phase, b.phase, f) * tau
  const speed = mix(a.pace, b.pace, f),
    run = mix(a.run, b.run, f),
    turn = mix(a.turn, b.turn, f)
  const weight = smooth((speed - 0.03) / 0.53),
    rotate = smooth((Math.abs(turn) - 0.008) / 0.14)
  const active = Math.max(weight, rotate)
  const support = Math.sin(q - 0.12)
  const bob = mix(-0.041 - 0.026 * Math.cos(2 * q - 0.53), -0.052 + 0.052 * Math.cos(2 * q + 0.54), run)
  return {
    phase: q,
    active,
    run,
    turn,
    weight,
    rotate,
    drop: bob * active,
    sway: (0.036 - 0.017 * run) * support * active,
    yaw: -0.105 * Math.cos(q - 0.24) * weight + 0.48 * turn,
    lean: -0.057 * weight - 0.107 * run - 0.037 * Math.max(-1, Math.min(1, b.pace - a.pace)),
    bank: 0.034 * support * weight - 0.45 * turn,
    feet: a.feet.map((v, i) => {
      const w = b.feet[i]
      return {
        x: mix(v.x, w.x, f),
        z: mix(v.z, w.z, f),
        lift: mix(v.lift, w.lift, f),
        yaw: v.yaw + wrap(w.yaw - v.yaw) * f,
        roll: mix(v.roll, w.roll, f),
      }
    }),
  }
}

// The horse and rider share a stride phase. Pelvis follows saddle, while
// flexion in knees and spine lets the chest lag the upward impulse.
export function riderMotion(actor, speed, bend) {
  const a = actor.actions
  let rise = 0,
    drive = 0,
    tilt = 0
  for (const [name, action] of Object.entries(a)) {
    if (!action.isScheduled()) continue
    const p = tau * action.time,
      w = action.getEffectiveWeight()
    const trot = name === 'Trot',
      walk = name === 'Walk',
      idle = name === 'Idle'
    const amp = idle ? 0 : walk ? 0.012 : trot ? 0.055 : name === 'Canter' ? 0.044 : 0.067
    const beat = (walk || trot ? 2 : 1) * p
    rise += w * amp * (0.58 + 0.42 * Math.cos(beat - 0.84))
    drive += w * amp * Math.sin(beat - 0.42)
    tilt += w * amp * Math.cos(beat - 1.53)
  }
  return { rise, drive, tilt, bank: Math.max(-0.135, Math.min(0.135, bend * speed * 0.23)) }
}
