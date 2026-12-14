import { ground } from './sim.js'
import { archer, isMounted } from './cavalry.js'
import { Vector3 } from 'three'

// Evaluate once on selection, never turn a player's camera during a fight.
// A rider can hide the handoff even when the selected helmet is visible.
// Check the head, hands and forward reach against both rider and horse.
export const closeArcher = (u) => u.secondary && archer(u)
export const focusHeight = (u) => (closeArcher(u) ? (isMounted(u) ? 1.84 : 1.18) : 1.5)
export function archerOffset(u, units) {
  const riding = isMounted(u)
  const near = []
  const y = ground(u.x, u.z)
  const height = focusHeight(u)
  const cos = u.sign * Math.cos(u.a),
    sin = u.sign * Math.sin(u.a)
  const targets = [
    [0, 0, height + 0.48, 1],
    [0.31, 0.19, height + 0.06, 1.6],
    [0.29, -0.24, height + 0.06, 1.08],
    [0.97, 0.14, height + 0.07, 0.68],
  ]
  function block(v, f, offset, width, top) {
    const x = v.x - u.x + f * v.sign * Math.cos(v.a)
    const z = v.z - u.z + f * v.sign * Math.sin(v.a)
    near.push([x * cos + z * sin, z * cos - x * sin, offset + top, width])
  }
  for (const v of units) {
    if (v.id === u.id || !v.hp || (u.x - v.x) ** 2 + (u.z - v.z) ** 2 > 62) continue
    const base = ground(v.x, v.z) - y
    const horse = isMounted(v)
    block(v, 0, base, horse ? 0.54 : 0.46, horse ? 2.73 : 1.98)
    if (horse) {
      block(v, 0.79, base, 0.41, 1.9)
      block(v, -0.6, base, 0.45, 1.48)
    }
  }
  const busy = near.length >= 10
  const span = riding ? 5.8 : 5.05
  let best = Infinity,
    pick
  for (const elevation of [0.28, 0.47, 0.68, 0.86, 1.06]) {
    const radius = span * Math.cos(elevation),
      lift = span * Math.sin(elevation)
    for (const delta of [1.26, 1.61, 1.93, 1.02, 2.24, 0.77])
      for (const side of [1, -1]) {
        const dx = radius * Math.cos(delta),
          dz = side * radius * Math.sin(delta)
        let score =
          2.5 * Math.abs(elevation - (busy ? 0.68 : 0.38)) +
          1.2 * Math.abs(delta - 1.43) +
          (side < 0 ? 0.55 : 0)
        for (const [ax, az, h, w] of targets) {
          const xx = dx - ax,
            zz = dz - az,
            len = xx * xx + zz * zz
          for (const [x, z, top, width] of near) {
            const d = ((x - ax) * xx + (z - az) * zz) / len
            if (d <= 0 || d >= 1) continue
            const cone = width + 0.19 * (1 - d)
            const gap = Math.abs((z - az) * xx - (x - ax) * zz) / Math.sqrt(len)
            if (gap > cone) continue
            const reach = top + 0.15 - h - (height + lift - h) * d
            if (reach > 0) score += w * (1 - gap / cone) * Math.min(1, reach / 0.6) * 7
          }
        }
        if (score < best) {
          best = score
          pick = new Vector3(cos * dx - sin * dz, lift, sin * dx + cos * dz)
        }
      }
  }
  return pick
}
