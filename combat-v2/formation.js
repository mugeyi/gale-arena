import { settings } from './settings.js'
import { fronts, impact } from '../conditions.js'
import { dist, wrap } from './space.js'
import { bowInHand, changing } from '../cavalry.js'

// Observe the same published roots and velocities on both teams, before
// move(). Keep explicit marches, transit, committed attacks and withdrawals.
export function readyLine(b, live) {
  const horses = live.filter((w) => w.mounted && Math.hypot(w.vx, w.vz) >= 3.5)
  for (const u of live) {
    if (u.k !== 1) continue
    const old = u.watch
    delete u.watch
    if (
      !horses.length ||
      !u.cmd ||
      u.cmd.transit ||
      !['attack', 'hold'].includes(u.cmd.mode) ||
      u.wind ||
      u.ready > b.tick + 12
    )
      continue
    let threat,
      eta = Infinity
    const c = u.sign * Math.cos(u.before),
      s = u.sign * Math.sin(u.before)
    for (const v of horses) {
      if (v.team === u.team || Math.abs(v.x - u.x) > 12 || Math.abs(v.z - u.z) > 12) continue
      const d = dist(u, v)
      if (d > 12 || d < 2 || !fronts(u, v, u.before)) continue
      const speed = impact(v, u)
      if (speed < 3.5) continue
      const dt = Math.max(0, (d - 3) / speed)
      if (dt > 1.5 || dt >= eta) continue
      const dx = v.x - u.x + dt * v.vx,
        dz = v.z - u.z + dt * v.vz
      const side = dz * c - dx * s
      if (Math.abs(side) > 1.52 || dx * c + dz * s < 1.5) continue
      const angle = Math.atan2(side, Math.max(2.8, dx * c + dz * s))
      const latched = old?.id === v.id
      if (!latched && d < 4.9) continue
      const axis = latched ? old.axis : wrap(u.before + Math.max(-0.34, Math.min(0.34, angle)))
      threat = { id: v.id, axis, from: latched ? old.from : b.tick }
      eta = dt
    }
    if (!threat) continue
    const partner = live.some((w) => {
      if (
        w === u ||
        w.team !== u.team ||
        w.k !== 1 ||
        w.cmd?.transit ||
        !['hold', 'attack'].includes(w.cmd?.mode)
      )
        return false
      const x = w.x - u.x,
        z = w.z - u.z
      return (
        x * x + z * z <= 2.8 ** 2 &&
        Math.abs(x * c + z * s) < 0.88 &&
        Math.cos(w.before - u.before) > 0.89
      )
    })
    if (!partner) continue
    u.watch = threat
    if (threat.from === b.tick)
      b.notes.push({ tick: b.tick, id: u.id, target: threat.id, code: 'watch', balance: true })
  }
}
export function pairReady(u, live) {
  if (!u.watch || Math.hypot(u.vx, u.vz) > 0.85) return false
  const c = Math.cos(u.a),
    s = Math.sin(u.a)
  return live.some(
    (w) =>
      w !== u &&
      w.k === 1 &&
      w.team === u.team &&
      !w.cmd?.transit &&
      ['hold', 'attack'].includes(w.cmd?.mode) &&
      Math.hypot(w.vx, w.vz) <= 0.85 &&
      dist(u, w) <= 2.8 &&
      Math.abs((w.x - u.x) * c + (w.z - u.z) * s) < 0.82 &&
      Math.cos(w.a - u.a) > 0.89,
  )
}
export function retain(b, u) {
  if (!u.watch || u.setTicks < 1) return
  const v = b.units[u.watch.id]
  if (!v?.hp || !v.mounted) return
  // Only a pre-committed yaw. No turn toward the horse inside 4.9 m.
  if (u.cover?.id === v.id) return
  const d = dist(u, v)
  if (d < 4.9) return
  const dt = Math.max(0, (d - 3) / Math.max(3.5, impact(v, u)))
  const side =
    u.sign * ((v.z + v.vz * dt - u.z) * Math.cos(u.a) - (v.x + v.vx * dt - u.x) * Math.sin(u.a))
  u.cover = { id: v.id, yaw: Math.max(-0.2, Math.min(0.2, (side - 0.05) / 2.2)), d }
}

// One bounded lateral correction in recovery after an actual obstruction.
// Reject a step when the destination overlaps an occupied footprint. Never
// move a neighbour, the intended target, or a weapon under commitment.
export function adjust(b, u, live) {
  const old = u.blockedBy
  if (
    !old ||
    u.wind ||
    u.k > 1 ||
    u.watch ||
    u.cmd?.mode !== 'attack' ||
    u.cmd.transit ||
    u.ready <= b.tick ||
    u.speed > 1.25 ||
    !u.hp
  )
    return
  const v = b.units[old.to],
    w = b.units[old.id]
  if (!v?.hp || !w?.hp || dist(u, v) > (u.k ? 2.9 : 1.77)) return
  const d = dist(u, v) || 1,
    dx = (v.x - u.x) / d,
    dz = (v.z - u.z) / d
  if (old.slide == null) {
    const cross = (w.z - u.z) * dx - (w.x - u.x) * dz
    old.slide = Math.abs(cross) < 0.04 ? (u.k === 1 ? 1 : u.idx % 2 ? 1 : -1) : Math.sign(-cross)
    old.untilStep = b.tick + (u.k === 1 ? 10 : 7)
  }
  if (b.tick >= old.untilStep) return
  if (u.k === 1 && Math.abs((w.z - u.z) * dx - (w.x - u.x) * dz) > 0.52) return
  const x = -dz * old.slide * 0.042,
    z = dx * old.slide * 0.042
  for (const a of live) {
    if (a === u) continue
    const rx = a.x - u.x,
      rz = a.z - u.z
    if (Math.abs(rx) > 2 || Math.abs(rz) > 2 || rx * x + rz * z <= 0) continue
    if ((rx - 3 * x) ** 2 + (rz - 3 * z) ** 2 < (a.r + u.r - 0.02) ** 2) return
  }
  u.dx += x
  u.dz += z
  if (!old.stepped)
    b.notes.push({ tick: b.tick, id: u.id, target: v.id, by: w.id, balance: true, code: 'sidestep' })
  old.stepped = true
}

// Keep the first swing and ranged, charge, release and switch timing.
// On an uninterrupted close exchange only shorten recovery after a hit.
export function exchange(b) {
  const speed = settings.formation.pace
  if (speed >= 1) return
  for (const n of b.notes) {
    if (!['land', 'body', 'shield'].includes(n.code) || n.mode === 'charge' || n.mode === 'shoot')
      continue
    const u = b.units[n.id],
      v = b.units[n.target]
    if (!u.hp || !v.hp || u.fall === b.tick || u.charge || changing(u) || bowInHand(u)) continue
    const next = Math.max(n.end + 15, n.start + Math.round((u.ready - n.start) * speed))
    if (next >= u.ready) continue
    b.notes.push({
      tick: b.tick,
      id: u.id,
      target: v.id,
      balance: true,
      code: 'exchange',
      was: u.ready,
      ready: next,
    })
    u.ready = next
  }
}
