// Numeric study only. No battle, random source, mesh or game bootstrap.
import { ground as g, uphill } from '../terrain.js'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const hash = (name) =>
  createHash('sha256')
    .update(readFileSync(new URL(name, import.meta.url)))
    .digest('hex')
const point = (x, z) => [x, z, g(x, z)]
const directions = 24
let high,
  low,
  steepest,
  symmetry = 0
const peaks = [],
  pits = []
for (let x = -72; x <= 72; x += 0.5)
  for (let z = -48; z <= 48; z += 0.5) {
    const y = g(x, z)
    if (!high || y > high[2]) high = point(x, z)
    if (!low || y < low[2]) low = point(x, z)
    symmetry = Math.max(symmetry, Math.abs(y - g(-x, -z)))
    if (Math.abs(x) <= 71 && Math.abs(z) <= 47) {
      const around = []
      for (let i = 0; i < directions; i++) {
        const dx = Math.cos((2 * Math.PI * i) / directions),
          dz = Math.sin((2 * Math.PI * i) / directions)
        const p = uphill(x, z, dx, dz)
        if (!steepest || p < steepest.p) steepest = { x, z, angle: i * 15, p, rise: g(x + dx, z + dz) - y }
        if (i % 3 === 0) around.push(g(x + dx, z + dz))
      }
      if (x >= 0 && around.every((v) => v < y)) peaks.push(point(x, z))
      if (x >= 0 && around.every((v) => v > y)) pits.push(point(x, z))
    }
  }
