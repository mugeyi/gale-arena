// Horse records are indexed separately from the 100 commandable people.
// m.owner is an immutable link to the original roster slot, not a live rider.
import { interruptLoadout, profile } from './cavalry.js'
import { arrowPoint, closePoint, recipient } from './mount-contact.js'
export const horseLife = 55
export const riderLife = [110, 80, 146]
export const hasPair = (u) => u.mount != null
export const down = (u) => !!(u.fall && !u.up && !u.dead)
export const recoveryLeft = (u, tick) => (down(u) ? Math.max(0, u.stand - tick) : 0)
export const capHP = (u, stats) => u.capacity ?? stats[u.k][0]
export function attach(b) {
  b.mounts = []
  for (const u of b.units)
    if (u.mounted) {
      u.mount = b.mounts.length
      u.capacity = u.hp = riderLife[u.k - 3]
      u.fall = u.stand = u.up = 0
      b.mounts.push({
        id: u.mount,
        owner: u.id,
        team: u.team,
        capacity: horseLife,
        hp: horseLife,
        hit: 0,
        dead: 0,
        loose: 0,
      })
    }
}
export function receives(u, v, base, a) {
  if (!v.mounted || !hasPair(v)) return false
  return recipient(a ? arrowPoint(v, a) : closePoint(u, v, profile(u, base)[2])) === 'mount'
}
// Keep the displayed gait through the contact frame. The fields below
// are a finite release snapshot. No render information feeds back into play.
export function unseat(b, u) {
  const m = b.mounts[u.mount]
  const t = b.tick
  m.exit = t
  m.x = u.x
  m.z = u.z
  m.a = u.a
  m.path = u.path
  m.speed = u.speed
  m.side = u.j % 2 ? 1 : -1
  m.gesture = {
    animEnd: u.animEnd ?? -100,
    pre: u.pre ?? 0,
    aim: u.aim,
    charge: !!u.charge,
    buckler: !!u.buckler,
    level: u.level ?? 0,
    prevLevel: u.prevLevel ?? 0,
    look: u.look ?? u.a,
    oldLook: u.oldLook ?? u.a,
  }
  if (m.hp) {
    m.loose = t
    b.events.push([t, 'mount-loose', u.id])
  } else {
    m.dead = t
    b.events.push([t, 'mount-down', u.id])
  }
  interruptLoadout(b, u)
  u.mounted = false
  u.fast = false
  u.straight = u.run = u.speed = u.vx = u.vz = u.wanted = u.wind = u.jam = 0
  u.charge = u.aligned = u.buckler = u.contact = u.nearContact = false
  if (u.k === 3) u.level = u.prevLevel = u.forward = 0
  if (u.k === 4) {
    u.look = u.oldLook = u.a
    u.pinned = u.turnBack = 0
  }
  u.r = 0.44
  u.passId = -1
  u.passUntil = 0
  if (!u.hp) return
  u.animEnd = -100
  u.aim = -1
  u.fall = t
  u.stand = t + 30 + Math.round(m.speed)
  u.ready = Math.max(u.ready, u.stand + 1)
  if (u.secondary) {
    u.pressure = u.free = 0
    u.defer = Math.max(u.defer, u.stand + 1)
  }
  b.events.push([t, 'unseated', u.id])
}
export function recover(b, u) {
  if (!down(u) || b.tick < u.stand) return
  u.up = b.tick
  u.buckler = u.k === 3 || (u.k === 4 && u.kit === 1)
  b.events.push([b.tick, 'on-foot', u.id, null, 0, u.kit ?? 0])
}
// A short, bounded displacement separates the person from the horse.
// It participates in the usual simultaneous separation pass on every tick.
export function slide(b, u) {
  const m = b.mounts[u.mount]
  const tick = b.tick - u.fall
  const fraction = tick <= 10 ? (10.5 - tick) / 50 : 0
  const c = u.sign * Math.cos(m.a),
    s = u.sign * Math.sin(m.a)
  const along = Math.min(0.58, 0.09 * m.speed)
  const lateral = m.side * 0.62
  u.dx = fraction * (c * along - s * lateral)
  u.dz = fraction * (s * along + c * lateral)
  u.pa = u.a
  u.speed = u.wanted = 0
  u.contact = false
}
