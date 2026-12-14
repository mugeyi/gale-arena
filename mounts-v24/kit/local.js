import { straightAcceleration } from './cavalry.js'
// The same snapshot geometry drives the VM and the replay inspector.
export const radius = 7
export const localNames = ['friends', 'hostiles', 'support', 'foot']
export function neighbourhood(u, allies, enemies) {
  let friends = 0,
    hostiles = 0,
    foot = 0,
    support = 200
  for (const v of allies) {
    if (v.id === u.id) continue
    const d = (v.x - u.x) ** 2 + (v.z - u.z) ** 2
    if (d <= radius ** 2) {
      friends++
      if ((v.role ?? v.k) < 2) foot++
    }
    if ((v.role ?? v.k) < 2) support = Math.min(support, d ** 0.5)
  }
  for (const v of enemies) if ((v.x - u.x) ** 2 + (v.z - u.z) ** 2 <= radius ** 2) hostiles++
  return { friends, hostiles, foot, support: Math.round(support * 100) / 100 }
}
export function survey(allies, enemies) {
  const byId = new Map()
  let alert = { x: 0, z: 0, deficit: 0 }
  for (const u of allies) {
    const info = neighbourhood(u, allies, enemies)
    byId.set(u.id, info)
    const deficit = info.hostiles - info.friends - 1
    if (u.role <= 2 && u.x <= 6 && deficit > alert.deficit) alert = { x: u.x, z: u.z, deficit }
  }
  return { byId, alert }
}

// Estimate travel to the edge of a destination disk using current ground velocity.
export function travelTime(u, x, z, r) {
  const dx = x - u.x,
    dz = z - u.z,
    d = Math.hypot(dx, dz),
    left = d - Math.max(0, r)
  if (left <= 0) return 0
  const mounted = u.mounted ?? u.role >= 3,
    acc = u.fast && left > 4 ? straightAcceleration : mounted ? 3.5 : 10,
    top = u.top
  const v = Math.max(0, Math.min(top, (dx * u.vx + dz * u.vz) / d))
  const delta = Math.atan2(dz, dx) - (u.face * Math.PI) / 180
  const turn =
    Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) / (mounted ? 3.6 - 0.31 * u.speed : 5.8)
  const ramp = (top * top - v * v) / (2 * acc)
  const run =
    left < ramp ? (Math.sqrt(v * v + 2 * acc * left) - v) / acc : (top - v) / acc + (left - ramp) / top
  return turn + run + (u.recover ?? 0) / 20
}

// Largest continuous lateral row of visible shields in the observing team's coordinates.
export function shieldLine(enemies) {
  const shields = enemies.filter((v) => v.role === 0).sort((a, b) => a.z - b.z || a.x - b.x)
  let best = { size: 0, x: 0, z: 0, width: 0, ahead: 0 }
  for (let i = 0; i < shields.length; i++) {
    const a = shields[i]
    let lo = a.x,
      hi = a.x,
      sx = 0,
      sz = 0
    for (let j = i; j < shields.length; j++) {
      const v = shields[j]
      lo = Math.min(lo, v.x)
      hi = Math.max(hi, v.x)
      if (hi - lo > 2 || (j > i && v.z - shields[j - 1].z > 2.3)) break
      sx += v.x
      sz += v.z
      const n = j - i + 1
      if (n > best.size || (n === best.size && sx / n < best.x))
        best = { size: n, x: sx / n, z: sz / n, width: v.z - a.z, ahead: 0 }
    }
  }
  if (best.size)
    best.ahead = enemies.filter(
      (v) => (v.role === 3 || v.role === 4) && !v.unhorsed && v.x < best.x - 6,
    ).length
  for (const k of ['x', 'z', 'width']) best[k] = Math.round(best[k] * 1e5) / 1e5 || 0
  return best
}
