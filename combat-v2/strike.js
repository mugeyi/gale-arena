import { interval } from './contact.js'
import { dot, sub, mix, unit, quant, sweep } from './geometry.js'
import { edgeTest } from './sweep.js'
import { weapon, frame } from './shape.js'
import { refine, checkGap } from './blade.js'
export { plates } from './shape.js'
export { plan, measure } from './clearance.js'

// A shield can catch a point which could never reach the body. Freeze
// both roots at contact and test only the remaining authored extension.
// This can suppress damage. It can never generate an additional hit.
const steps = (s) => (s.clip < 6 && s.fit.edge ? 8 : (s.fit.substeps ?? 2))
function reaches(s, a, b, h) {
  const f = (h.t - a.t) / (b.t - a.t)
  const target = (r) => r.receivers.find((x) => x.id === s.target && (!h.zone || x.zone === h.zone)).body
  const l = target(a),
    r = target(b)
  const body = { ...l, a: mix(l.a, r.a, f), b: mix(l.b, r.b, f) }
  const root = mix(a.centre, b.centre, f),
    dir = a.forward
  const world = ([x, y, z]) => [
    root[0] + dir[0] * x - dir[2] * z,
    root[1] + y,
    root[2] + dir[2] * x + dir[0] * z,
  ]
  let time = h.t - s.end
  let parts = weapon(s, time, { world }).parts
  for (;;) {
    const next = Math.min(0, (Math.floor(time * steps(s)) + 1) / steps(s))
    const end = weapon(s, next, { world }).parts
    if (parts.some((x, i) => x.part !== 'shaft' && sweep(x, end[i], body, body))) return true
    if (!next) return false
    time = next
    parts = end
  }
}

export function resolveContact(b, u, live) {
  const s = u.stroke
  const others = live.filter(
    (v) => v !== u && (s.fit.joint || v.k <= 2) && Math.abs(u.x - v.x) < 4.5 && Math.abs(u.z - v.z) < 4.5,
  )
  const sample = (f) => frame(u, others, b.tick, f)
  let a = sample(0)
  const n = steps(s)
  for (let i = 1; i <= n; i++) {
    const z = sample(i / n)
    const forward = s.clip < 7 || dot(sub(z.path[2], a.path[2]), a.forward) > 1e-6
    const { best: h, passive } = interval({ w: 0, target: s.target }, a, z, forward, s.end - 3)
    if (passive && (!h || passive.t <= h.t)) {
      if (s.fit.grip && passive.code === 'retract') return passive
      s.passive ??= passive
      if (passive.outer === 'shield') s.barrier ??= passive
    }
    if (!h) {
      if (s.fit.edge && s.clip < 6) checkGap(s, a, z)
      a = z
      continue
    }
    if (h.code === 'body' && s.barrier) return { ...s.barrier, behindShield: true }
    if (s.clip > 6 && s.fit.grip) {
      const t = (h.t - a.t) / (z.t - a.t)
      const hand = mix(a.hand, z.hand, t)
      h.behindHand = dot(sub(h.point, hand), unit(sub(a.path[2], a.path[0]))) < 0
    }
    if (!['body', 'shield'].includes(h.code)) return h
    if (s.clip >= 7) {
      h.alignment = quant(dot(a.forward, h.normal))
      if (h.initial || h.alignment < 0.25) return { ...h, code: h.initial ? 'overlap' : 'side' }
    }
    if (s.clip < 6) {
      const coarse = edgeTest(a, z, h)
      h.edge = s.fit.edge ? refine(s, a, z, h, coarse) : coarse
      if (s.fit.edge) h.cap = h.edge.cap
    }
    if (h.code === 'shield' && s.fit.pose && !reaches(s, a, z, h)) return { ...h, code: 'bind' }
    return h
  }
  return null
}
export function bind(b) {
  for (const n of b.notes)
    if (n.code === 'bind' && b.units[n.target].hp) b.units[n.target].parry = { from: n.id, tick: b.tick }
}
