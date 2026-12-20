import { settings } from './settings.js'
import { dist, wrap } from './space.js'

// Advisory reservations. Only active draws, arrows still in flight and
// earlier proposals on this same step contribute. Do not rewrite orders.
export function arrivals(b, live) {
  const slots = new Map()
  const add = (id, t) => {
    if (!slots.has(id)) slots.set(id, [])
    slots.get(id).push(t)
  }
  const estimate = (u, v, end = b.tick + (u.k === 2 ? 14 : 12)) =>
    end + Math.max(3, Math.ceil(dist(u, v) / 1.2))
  for (const a of b.arrows) if (a.flight) add(a.flight.target, a.end)
  for (const u of live)
    if (u.wind && u.field?.mode === 'shoot' && !u.field.done)
      add(u.aim, estimate(u, b.units[u.aim], u.field.end))
  return {
    book: (u, w) => add(w.id, estimate(u, w)),
    full(u, w) {
      const t = estimate(u, w)
      const coming = slots.get(w.id) ?? [],
        release = b.tick + (u.k === 2 ? 14 : 12)
      const count = coming.filter((a) => Math.abs(a - t) <= 5).length
      const expected = w.k === 0 || w.buckler ? 7 : w.mounted ? 11 : 15
      const quota = Math.max(w.hp <= expected ? 1 : 2, Math.ceil(w.hp / expected))
      // A lethal earlier volley can remove the mark before this draw ends.
      return (
        count >= quota || coming.filter((a) => a <= release || (w.hp <= 30 && a < t - 5)).length >= quota
      )
    },
  }
}

// A single successful route is a short-lived preference, never a right
// to bypass a fresh sweep. No stored route survives another attempt.
export function rememberLane(b) {
  for (const n of b.notes) {
    if (!['body', 'shield'].includes(n.code) || n.field) continue
    const u = b.units[n.id],
      v = b.units[n.target]
    if (u.k !== 1 && !(u.k === 0 && n.mode === 'compact')) continue
    if (!u.hp || !v.hp) continue
    u.lastLane = { clip: n.clip, target: v.id, tick: n.tick, from: point(u), mark: point(v) }
  }
}
export function familiar(b, u, v) {
  const last = u.lastLane
  if (last) delete u.lastLane
  if (
    last &&
    last.target === v.id &&
    b.tick - last.tick <= 55 &&
    near(u, last.from) &&
    near(v, last.mark)
  )
    return last.clip
}

const point = (u) => [u.x, u.z]
const near = (u, [x, z]) => Math.hypot(x - u.x, z - u.z) < 0.28
export function remember(b, u, n) {
  if (n.mode === 'press' && (n.code === 'screen' || n.code === 'ally')) u.pressScreen = n.target
  const space = settings.joint?.space
  if (
    (n.code !== 'ally' && !(space && n.code === 'screen')) ||
    n.hit?.who == null ||
    (!space && (u.mounted || u.k > 1))
  )
    return
  const ally = b.units[n.hit.who],
    v = b.units[n.target]
  if ((!space && ally.team !== u.team) || !ally.hp || !v.hp) return
  u.blockedBy = {
    ...(space ? { kit: u.kit, mount: u.mounted } : {}),
    id: ally.id,
    to: v.id,
    a: u.a,
    clip: n.clip,
    from: point(u),
    mark: point(v),
    at: point(ally),
    until: u.ready + (space ? pause(b, u, v, ally, n) : 20),
  }
}
// Recheck each step, without extending recovery or turning towards a
// new target. Expiry bounds even a stationary line. All x/z are pre-move.
export function waiting(b, u, v) {
  const old = u.blockedBy
  if (old && settings.joint?.space && (old.kit !== u.kit || old.mount !== u.mounted || u.run >= 8)) {
    delete u.blockedBy
    return false
  }
  if (!old) return false
  const ally = b.units[old.id]
  if (
    v.id !== old.to ||
    !ally.hp ||
    (ally.fall && !ally.up) ||
    Math.abs(wrap(old.a - u.a)) > 0.16 ||
    (settings.joint?.space
      ? !aligned(u, v, ally, old)
      : !near(u, old.from) || !near(v, old.mark) || !near(ally, old.at))
  ) {
    delete u.blockedBy
    return false
  }
  if (b.tick >= old.until) {
    if (u.k === 1) u.retryClip = old.clip
    delete u.blockedBy
    return false
  }
  if (old.last !== b.tick - 1)
    b.notes.push({
      tick: b.tick,
      balance: true,
      id: u.id,
      target: v.id,
      by: ally.id,
      code: 'wait',
      until: old.until,
    })
  old.last = b.tick
  return true
}

import { pause, aligned } from './spacing.js'
