import { settings } from './settings.js'
import { bowInHand } from '../cavalry.js'
import { ground } from '../terrain.js'
import { quant } from './geometry.js'
import { dist, toward, wrap } from './space.js'

const q = (x) => quant(x, 1e7)
function record(b, u, target, code, info) {
  b.notes.push({ tick: b.tick, balance: true, id: u.id, target, code, ...info })
}

// Reservations apply only to the start of a draw. Do not modify the order,
// a score/weak priority, the movement goal, or any already committed shot.
export function allocation(b, live) {
  const targets = new Map()
  const opt = settings.balance
  if (!opt.reserve && !opt.lane) return targets
  const ledger = opt.timed && opt.reserve ? arrivals(b, live) : null
  const count = new Map()
  const add = (id) => count.set(id, (count.get(id) || 0) + 1)
  for (const a of b.arrows) if (!ledger && a.flight) add(a.flight.target)
  for (const u of live) if (!ledger && u.wind && u.field?.mode === 'shoot' && !u.field.done) add(u.aim)
  for (const u of live) {
    const c = u.cmd
    if (!c || c.transit || c.mode !== 'attack' || u.wind || u.ready > b.tick || !bowInHand(u)) continue
    const v = b.units[c.target],
      rule = b.plans[u.team].rules[c.group]
    const range = u.k === 2 ? 21 : 18
    if (
      !v?.hp ||
      !rule ||
      rule.score != null ||
      ['weak', 'nearest'].includes(rule.target) ||
      dist(u, v) > range
    )
      continue
    if (c.ignore && live.some((w) => u.team !== w.team && dist(u, w) < c.ignore)) continue
    const angle = (w) => Math.abs(wrap(toward(u, w) - (u.look ?? u.a)))
    if (angle(v) > 0.42) continue
    const due = (w) =>
      ledger
        ? ledger.full(u, w)
        : opt.reserve && (count.get(w.id) || 0) >= Math.max(2, Math.ceil(w.hp / (w.k === 0 ? 7 : 14)))
    const screened = (w) => opt.lane && u.k === 2 && c.mode === 'attack' && blocked(live, u, w)
    let best = v
    const crowded = due(v),
      blind = screened(v)
    if (crowded || blind) {
      let nearest = Infinity
      for (const w of live) {
        if (w === v || w.team !== v.team || due(w) || angle(w) > 0.39) continue
        if ((!blind || rule.target != null) && (w.k !== v.k || w.mounted !== v.mounted)) continue
        const d = dist(u, w)
        if (d > range || d > dist(u, v) + (blind ? 10 : 2.5) || d >= nearest || screened(w)) continue
        best = w
        nearest = d
      }
    }
    if (best !== v) targets.set(u.id, { v: best, reason: blind ? 'lane' : 'assign' })
    if (ledger) ledger.book(u, best)
    else add(best.id)
  }
  return targets
}
export function select(b, u, target, choices) {
  const choice = choices?.get(u.id),
    v = choice?.v
  if (!v || u.cmd.target !== target.id || Math.abs(wrap(toward(u, v) - (u.look ?? u.a))) >= 0.42)
    return target
  record(b, u, v.id, choice.reason, { from: target.id })
  return v
}

// If a friendly is fighting shoulder-to-shoulder with the intended mark,
// a modest loft cannot clear it. Seek another bearing before drawing.
function blocked(live, u, v) {
  const d = dist(u, v)
  if (d < 4) return false
  const x = (v.x - u.x) / d,
    z = (v.z - u.z) / d
  for (const w of live) {
    if (w === u || w.team !== u.team || (w.fall && !w.up)) continue
    const dx = w.x - u.x,
      dz = w.z - u.z,
      along = dx * x + dz * z
    if (along < 0.6 || along > d - 0.1 || Math.abs(dx * z - dz * x) > (w.mounted ? 0.76 : 0.4)) continue
    if (d - along < 2.45 || w.mounted || along < 1.6) return true
  }
  return false
}

// A small last correction, bounded independently in position and velocity.
// Keep R6's release validation. Never inspect a target's next command.
export function trim(u, v, mark, opt) {
  if (!opt?.track || v === mark) return mark
  const clamp = (x, z, bound) => Math.min(0.65, bound / Math.max(0.00001, Math.hypot(x, z)))
  const a = clamp(v.x - mark.x, v.z - mark.z, 0.18)
  const c = clamp(v.vx - mark.vx, v.vz - mark.vz, 1.5)
  const out = { ...mark }
  for (const key of ['x', 'z', 'vx', 'vz'])
    out[key] = q(mark[key] + (v[key] - mark[key]) * (key.length === 1 ? a : c))
  // A change of velocity since the two-step lock is observable. Limit
  // corrections to transverse motion on foot, with no reversal past zero.
  if (opt.predict && !v.mounted) {
    const d = Math.max(0.1, dist(u, v)),
      nx = (u.z - v.z) / d,
      nz = (v.x - u.x) / d
    const delta = (v.vx - mark.vx) * nx + (v.vz - mark.vz) * nz
    const cross = v.vx * nx + v.vz * nz
    if (Math.abs(delta) > 0.15) {
      const dt = Math.ceil(d / 1.2) / 20
      const max = delta * cross < 0 ? Math.min(opt.predict, Math.abs(cross) * dt) : opt.predict
      const shift = Math.max(-max, Math.min(max, delta * 5 * dt * dt))
      out.x = q(out.x + nx * shift)
      out.z = q(out.z + nz * shift)
    }
  }
  return out
}
export function scatter(opt, u, p, seconds, r) {
  if (!opt?.precision) return r
  const factor = opt.disperse ? (u.mounted ? 0.93 : 0.9) : u.mounted ? 0.84 : 0.74
  const aimed = [p.x + p.vx * seconds * 0.94, p.z + p.vz * seconds * 0.94]
  return r.map((n, i) => q(aimed[i] + factor * (n - aimed[i])))
}

