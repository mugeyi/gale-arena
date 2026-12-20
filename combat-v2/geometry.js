// All distances in metres. No scene graph, weapon meshes or animation clocks.
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const len = (a) => Math.sqrt(dot(a, a))
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const mix = (a, b, t) => add(a, sub(b, a), t)
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const unit = (a) => a.map((x) => x / (len(a) || 1))
export const quant = (x, n = 1e6) => (Math.sign(x) * Math.round(Math.abs(x) * n)) / n || 0
const clamp = (x) => Math.min(1, Math.max(0, x))
const eps = 1e-12

// Closest pair on two finite segments, including degenerate capsule spines.
export function closest(a, b, c, d) {
  const u = sub(b, a),
    v = sub(d, c),
    w = sub(a, c)
  const uu = dot(u, u),
    uv = dot(u, v),
    vv = dot(v, v),
    uw = dot(u, w),
    vw = dot(v, w)
  let s = 0,
    t = 0
  if (uu < eps) t = vv < eps ? 0 : clamp(vw / vv)
  else if (vv < eps) s = clamp(-uw / uu)
  else {
    const det = uu * vv - uv * uv
    s = det > eps ? clamp((uv * vw - uw * vv) / det) : 0
    t = (uv * s + vw) / vv
    if (t < 0) {
      s = clamp(-uw / uu)
      t = 0
    } else if (t > 1) {
      s = clamp((uv - uw) / uu)
      t = 1
    }
  }
  const p = add(a, u, s),
    q = add(c, v, t)
  return { gap: len(sub(p, q)), p, q, s, t }
}
export const segment = (a, b, r, part) => ({ a, b, r, part })

// Relative endpoint motion bounds the change of the minimum distance
// between *any* two spine points in a linear interval. Prune only if the
// whole interval is separated. Leaves within 0.02 mm are flagged grazes.
export function sweep(a, b, c, d) {
  const r = a.r + c.r
  for (let i = 0; i < 3; i++) {
    const lo = Math.min(a.a[i], a.b[i], b.a[i], b.b[i])
    const hi = Math.max(a.a[i], a.b[i], b.a[i], b.b[i])
    const l = Math.min(c.a[i], c.b[i], d.a[i], d.b[i])
    const h = Math.max(c.a[i], c.b[i], d.a[i], d.b[i])
    if (hi + r + eps < l || h + r + eps < lo) return null
  }
  const at = (t) => closest(mix(a.a, b.a, t), mix(a.b, b.b, t), mix(c.a, d.a, t), mix(c.b, d.b, t))
  const result = (t, x) => ({
    t,
    point: mix(x.p, x.q, a.r / r),
    overlap: r - x.gap,
    uncertain: x.gap > r + eps,
    source: x.s,
    receiver: x.t,
    normal: unit(sub(x.q, x.p)),
  })
  const start = at(0)
  if (start.gap <= r + eps) return result(0, start)
  const velocities = [sub(b.a, a.a), sub(b.b, a.b), sub(d.a, c.a), sub(d.b, c.b)]
  let speed = 0
  for (let i = 0; i < 2; i++)
    for (let j = 2; j < 4; j++) speed = Math.max(speed, len(sub(velocities[i], velocities[j])))
  if (start.gap - r > speed + eps) return null
  const visit = (lo, hi, p, q, depth) => {
    if (p.gap <= r + eps) return result(lo, p)
    const bound = speed * (hi - lo)
    if (p.gap + q.gap > 2 * r + bound + eps) return null
    const t = (lo + hi) / 2,
      x = at(t)
    if (x.gap - r > bound / 2 + eps) return null
    if (bound < 0.00002 || depth >= 20) {
      if (x.gap <= r + eps) return result(t, x)
      if (q.gap <= r + eps) return result(hi, q)
      if (p.gap <= x.gap && p.gap <= q.gap) return result(lo, p)
      return x.gap < q.gap ? result(t, x) : result(hi, q)
    }
    return visit(lo, t, p, x, depth + 1) ?? visit(t, hi, x, q, depth + 1)
  }
  return visit(0, 1, start, at(1), 0)
}

// A disk approximated by seven horizontal capsule rows. The three supplied
// points are centre, centre + up and centre + outward normal.
export function disk([centre, top, front]) {
  const up = unit(sub(top, centre)),
    normal = unit(sub(front, centre))
  const across = unit(cross(normal, up)),
    rows = []
  for (let i = -3; i <= 3; i++) {
    const y = i * 0.12,
      x = Math.sqrt(0.37 ** 2 - y * y)
    const m = add(centre, up, y)
    rows.push(segment(add(m, across, -x), add(m, across, x), 0.065, 'shield'))
  }
  return { rows, normal, centre }
}
