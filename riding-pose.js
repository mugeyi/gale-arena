// A rider's equipment is drawn from a single local rig in pelvis coordinates.
// A slot has exactly one owner (hand or saddle), including at fractional ticks.
import { ease } from './motion.js'
const mix = (a, b, w) => a + (b - a) * w
const socket = (x, y, z, angle, rx = 0, ry = 0) => ({ p: [x, y, z], r: [angle, rx, ry] })
const blend = (a, b, w) => ({
  p: a.p.map((v, i) => mix(v, b.p[i], w)),
  r: a.r.map((v, i) => mix(v, b.r[i], w)),
})
export const saddleRest = socket(-0.216, 0.117, 0.458, 0.83, 0.046, 0.057)
const infantryRest = socket(-0.228, 0.218, 0.219, 0.47, 0.016, 0.018)
export function poleRest(u, air) {
  if (!u.fall) return saddleRest
  if (!air) return infantryRest
  const stowed = blend(saddleRest, infantryRest, 1 - air.seat)
  // The carrier pivots as the hips fold. Counter the bend before the
  // ground constraint so the stored end never flips through vertical.
  stowed.r[0] -= 0.93 * air.bend
  return stowed
}
export const beltRest = socket(-0.124, 0.048, 0.493, 2.09)
const free = socket(0.466, 0.386, 0.52, 2.09)
export function drawPosition(u, t) {
  const c = u.change
  if (!c) return u.kit ?? 0
  const x = Math.min(1, Math.max(0, (Math.min(t, c.cancel ?? t) - c.start) / (c.end - c.start)))
  const q = c.to ? x : 1 - x
  return c.cancel && u.fall === c.cancel ? mix(q, u.kit, ease((t - c.cancel) / 11)) : q
}
// Weighted body rotation precedes the wrist on each of two mounted arcs.
export function sabre(u, s) {
  const { age, variantTick, breath, phase, power, blocked, collapse } = s
  const active =
    u.kit === 1 &&
    (!u.change?.cancel || !!u.up) &&
    variantTick > (u.change?.cancel ?? u.change?.end ?? -99)
  const life = active ? (1 - collapse) * (s.air ? s.cancelWeight : 1) : 0
  const high = (u.idx + Math.floor(variantTick / 38)) & 1
  const wind = ease((age + 6) / 2.5) * (1 - ease((age + 3.8) / 3.6)) * life
  const strike = ease((age + 3.92) / 4.02) * (1 - ease((age - 0.1) / (blocked ? 3.2 : 4.75))) * life
  const through = ease((age - 0.1) / 3.35) * (1 - ease((age - 3.3) / 7.6)) * life
  const hit = blocked ? through : 0
  const twist = 0.05 * power * Math.sin(phase - 0.95)
  const hand = socket(
    0.236 + twist - 0.161 * wind + 0.268 * strike + 0.078 * through - 0.1 * hit,
    0.21 +
      0.018 * breath +
      0.025 * power * Math.cos(phase) +
      (high ? 0.38 : 0.23) * wind -
      0.15 * strike -
      0.095 * through +
      0.19 * hit,
    0.406 + 0.181 * wind + 0.084 * strike + (high ? -0.108 : 0.018) * through + 0.118 * hit,
    -0.64 + (high ? 0.66 : 0.43) * wind - 1.37 * strike - 1.65 * through + 1.12 * hit,
    0.17 + 0.27 * wind - 0.06 * strike - (high ? 0.31 : 0.65) * through + 0.46 * hit,
    0.08 - 0.35 * wind + 0.29 * strike + 0.46 * through - 0.41 * hit,
  )
  if (u.fall) {
    // A sword stroke from standing height has a shallower finish.
    const amount = s.air ? 1 - s.air.seat : 1
    hand.p[1] += amount * (0.161 * strike + 0.119 * through + 0.016)
    hand.r[0] += amount * (0.364 * strike + 0.282 * through - 0.32 * hit)
    hand.p[2] -= 0.06 * amount
  }
  const activeWeight = Math.min(1, wind + strike + through)
  return {
    hand,
    activeWeight,
    lean: 0.1 * wind - 0.27 * strike - 0.11 * through + 0.11 * hit,
    turn: -0.26 * wind + 0.36 * strike + 0.5 * through - 0.41 * hit,
    roll: -0.05 * wind + 0.17 * strike + 0.1 * through,
    shift: -0.03 * wind + 0.067 * strike - 0.035 * hit,
    lift: 0.05 * wind - 0.04 * strike,
    sink: -0.04 * strike + 0.02 * wind,
  }
}
export function cavalryPose(u, pose, s, base) {
  const { gap, phase, power, breath, age, collapse, guard, bend } = s
  const time = u.dead ? Math.min(s.t, u.dead) : s.t
  const portion = drawPosition(u, time)
  const lift = ease((u.prevLevel + (u.level - u.prevLevel) * s.f) / 11) * (1 - collapse)
  const rock = power * Math.sin(phase),
    bank = Math.max(-1, Math.min(1, bend * 14))
  const seat = power * Math.sin(phase * 2 - 0.32)
  const tight = base.tight
  const shock = u.charge
    ? ease((age + 2) / 2) * (1 - ease(age / 6)) * (1 - collapse) * (s.air ? s.cancelWeight : 1)
    : 0
  const aligned = lift
  const reach = ease((8.4 - gap) / 5.7)
  // A sustained high gait settles the prop before short-range motion begins.
  // Small counter-movements damp saddle pitch. A blocked impact leaves the
  // same hand socket, then blends toward the ordinary crowded pose.
  const line = socket(
    0.154 + 0.014 * rock + 0.044 * shock - 0.029 * base.rebound,
    0.198 - 0.019 * seat - 0.035 * reach + 0.008 * breath,
    0.406 + 0.009 * rock + 0.027 * tight,
    -Math.PI / 2 + 0.017 - 0.015 * rock - 0.009 * seat - 0.124 * reach + 0.045 * base.rebound,
    0,
    -0.011 - 0.043 * tight,
  )
  let right = blend(base.right, line, aligned)
  const blade = sabre(u, s)
  const walk = u.fall ? (s.air ? 1 - s.air.seat : 1) : 0
  if (walk) {
    right.p[0] -= 0.155 * walk
    right.p[2] -= 0.071 * walk
    right.r[0] += (0.204 + 0.084 * base.weight) * walk
  }
  const action = ease((portion - 0.73) / 0.27)
  const rack = ease(portion / 0.42)
  const transfer = ease((portion - 0.42) / 0.1)
  const draw = ease((portion - 0.52) / 0.21)
  const passing = portion > 0 && portion < 1
  const phaseA = Math.sin(Math.PI * rack)
  const phaseB = Math.sin(Math.PI * action)
  if (portion > 0) {
    right = blend(right, poleRest(u, s.air), rack)
    right.p[1] += 0.146 * phaseA
    right.p[2] += 0.094 * phaseA
    right = blend(right, beltRest, transfer)
    right = blend(right, free, draw)
    right = blend(right, blade.hand, action)
    right.p[1] += 0.107 * phaseB
    right.p[2] += 0.108 * phaseB
  }
  const swordPose = portion >= 0.52
  const primaryGrip = portion <= 0.42
  const secondaryBody = ease((portion - 0.4) / 0.6)
  const twist = Math.sin(Math.PI * transfer)
  const shield = u.buckler
    ? socket(
        0.32 + 0.05 * base.ready + 0.035 * lift - 0.046 * guard - 0.02 * rock,
        0.184 + 0.022 * rock + 0.089 * base.ready + 0.049 * guard - 0.031 * lift,
        -0.408 - 0.032 * lift - 0.028 * phaseA + 0.023 * guard,
        0.039 + 0.097 * guard - 0.073 * lift + 0.036 * rock,
        0.045 * rock + 0.045 * bank - 0.128 * guard,
        0.7 + 0.19 * lift - 0.28 * base.ready + 0.153 * guard,
      )
    : base.left
  return {
    ...base,
    right,
    left: shield,
    primaryGrip,
    swordPose,
    passing,
    aligned,
    foot:
      walk *
      (1 - power) *
      (0.62 * base.weight * (1 - secondaryBody) + blade.activeWeight * secondaryBody),
    ready: Math.max(base.ready, walk * 0.63),
    // Fade contact constraints before leaving the hand, and restore them only
    // after the free hand has finished travelling between the saddle slots.
    contactBlend: 1 - ease(portion / 0.21) + ease((portion - 0.855) / 0.145),
    weight: passing ? 0 : mix(base.weight, blade.activeWeight, secondaryBody),
    elbow: 0.28 + 0.19 * phaseA + 0.18 * twist + 0.39 * action * blade.activeWeight,
    lean:
      mix(
        mix(base.lean, -0.035 - 0.043 * shock + 0.092 * base.rebound, aligned),
        blade.lean,
        secondaryBody,
      ) +
      0.032 * phaseA,
    shift: mix(
      mix(base.shift, 0.017 + 0.032 * shock - 0.024 * base.rebound, aligned),
      blade.shift,
      secondaryBody,
    ),
    sink: mix(mix(base.sink, -0.019 * shock, aligned), blade.sink, secondaryBody),
    roll: mix(mix(base.roll, 0.021 * shock, aligned), blade.roll, secondaryBody) + 0.059 * phaseA,
    lift: mix(base.lift * (1 - aligned), blade.lift, secondaryBody),
    turn:
      mix(mix(base.turn, -0.117 + 0.052 * shock, aligned), blade.turn, secondaryBody) -
      0.171 * phaseA -
      0.155 * twist +
      0.101 * phaseB,
  }
}