// Pick a slower arc before sampling dispersion. Use bounded extrapolation
// of visible allies. All actual silhouettes still intercept in R6 advance().
export function timeOfFlight(b, u, v, p, ticks) {
  if (!settings?.balance?.loft || u.k !== 2 || dist(u, v) < 6) return ticks
  const dt = ticks / 20,
    dx = p.x + p.vx * 0.94 * dt - u.x,
    dz = p.z + p.vz * 0.94 * dt - u.z
  const d = Math.hypot(dx, dz)
  if (d < 5) return ticks
  const x = dx / d,
    z = dz / d,
    h = ground(u.x, u.z) + 1.44
  const y = ground(p.x, p.z) + (v.mounted ? 1.96 : v.fall && !v.up ? 0.42 : 1)
  let extra = ticks
  for (const w of b.units) {
    if (w === u || w.team !== u.team || !w.hp || (w.fall && !w.up)) continue
    const lead = Math.max(0, Math.min(0.24, ((w.x - u.x) * x + (w.z - u.z) * z) / 24))
    const lx = w.x + lead * w.vx - u.x,
      lz = w.z + lead * w.vz - u.z
    const f = (lx * x + lz * z - 0.72) / (d - 0.72)
    if (f < 0.11 || f > 0.88 || Math.abs(lx * z - lz * x) > (w.mounted ? 0.74 : 0.46)) continue
    const clear = ground(u.x + lx, u.z + lz) + (w.mounted ? 2.55 : 1.84)
    const need = Math.ceil(Math.sqrt(Math.max(0, (clear - h - (y - h) * f) / (0.01225 * f * (1 - f)))))
    extra = Math.max(extra, need)
  }
  const n = Math.min(ticks + 7, extra)
  if (n > ticks) record(b, u, v.id, 'loft', { base: ticks, flight: n })
  return n
}

// Called after both teams have resolved damage. A hit cannot erase a
// simultaneous action, change a projectile in flight or cancel a dismount.
export function aftermath(b, live, first) {
  const opt = settings?.balance
  if (!opt) return
  if (opt.retry)
    for (const n of [...b.notes]) {
      if (
        !['ally', 'screen', 'shaft', 'self', 'overlap', 'lost'].includes(n.code) ||
        n.mode === 'charge' ||
        n.mode === 'shoot'
      )
        continue
      const u = b.units[n.id]
      if (!u.hp || u.fall === b.tick) continue
      if (opt.space && n.code !== 'lost') {
        remember(b, u, n)
        continue
      }
      const ready = Math.max(u.animEnd + 10, u.ready - 8)
      if (ready >= u.ready) continue
      record(b, u, n.target, 'reset', { was: u.ready, ready, reason: n.code })
      u.ready = ready
    }
  if (opt.space) rememberLane(b)
  if (!opt.shock) return
  const blows = new Map()
  for (const [, kind, id, target, damage] of b.events.slice(first)) {
    if (!damage || (!opt.brittle && kind.endsWith('-block'))) continue
    const prior = blows.get(target)
    if (
      !prior ||
      damage > prior.damage ||
      (damage === prior.damage && b.units[id].idx < b.units[prior.id].idx)
    )
      blows.set(target, { id, damage, kind })
  }
  for (const u of live) {
    const hit = blows.get(u.id)
    if (!hit || !u.hp || !u.wind || u.fall === b.tick || u.charge || u.shockUntil > b.tick) continue
    const s = u.field ?? u.stroke
    if (!s || s.done || s.end <= b.tick) continue
    const draw = s.mode === 'shoot'
    if (opt.commit && draw && hit.damage < 24 && b.tick === s.end - 1) continue
    if (
      !opt.brittle &&
      (hit.damage < (draw ? 12 : 24) || (!draw && (s.axis != null || b.tick >= s.end - 3)))
    )
      continue
    const ready = Math.min(u.ready, b.tick + (draw ? 20 : 16))
    record(b, u, s.target, 'break', {
      start: s.start,
      end: s.end,
      mode: s.mode,
      was: u.ready,
      ready,
      by: hit.id,
      amount: hit.damage,
      kind: hit.kind,
      protect: b.tick + 42,
    })
    s.done = s.cancelled = true
    u.animEnd = -100
    u.wind = 0
    u.ready = ready
    u.shockUntil = b.tick + 42
  }
}

import { arrivals, remember } from './obstruction.js'

import { rememberLane } from './obstruction.js'
