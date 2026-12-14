import { equipped, blade, isMounted } from './cavalry.js'
// Geometry is evaluated in team-relative coordinates, using only public poses.
const dot = (u, x, z) => u.sign * (x * Math.cos(u.a) + z * Math.sin(u.a))
export const actual = (u) => Math.hypot(u.vx, u.vz)
export function formed(u, live) {
  if (u.k !== 1 || actual(u) > 1.15) return false
  let neighbours = 0
  for (const v of live) {
    if (v === u || v.team !== u.team || v.k !== 1 || actual(v) > 1.15 || Math.cos(v.a - u.a) < 0.91)
      continue
    const x = v.x - u.x,
      z = v.z - u.z
    if (x * x + z * z > 2.8 ** 2 || Math.abs(dot(u, x, z)) > 0.74) continue
    if (++neighbours >= 2) return true
  }
  return false
}
export function lane(u, live) {
  const x = Math.cos(u.a) * u.sign,
    z = Math.sin(u.a) * u.sign
  let free = Math.min(40, (72 * Math.sign(x) - u.x) / (x || 1e-9), z ? (48 * Math.sign(z) - u.z) / z : 40)
  for (const v of live) {
    if (v === u) continue
    const dx = v.x - u.x,
      dz = v.z - u.z,
      along = x * dx + z * dz
    if (along <= 0) continue
    // Estimate the stop point along the current heading including the forward
    // overhang. A rider approaching the rear of a horse has no extra pad there.
    const nose = u.fast ? 1 : v.fast ? Math.max(0, -v.sign * (x * Math.cos(v.a) + z * Math.sin(v.a))) : 0
    const diameter = u.r + v.r + 0.3 * nose * nose
    if (Math.abs(z * dx - x * dz) < diameter) free = Math.min(free, along - diameter)
  }
  return Math.max(0, free)
}
export function impact(u, v) {
  const x = v.x - u.x,
    z = v.z - u.z,
    d = Math.max(0.001, Math.hypot(x, z))
  const alignment = Math.max(0, dot(u, x, z) / d)
  return Math.min(u.speed, Math.max(0, (u.vx * x + u.vz * z) / d)) * alignment
}
export function fronts(v, u, a = v.a) {
  return dot({ sign: v.sign, a }, u.x - v.x, u.z - v.z) > 0.81 * Math.hypot(v.x - u.x, v.z - u.z)
}
export const armor = [0.2, 0.08, 0, 0.12, 0.04, 0.32]
// Only low forward contact speed AND short spacing reduce an ordinary mounted strike.
export function compression(d, speed) {
  return Math.round(9 * Math.min(1, Math.max(0, (2 - d) / 0.8)) * Math.max(0, 1 - speed / 3.5))
}
export function nearestPenalty(u, live) {
  if (u.k !== 3 || u.fall) return 0
  let target,
    d = 2
  for (const v of live) {
    if (v.team === u.team || !v.hp) continue
    const dist = Math.hypot(v.x - u.x, v.z - u.z)
    if (dist < d) {
      target = v
      d = dist
    }
  }
  return target && !(target.braced && fronts(target, u)) ? compression(d, impact(u, target)) : 0
}
export function melee(u, v, d, tight = true) {
  if (equipped(u)) return ['cut', blade(u)[3]]
  if (u.k === 3 && u.fall) {
    const room = Math.min(1, Math.max(0, (d - 1.05) / 1.05))
    return ['strike', Math.round(10 + 12 * room)]
  }
  if (u.k === 3) {
    const speed = impact(u, v)
    const stopped = v.braced && fronts(v, u)
    const bonus =
      u.charge && !stopped ? Math.round(40 * Math.min(1, Math.max(0, (speed - 3.5) / 2.85))) : 0
    const penalty = tight && !stopped && !bonus ? compression(d, speed) : 0
    if (penalty) return ['strike', 23 - penalty, penalty]
    return [stopped ? 'checked' : bonus ? 'charge' : 'strike', (stopped ? 12 : 23) + bonus]
  }
  if (u.k === 1) {
    const room = Math.min(1, Math.max(0, (d - 1.05) / 1.05))
    const line = u.braced && fronts(u, v)
    return [line ? 'brace' : 'strike', Math.round((10 + 16 * room) * (line ? 1.22 : 0.94))]
  }
  return ['strike', u.k === 5 ? 31 : 25]
}
export function shotPoint(u, v, seconds, r1, r2) {
  const dx = v.x - u.x,
    dz = v.z - u.z,
    d = Math.max(0.01, Math.hypot(dx, dz))
  const x = dx / d,
    z = dz / d
  const cross = Math.abs(v.vz * x - v.vx * z)
  const wobble = u.k === 4 && isMounted(u) ? 1.18 + actual(u) * 0.19 : 1
  const spread = (0.13 + 0.00245 * d * d + 0.14 * cross * seconds) * wobble
  const lead = seconds * 0.94
  // Longitudinal motion is easier to predict than crossing motion.
  const slip = (v.vz * x - v.vx * z) * seconds * 0.13
  return [
    v.x + v.vx * lead + u.sign * r1 * spread + z * slip,
    v.z + v.vz * lead + u.sign * r2 * spread - x * slip,
  ]
}
export function silhouette(v, a) {
  const dx = a.sx - v.x,
    dz = a.sz - v.z
  const broad = Math.abs(Math.sin(v.a) * dx - Math.cos(v.a) * dz) / Math.max(0.01, Math.hypot(dx, dz))
  return isMounted(v) ? 0.7 + 0.3 * broad : 0.53 + 0.1 * (1 - broad)
}