function separated(list, sign) {
  const picked = []
  for (const v of list.sort((a, b) => sign * (a[2] - b[2]))) {
    if (picked.every((p) => Math.hypot(p[0] - v[0], p[1] - v[1]) > 5)) picked.push(v)
  }
  return picked
}
const N = 128
function profile(x, z, X, Z, h, n, record = false) {
  const start = g(x, z) + h,
    end = g(X, Z) + 1
  let line = Infinity,
    arc = Infinity,
    bump = -Infinity,
    where,
    rows = []
  for (let j = 0; j <= N; j++) {
    const t = j / N,
      a = g(x + t * (X - x), z + t * (Z - z)),
      c = (1 - t) * start + t * end,
      b = c + 0.01225 * n * n * t * (1 - t)
    if (c - a < line) {
      line = c - a
      where = t
    }
    arc = Math.min(arc, b - a)
    bump = Math.max(bump, a - (1 - t) * (start - h) - t * (end - 1))
    if (record) rows.push([t, a, c, b])
  }
  return { line, arc, where, bump, ...(record ? { rows } : {}) }
}
function scan(d, h) {
  const n = Math.max(3, Math.ceil((d * 20) / 24))
  let count = 0,
    belowChord = 0,
    belowArc = 0,
    line,
    arc,
    bump
  for (let x = -72; x <= 72; x += 2)
    for (let z = -48; z <= 48; z += 2)
      for (let i = 0; i < directions; i++) {
        const X = x + d * Math.cos((2 * Math.PI * i) / directions),
          Z = z + d * Math.sin((2 * Math.PI * i) / directions)
        if (Math.abs(X) > 72 || Math.abs(Z) > 48) continue
        const v = profile(x, z, X, Z, h, n)
        const coords = () => [x, z, X, Z]
        count++
        if (v.line <= 0) belowChord++
        if (v.arc <= 0) belowArc++
        if (!line || v.line < line.min) line = { min: v.line, t: v.where, path: coords() }
        if (!arc || v.arc < arc.min) arc = { min: v.arc, path: coords() }
        if (!bump || v.bump > bump.max) bump = { max: v.bump, path: coords() }
      }
  return {
    d,
    h,
    n,
    count,
    belowChord,
    belowArc,
    line,
    arc,
    bump,
    interpolationAllowance: (0.056 * d * d + 2 * 0.01225 * n * n) / (8 * N * N),
  }
}
const samples = [
  [9, 1.44],
  [15, 1.44],
  [18, 1.44],
  [21, 1.44],
  [21.17, 1.44],
  [18, 2.18],
  [18.17, 2.18],
].map((a) => scan(...a))
// Bounds over all launch positions and all endpoints inside a displacement disk.
// Each cosine chord error has magnitude bounded by its complex residual.
// Split into displacement cells 1/4 m wide. Precompute the residual for each phase difference.
const K = 64
const spectrum = [
  [0.26, 15, -19],
  [0.26, 15, 19],
  [0.33, 24, 11],
]
const phaseMargin = spectrum.reduce((s, [a, k, l]) => s + (2 * a * (k + Math.abs(l))) / 800, 0)
const cache = new Map()
function residual(m) {
  m = Math.abs(m)
  if (!cache.has(m)) {
    const a = m / 400,
      co = Math.cos(a),
      si = Math.sin(a)
    cache.set(
      m,
      Float64Array.from({ length: K + 1 }, (_, j) => {
        const t = j / K
        return Math.hypot(Math.cos(t * a) - (1 - t) - t * co, Math.sin(t * a) - t * si)
      }),
    )
  }
  return cache.get(m)
}
function bounds(h, reach, shooterSpeed, targetSpeed) {
  const wobble = h === 1.44 ? 1 : 1.18 + 0.19 * shooterSpeed
  const cases = []
  for (let n = 3; n <= Math.ceil((reach * 20) / 24); n++) {
    const d = Math.min(reach, 1.2 * n + 1e-8),
      t = n / 20
    const spread = (0.13 + 0.00245 * d * d + 0.14 * targetSpeed * t) * wobble
    const L = d + 0.94 * t * targetSpeed + Math.SQRT2 * spread + 0.000001
    cases.push({ n, d, L, lower: Infinity })
  }
  const max = cases.at(-1).L,
    r = Math.ceil(max * 4 + 0.5)
  for (let x = 0; x <= r; x++)
    for (let z = -r; z <= r; z++) {
      const u = Math.max(0, x - 0.5) / 4,
        v = Math.max(0, Math.abs(z) - 0.5) / 4
      const near = Math.hypot(u, v)
      if (near > max) continue
      const A = residual(15 * x - 19 * z),
        B = residual(15 * x + 19 * z),
        C = residual(24 * x + 11 * z)
      const penalty = 0.00036 * u * u + 0.0012 * v * v
      for (const c of cases) {
        if (near > c.L) continue
        const rise = 0.01225 * c.n * c.n
        let min = Infinity
        for (let j = 0; j <= K; j++) {
          const t = j / K
          const gap = (1 - t) * h + t + (rise + penalty) * t * (1 - t) - 0.26 * (A[j] + B[j]) - 0.33 * C[j]
          min = Math.min(min, gap)
        }
        c.lower = Math.min(c.lower, min - phaseMargin - (0.056 * c.L * c.L + 2 * rise) / (8 * K * K) - 1e-6)
      }
    }
  return {
    h,
    reach,
    shooterSpeed,
    targetSpeed,
    worst: cases.reduce((a, b) => (a.lower < b.lower ? a : b)),
    cases,
  }
}
const envelope = [bounds(1.44, 21.17, 0, 8.2), bounds(2.18, 18.17, 7.45, 8.2)]
const critical = samples[4].line.path
// Geometric control: d=21, T=0.9 s, outward speed 4/(.94*.9), zero spread.
const extended = profile(-2, -24, 23, -24, 1.44, 18, true)
const routes = [
  [
    [-44, 10],
    [-20, 10],
  ],
  [
    [-44, 18],
    [-20, 18],
  ],
  [
    [-44, 10],
    [-32, 18],
    [-20, 10],
  ],
].map((path) => {
  let length = 0,
    equivalent = 0,
    minPace = 1
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1],
      dx = path[i][0] - x,
      dz = path[i][1] - z
    const d = Math.hypot(dx, dz),
      n = Math.ceil(d)
    length += d
    for (let j = 0; j < n; j++) {
      const p = uphill(x + (j * dx) / n, z + (j * dz) / n, dx, dz)
      equivalent += d / n / p
      minPace = Math.min(minPace, p)
    }
  }
  return { path, length, equivalent, minPace }
})
const report = {
  routes,
  extended,
  runtime: process.version,
  source: Object.fromEntries(
    ['terrain', 'conditions', 'sim', 'art', 'world'].map((s) => [s, hash('../' + s + '.js')]),
  ),
  high,
  low,
  symmetry,
  steepest,
  peaks: separated(peaks, -1),
  pits: separated(pits, 1),
  samples,
  phaseMargin,
  envelope,
  critical,
  profile: profile(...critical, 1.44, 18, true),
}
console.log(JSON.stringify(report, (_, x) => (typeof x === 'number' ? +x.toFixed(9) : x), 2))
