import { keys } from './pose-data.js'
import { classify } from './cutting.js'
import { add, mix, sub, dot, unit, quant, segment, disk } from './geometry.js'
import { ground } from '../terrain.js'

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const blend = (a, b, t) => a.map((p, i) => mix(p, b[i], t))
export function local(k, t, field = 'path') {
  const f = Math.max(0, Math.min(7, t < 0 ? (t + 3) * 2 : t + 6)),
    i = Math.min(6, Math.floor(f))
  const rows = keys.clips[k],
    a = rows[i][field],
    b = rows[i + 1][field]
  return field === 'edge' ? mix(a, b, f - i) : blend(a, b, f - i)
}
// Use the same grip-to-point vector. Move the starting point behind the
// face of a waiting shield. Short grip sacrifices extension at the far end.
export function pathFor(s, t) {
  const path = local(s.clip, t)
  if (s.clip < 7) return path
  const phase = Math.min(1, Math.max(0, (t + 3) / 3))
  const x = path[2][0]
  const shift =
    s.mode === 'short'
      ? [0.24 + 1.5 * phase - x, 0, -0.1]
      : [-(s.pull ?? 0.65) * (1 - phase), 0, s.pull === 0 ? 0 : -0.04]
  return path.map((p) => add(p, shift))
}
// Defensive stance hypothesis, independently testable against the captured
// resting hand. Translate the complete frame without changing disk radius.
const raised = keys.idle.map((p) => add(p, [0, 0.22, -0.1]))
export function guardAt(u, t, lift = true) {
  const rest = lift ? raised : keys.idle
  const s = u.stroke
  if (!s || s.cancelled || s.clip > 6 || s.mode === 'counter' || s.mode === 'compact') return rest
  const age = t - s.end
  if (age <= -4 || age >= 2) return rest
  return blend(rest, local(s.clip, age, 'shield'), Math.min(1, age + 4, 2 - age))
}

function basis(u, f, axis) {
  const x = u.px + (u.x - u.px) * f,
    z = u.pz + (u.z - u.pz) * f
  const a = axis ?? u.pa + wrap(u.a - u.pa) * f
  const c = u.sign * Math.cos(a),
    s = u.sign * Math.sin(a),
    y = ground(x, z)
  const world = ([dx, h, dz]) => [quant(x + c * dx - s * dz), quant(y + h), quant(z + s * dx + c * dz)]
  return { world, centre: [x, y, z], forward: [c, 0, s] }
}
// Both endpoints belong to the current physics step. No future tick or
// visual skeleton can participate in the decision.
export function frame(u, others, tick, f, dynamic, lift = true) {
  const s = u.stroke,
    t = tick - 1 + f,
    age = t - s.end
  const { world, centre, forward } = basis(u, f, s.axis)
  const path = pathFor(s, age).map(world)
  const [a, b, c] = path
  const parts =
    s.clip > 6
      ? [segment(a, b, 0.019, 'shaft'), segment(b, c, 0.032, 'point')]
      : s.clip === 6
        ? disk(path).rows.map((row) => ({ ...row, part: 'press' }))
        : [segment(a, c, 0.032, 'blade')]
  const edge = s.clip < 6 ? sub(world(local(s.clip, age, 'edge')), b) : null
  const receivers = others.map((v) => {
    const q = basis(v, f)
    const body = segment(q.world([0, 0.64, 0]), q.world([0, 1.49, 0]), 0.235, 'body')
    const shield = dynamic && v.k === 0 ? disk(guardAt(v, t, lift).map(q.world)) : null
    const incoming = unit(sub(centre, q.centre))
    return {
      id: v.id,
      idx: v.idx,
      friend: v.team === u.team,
      body,
      shield,
      face: dot(q.forward, incoming),
      toward: shield ? dot(shield.normal, incoming) : 0,
    }
  })
  return { t, parts, receivers, forward, path, edge, centre }
}

export function edgeTest(a, b, h) {
  const material = (f) => {
    // The mount, neck and rider share an id. Only the rider carries the shield.
    // Preserve the original coarse body sample for all other contacts.
    let v = f.receivers.find((r) => r.id === h.who)
    if (h.bar >= 0 && h.zone === 'rider' && !v?.shield) {
      v = f.receivers.find((r) => r.id === h.who && r.zone === h.zone)
      if (!v?.shield?.rows[h.bar]) throw Error('Missing selected rider shield bar')
    }
    const other = h.bar < 0 ? v.body : v.shield.rows[h.bar]
    return sub(mix(f.path[0], f.path[2], h.source), mix(other.a, other.b, h.receiver))
  }
  const p = (h.t - a.t) / (b.t - a.t)
  const axis = mix(sub(a.path[2], a.path[0]), sub(b.path[2], b.path[0]), p)
  const velocity = sub(material(b), material(a)).map((x) => (x * 20) / (b.t - a.t))
  return classify(axis, mix(a.edge, b.edge, p), velocity, h.normal, h.source)
}
