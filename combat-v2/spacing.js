import { settings } from './settings.js'
import { fronts, impact } from '../conditions.js'
import { ground } from '../terrain.js'
import { silhouette, collision, earlier, dist } from './space.js'
import { segment } from './geometry.js'

// Evaluate an undisplaced centre line, before dispersion or shot indexing.
// Extrapolate at most 0.25 s. Every released arrow still tests moving allies.
export function obstructed(b, u, v, p, ticks) {
  const tx = p.x + (p.vx * 0.94 * ticks) / 20,
    tz = p.z + (p.vz * 0.94 * ticks) / 20
  const length = Math.hypot(tx - u.x, tz - u.z)
  if (length < 1) return null
  const dx = (tx - u.x) / length,
    dz = (tz - u.z) / length
  const y = ground(u.x, u.z) + (u.mounted ? 2.18 : 1.44)
  const dy = ground(tx, tz) + (v.mounted ? 1.96 : v.fall && !v.up ? 0.42 : 1) - y
  const origin = [u.x, y, u.z],
    rise = 0.01225 * ticks * ticks
  const arrow = (f) => {
    const s = 0.72 + (length - 0.72) * f
    const a = [u.x + dx * s, y + dy * f + rise * f * (1 - f), u.z + dz * s]
    return segment(a, a, 0.022, 'arrow')
  }
  let best = null
  for (const w of b.units) {
    if (w === u || u.team !== w.team || !w.hp) continue
    const x = w.x - u.x,
      z = w.z - u.z,
      along = x * dx + z * dz
    if (along < -0.6 || along > length + 2 || Math.abs(x * dz - z * dx) > 3.4) continue
    const dt = Math.min(0.25, (Math.max(0, (along - 0.72) / (length - 0.72)) * ticks) / 20)
    const next = { ...w, x: w.x + w.vx * dt, z: w.z + w.vz * dt }
    const d = (next.x - u.x) * dx + (next.z - u.z) * dz
    if (d < 0 || d > length + 0.7 || Math.abs((next.x - u.x) * dz - (next.z - u.z) * dx) > 1.4) continue
    const hull = silhouette(next, 1),
      t = Math.max(0, (d - 0.72 - 1.4) / (length - 0.72)),
      end = Math.min(1, (d - 0.72 + 1.4) / (length - 0.72))
    for (let i = 0; i < 3; i++) {
      const f = t + (i * (end - t)) / 3,
        step = (end - t) / 3
      const h = collision(arrow(f), arrow(f + step), w, hull, hull, 1, f, step, origin)
      if (h) {
        best = earlier(best, h, u, b.units)
        break
      }
    }
  }
  if (!best) return null
  const retry = Math.min(u.ready, b.tick + (settings.formation?.retry ?? (u.mounted ? 14 : 18)))
  b.notes.push({
    balance: true,
    tick: b.tick,
    id: u.id,
    target: v.id,
    code: 'holdFire',
    by: best.who,
    part: best.part,
    ready: retry,
  })
  u.animEnd = -100
  u.ready = retry
  return best
}

// Check the previous common pose only. The follower sacrifices its own
// charge, never displaces the leader and cannot shoot through a blocker.
export function giveWay(b, u, v, live) {
  const d = dist(u, v) || 1,
    x = (v.x - u.x) / d,
    z = (v.z - u.z) / d
  let blocker,
    first = Infinity
  for (const w of live) {
    if (w === u || !w.mounted || w.team !== u.team) continue
    const dx = w.x - u.x,
      dz = w.z - u.z,
      along = dx * x + dz * z
    const lateral = dx * z - dz * x + (w.vx * z - w.vz * x) * 0.08
    if (along < 0.34 || along > Math.min(3.8, d + 0.2) || Math.abs(lateral) > 0.74) continue
    if (along < first) {
      first = along
      blocker = w
    }
  }
  if (!blocker) return false
  u.dx *= 0.66
  u.dz *= 0.66
  u.speed *= 0.66
  u.run = u.straight = 0
  u.ready = b.tick + 5
  b.notes.push({
    balance: true,
    tick: b.tick,
    id: u.id,
    target: v.id,
    by: blocker.id,
    code: 'yield',
    ready: u.ready,
  })
  return true
}

// Require a stationary pair with actual hold orders, aligned abreast.
// The usual three-person formation is still accepted without this exception.
export function paired(u, live) {
  const steady = (w) =>
    w.k === 1 && w.cmd?.mode === 'hold' && !w.cmd.transit && Math.hypot(w.vx, w.vz) <= 0.75
  if (!steady(u)) return false
  return live.some((w) => {
    if (u === w || u.team !== w.team || !steady(w) || Math.cos(w.a - u.a) < 0.94 || dist(u, w) > 2.35)
      return false
    const x = w.x - u.x,
      z = w.z - u.z
    return Math.abs(x * Math.cos(u.a) + z * Math.sin(u.a)) < 0.58
  })
}

// Select an approaching enemy while it is still outside point range.
// Turn the spear about the back hand once. Never steer inside the sweep.
export function aimWall(u, live) {
  if (!u.setTicks || u.wind || u.cmd?.transit || u.cmd?.mode === 'move') {
    delete u.cover
    return
  }
  const c = u.sign * Math.cos(u.a),
    s = u.sign * Math.sin(u.a)
  let nearest = null
  for (const v of live) {
    if (v.team === u.team || !v.mounted || !fronts(u, v)) continue
    const d = dist(u, v)
    if (d > 10 || impact(v, u) < 3.5) continue
    if (u.cover?.id === v.id) return
    if (d < 5 || (nearest && nearest.d <= d)) continue
    const dt = Math.min(0.75, (d - 3) / Math.max(3.5, impact(v, u)))
    const dz = (v.z + v.vz * dt - u.z) * c - (v.x + v.vx * dt - u.x) * s
    if (Math.abs(dz) > 1.1) continue
    const yaw = Math.max(-0.2, Math.min(0.2, (dz - 0.05) / 2.2))
    nearest = { id: v.id, yaw, d }
  }
  u.cover = nearest
}
export function incline(a, b, yaw) {
  const x = b[0] - a[0],
    z = b[2] - a[2],
    c = Math.cos(yaw),
    s = Math.sin(yaw)
  return [a[0] + x * c - z * s, b[1], a[2] + x * s + z * c]
}
export function pause(b, u, v, ally, n) {
  const prev = u.stalled
  const same = prev && prev.id === ally.id && prev.to === v.id && b.tick - prev.tick <= 165
  u.stalled = { id: ally.id, to: v.id, tick: b.tick }
  return same ? 80 : 38
}
export function aligned(u, v, ally, old) {
  const x = v.x - u.x,
    z = v.z - u.z,
    f = ally.x - u.x,
    g = ally.z - u.z
  const priorX = old.at[0] - old.from[0],
    priorZ = old.at[1] - old.from[1]
  const d = Math.hypot(x, z) || 1
  // A moving column need not be stationary in world coordinates. Reopen
  // as soon as the obstructing file moves aside or the bearing changes.
  return (
    Math.hypot(f - priorX, g - priorZ) < 0.62 &&
    Math.abs(x * (old.mark[1] - old.from[1]) - z * (old.mark[0] - old.from[0])) / d < 0.56
  )
}
