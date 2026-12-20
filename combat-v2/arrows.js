import { settings } from './settings.js'
import { segment, quant } from './geometry.js'
import { dist, wrap, toward, silhouette, flight, arrowAt, earlier, collision } from './space.js'
const q = (x) => quant(x, 1e4)
export function note(b, u, s, code, fields = {}) {
  const { target, mode, key, start, end } = s
  b.notes.push({ tick: b.tick, id: u.id, target, mode, key, start, end, code, field: true, ...fields })
}
export function release(b, u, s, v, fire) {
  const o = settings.field
  if (o.flinch && u.hit >= s.start && u.hit >= s.end - 3 && u.hit < b.tick) {
    s.done = true
    u.wind = 0
    u.animEnd = -100
    return note(b, u, s, 'flinch', { hurt: u.hit })
  }
  const lead = o.late ? 1 : 2
  if (b.tick === s.end - lead && o.aim) {
    s.lock = { x: v.x + (lead / 20) * v.vx, z: v.z + (lead / 20) * v.vz, vx: v.vx, vz: v.vz }
    note(b, u, s, 'aim', { aim: s.lock })
  }
  if (b.tick < s.end) return
  s.done = true
  // The range and the ability to see the intended target are checked
  // at release even for a shot whose lead was frozen two steps ago.
  const d = dist(u, v),
    look = u.look ?? u.a,
    angle = wrap(toward(u, v) - look)
  const riding = u.k === 4 && u.mounted,
    pace = Math.hypot(u.vx, u.vz)
  const turn = wrap(u.a - u.pa),
    yaw = wrap(look - u.a)
  const limit = (yaw < 0 ? 2.15 : 1.96) - Math.min(1, pace / 7.45) * 0.13
  const data = { d: q(d), pace: q(pace), yaw: q(yaw), limit: q(limit), turn: q(turn), angle: q(angle) }
  const miss = (reason) => note(b, u, s, reason, data)
  if (d > (u.k === 4 ? 18 : 21) + 0.17) return miss('range')
  if (Math.abs(angle) > 0.77) return miss('angle')
  if (o.seat && !o.noCone && riding && Math.abs(yaw) > limit) return miss('rear')
  // No new random numbers: reuse the official shot index, dispersion,
  // lead and flight duration. Only the aimed snapshot changes.
  const target = s.lock ? { ...v, ...s.lock } : v
  if (fire(b, u, v, target) === false) return miss('holdFire')
  const a = b.arrows.at(-1)
  const dt = (a.end - a.start) / 20
  let drift = 0
  if (o.seat && !o.noDrift && riding) {
    const x = (target.x - u.x) / (dist(target, u) || 1),
      z = (target.z - u.z) / (dist(target, u) || 1)
    const lateral = u.vz * x - u.vx * z
    // Residual after a partial correction for lateral velocity, plus
    // turn during the last step. The base already includes gait spread.
    drift = dt * (0.1 * lateral + 1.6 * turn)
    a.x = quant(a.x - z * drift, 1e7)
    a.z = quant(a.z + x * drift, 1e7)
  }
  a.flight = { ...flight(u, a, v), target: v.id, draw: s.start }
  if (o.latest) depart(a, u, yaw, pace)
  if (o.joint && u.k === 4 && !u.mounted) {
    const c = u.sign * Math.cos(u.look ?? u.a),
      s = u.sign * Math.sin(u.look ?? u.a)
    const [x, y, z] = dismounted
    a.flight.departure = [u.x + c * x - s * z, ground(u.x, u.z) + y, u.z + s * x + c * z].map((v) =>
      quant(v, 1e7),
    )
  }
  note(b, u, s, 'release', { ...data, drift: q(drift), arrow: structuredClone(a) })
}
export function advance(b, live, a, hits) {
  if (!a.flight) throw Error('在途箭缺少 V2 轨迹')
  if (a.start === b.tick) return true
  const u = b.units[a.id],
    o = settings.field
  const s = { start: a.flight.draw, end: a.start, target: a.flight.target, mode: 'shoot' }
  const n = o.fine ? 16 : 4,
    source = [a.sx, 0, a.sz]
  let from = arrowAt(a, b.tick - 1),
    best = null
  // Conservative broad phase on the chords of the current step.
  const to = arrowAt(a, b.tick)
  const group = live.filter(
    (v) =>
      v !== u &&
      (o.ally || v.team !== u.team) &&
      Math.max(v.x, v.px) >= Math.min(from[0], to[0]) - 2.5 &&
      Math.min(v.x, v.px) <= Math.max(from[0], to[0]) + 2.5 &&
      Math.max(v.z, v.pz) >= Math.min(from[2], to[2]) - 2.5 &&
      Math.min(v.z, v.pz) <= Math.max(from[2], to[2]) + 2.5,
  )
  for (let i = 0; i < n && group.length; i++) {
    const dest = arrowAt(a, b.tick - 1 + (i + 1) / n)
    const left = segment(from, from, 0.012, 'arrow'),
      right = segment(dest, dest, 0.012, 'arrow')
    for (const v of group) {
      const h = collision(
        left,
        right,
        v,
        silhouette(v, i / n, o.wide),
        silhouette(v, (i + 1) / n, o.wide),
        b.tick,
        i / n,
        1 / n,
        source,
      )
      best = earlier(best, h, u, b.units)
    }
    if (best) break
    from = dest
  }
  if (!best && a.end > b.tick) return true
  if (!best) note(b, u, s, 'wide', { land: a.flight.end })
  else {
    const v = b.units[best.who],
      ally = v.team === u.team
    note(b, u, s, ally ? 'friend' : v.id !== s.target ? 'intercept' : 'arrive', { hit: best })
    if (!ally) hits.push([u, v, 'arrow', a.power, undefined, best.part])
  }
  return false
}

import { depart } from './paths.js'

import { ground } from '../terrain.js'
import { dismounted } from './mounted-data.js'
