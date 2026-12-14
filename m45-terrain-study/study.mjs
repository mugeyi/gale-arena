// Node, geometry only. Do not load the game or create battle state.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { presets } from '../orders.js'
import { ground, uphill } from '../terrain.js'
import { shotPoint } from '../conditions.js'
import { sites, terrains, local, surface, slope, curvature, routes, shots } from './shape.mjs'
import assert from 'node:assert/strict'
const file = (name) => new URL(name, import.meta.url)
const span = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
const map = (keys, fn) => Object.fromEntries(keys.map((k) => [k, fn(k)]))
const neg = (p) => p.map((x) => -x),
  fixed = (x) => (Math.sign(x) * Math.round(Math.abs(x) * 1e7)) / 1e7 || 0
const mesh = 230 / 440
function triangle(g, x, z) {
  const X = (x + 115) / mesh,
    Z = (z + 92) / mesh,
    u = X % 1,
    v = Z % 1,
    a = x - u * mesh,
    b = z - v * mesh
  const f = (i, j) => g(a + i * mesh, b + j * mesh)
  return u + v <= 1
    ? (1 - u - v) * f(0, 0) + u * f(1, 0) + v * f(0, 1)
    : (u + v - 1) * f(1, 1) + (1 - v) * f(1, 0) + (1 - u) * f(0, 1)
}
function deployment(list) {
  const points = [],
    p = -40 - Math.ceil(list[0] / 14) * 1.7,
    b = p - Math.ceil(list[1] / 13) * 1.7 - 2
  ;[...list, 1].forEach((n, k) => {
    const cols = k >= 3 ? 7 : [14, 13, 11][k],
      gap = k >= 3 ? 2.05 : 1.2
    for (let j = 0; j < n; j++) {
      const row = Math.floor(j / cols),
        x = [-40, p, b, -43, -43, -52][k] - row * (k >= 3 ? 3 : 1.7)
      let z = ((j % cols) - (Math.min(cols, n - row * cols) - 1) / 2) * gap
      if (k === 3 || k === 4) z += (k === 3 ? 1 : -1) * (15 + (gap * (Math.min(cols, n) - 1)) / 2)
      points.push([x, z], [-x, -z])
    }
  })
  return points
}
function pace(g, x, z, dx, dz) {
  return 1 - Math.min(0.18, 1.1 * Math.max(0, g(x + dx, z + dz) - g(x, z) - 0.025))
}
function width(g, x, halfDepth = 1.5) {
  let intervals = [],
    start
  for (let i = 0; i <= 384; i++) {
    const z = i * 0.25 - 48,
      ok = span(1 + 8 * halfDepth, (j) => slope(g, x - halfDepth + j * 0.25, z)[2]).every((v) => v <= 0.18)
    if (ok && start === undefined) start = z
    if ((!ok || i === 384) && start !== undefined) {
      const end = ok ? z : z - 0.25
      intervals.push([start, end, end - start])
      start = undefined
    }
  }
  return intervals.sort((a, b) => b[2] - a[2])
}
function overview(g, M) {
  let min = Infinity,
    max = -Infinity,
    peak = 0,
    meshError = 0,
    symmetry = 0,
    saturated = 0,
    headings = 0,
    count = 0,
    added = 0
  const bands = [0, 0, 0, 0, 0]
  for (let x = -71.875; x < 72; x += 0.25)
    for (let z = -47.875; z < 48; z += 0.25) {
      const h = g(x, z),
        s = slope(g, x, z)[2]
      min = Math.min(min, h)
      max = Math.max(max, h)
      peak = Math.max(peak, s)
      bands[+(s >= 0.1) + +(s >= 0.18) + +(s >= 0.3) + +(s >= 0.45)]++
      symmetry = Math.max(symmetry, Math.abs(h - g(-x, -z)))
      meshError = Math.max(meshError, Math.abs(h - triangle(g, x, z)))
      count++
      if (h > ground(x, z)) added++
      let hits = 0
      for (let i = 0; i < 8; i++) {
        const dx = Math.cos((i * Math.PI) / 4),
          dz = Math.sin((i * Math.PI) / 4)
        const v = pace(g, x, z, dx, dz)
        if (g === ground) assert(Math.abs(v - uphill(x, z, dx, dz)) < 1e-12)
        if (v <= 0.82000001) hits++
      }
      if (hits) saturated++
      headings += hits
    }
  return {
    min,
    max,
    peak,
    meshError,
    meshBound: (M * mesh ** 2) / 4,
    symmetry,
    count,
    added,
    bands,
    saturated,
    headings,
    spawn: map(Object.keys(presets), (k) => {
      const points = deployment(presets[k])
      return { n: points.length, delta: Math.max(...points.map((p) => Math.abs(g(...p) - ground(...p)))) }
    }),
    widths: map([-40, -32, -10, 0, 10, 32, 40], (x) => width(g, x)),
    aprons: { start: width(g, -32.5, 7.5), center: width(g, 0, 4), middle: width(g, 0, 10) },
  }
}
// No impact or contact time. Only vertical clearance envelopes on a fixed grid.
const m = 128
function section(g, S, E, N, h) {
  const left = g(...S) + h,
    right = g(...E) + 1,
    arc = 0.01225 * N * N
  let chord = Infinity,
    gap = Infinity
  for (let i = 0; i <= m; i++) {
    const f = i / m,
      l = left + (right - left) * f - g(S[0] + (E[0] - S[0]) * f, S[1] + (E[1] - S[1]) * f)
    chord = Math.min(chord, l)
    gap = Math.min(gap, l + arc * f * (1 - f))
  }
  return { chord, gap }
}
function sample(ctx, S, T, k = 2, along = 0, across = 0, r1 = 0, r2 = 0, sign = 1) {
  const { g, M } = ctx,
    dx = T[0] - S[0],
    dz = T[1] - S[1],
    d = Math.hypot(dx, dz)
  const N = Math.max(3, Math.ceil((20 * d) / 24)),
    t = N / 20
  assert(d <= (k === 2 ? 21 : 18) + 1e-10)
  const u = { k, mounted: k === 4, sign, x: S[0], z: S[1], vx: k === 4 ? 4.9 : 0, vz: 0 }
  const v = { x: T[0], z: T[1], vx: (dx * along - dz * across) / d, vz: (dz * along + dx * across) / d }
  const E = shotPoint(u, v, t, r1, r2).map(fixed)
  const { gap, chord } = section(g, S, E, N, k === 2 ? 1.44 : 2.18)
  const bound = (M * ((E[0] - S[0]) ** 2 + (E[1] - S[1]) ** 2) + 2 * 0.01225 * N * N) / (8 * m * m)
  ctx.maxBound = Math.max(ctx.maxBound, bound)
  const miss = Math.hypot(E[0] - v.x - v.vx * t, E[1] - v.z - v.vz * t)
  return { S, T, E, N, d, gap, chord, bound, miss }
}
const empty = () => ({ n: 0, cut: 0, open: 0, lineOnly: 0 })
function add(a, s) {
  a.n++
  if (s.gap < -0.05) a.cut++
  if (s.gap > 0.05) {
    a.open++
    if (s.chord < -0.05) a.lineOnly++
  }
}
function transects(ctx, site, k) {
  const lengths = k === 2 ? [10, 13, 16, 17.8, 20.5] : [10, 13, 16, 17.8]
  let counterexample
  const byDistance = map(lengths, (d) => {
    const stats = empty(),
      byAngle = {}
    for (const angle of [-40, -20, 0, 20, 40]) {
      const rad = (angle * Math.PI) / 180,
        delta = (d * Math.cos(rad)) / 2,
        off = (d * Math.sin(rad)) / 2
      const side = empty()
      let band = 0,
        run = 0
      for (let j = -30; j <= 30; j++) {
        const S = local(site, delta, j / 2 + off),
          T = local(site, -delta, j / 2 - off)
        const p = sample(ctx, S, T, k),
          mirror = sample(ctx, neg(S), neg(T), k, 0, 0, 0, 0, -1)
        assert(Math.abs(p.gap - mirror.gap) < 1e-10)
        add(stats, p)
        add(side, p)
        run = p.gap < -0.05 ? run + 1 : 0
        band = Math.max(band, run)
        if (
          p.gap > 0.05 &&
          p.chord < -0.05 &&
          (!counterexample || Math.min(-p.chord, p.gap) > Math.min(-counterexample.chord, counterexample.gap))
        )
          counterexample = p
      }
      byAngle[angle] = { ...side, bandWidth: Math.max(0, (band - 1) * 0.5) }
    }
    return { ...stats, byAngle }
  })
  return { byDistance, counterexample }
}
function neighbourhood(ctx, S, T, k) {
  const grid = (p) => span(9, (i) => [p[0] + ((i % 3) - 1) * 0.5, p[1] + (Math.floor(i / 3) - 1) * 0.5])
  const all = empty(),
    near = empty(),
    motions = {}
  for (const [name, along, across] of [
    ['still', 0, 0],
    ['approach', -2.35, 0],
    ['away', 2.35, 0],
    ['left', 0, 6.35],
    ['right', 0, -6.35],
  ]) {
    const group = empty(),
      close = empty()
    for (const a of grid(S))
      for (const b of grid(T))
        for (const r1 of [-1, -0.5, 0, 0.5, 1])
          for (const r2 of [-1, -0.5, 0, 0.5, 1]) {
            const p = sample(ctx, a, b, k, along, across, r1, r2)
            const reverse = sample(ctx, neg(a), neg(b), k, along, across, r1, r2, -1)
            assert(Math.abs(p.gap - reverse.gap) < 1e-10)
            add(group, p)
            add(all, p)
            if (p.miss < 0.53) {
              add(near, p)
              add(close, p)
            }
          }
    motions[name] = { ...group, near: close }
  }
  return { ...all, near, motions }
}
function travel(ctx, points, eye) {
  let distance = 0,
    effective = 0,
    minPace = 1,
    cap = 0,
    flatRun = 0,
    run = 0,
    inRange = 0,
    cut = 0,
    open = 0
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i - 1],
      vx = points[i][0] - x,
      vz = points[i][1] - z,
      len = Math.hypot(vx, vz),
      dx = vx / len,
      dz = vz / len
    const n = Math.ceil(len / 0.25),
      dl = len / n
    for (let j = 0; j < n; j++) {
      const X = x + dx * (j + 0.5) * dl,
        Z = z + dz * (j + 0.5) * dl,
        v = pace(ctx.g, X, Z, dx, dz)
      distance += dl
      effective += dl / v
      minPace = Math.min(minPace, v)
      if (v <= 0.82000001) {
        cap += dl
        run = 0
      } else run += dl
      flatRun = Math.max(flatRun, run)
      if (eye && Math.hypot(X - eye[0], Z - eye[1]) <= 21) {
        inRange += dl
        const { gap } = sample(ctx, eye, [X, Z])
        if (gap < -0.05) cut += dl
        if (gap > 0.05) open += dl
      }
    }
  }
  return { points, distance, effective, minPace, cap, flatRun, ...(eye ? { eye, inRange, cut, open } : {}) }
}
function region(ctx, s) {
  const { g } = ctx,
    { start, target, flank } = shots(s),
    paths = routes(s)
  const h = g(s.x, s.z),
    feet = [-1, 1].map((sign) => g(...local(s, s.a * sign)))
  return {
    h,
    feet,
    prominence: h - (feet[0] + feet[1]) / 2,
    routes: map(Object.keys(paths), (key) => travel(ctx, paths[key], local(s, -11, 0))),
    reposition: travel(ctx, [start, flank]),
    // Fourteen equal intervals along the same relocation, no route optimisation.
    steps: span(15, (j) => {
      const p = local(s, 8 - j, j)
      return {
        p,
        distance: Math.SQRT2 * j,
        effective: j ? travel(ctx, [start, p]).effective : 0,
        foot: sample(ctx, p, target, 2).gap,
        rider: sample(ctx, p, target, 4).gap,
      }
    }),
    shots: map([2, 4], (k) => ({
      center: sample(ctx, start, target, k),
      flank: sample(ctx, flank, target, k),
      ...transects(ctx, s, k),
      frontProbe: neighbourhood(ctx, start, target, k),
      flankProbe: neighbourhood(ctx, flank, target, k),
    })),
  }
}
function study(id) {
  const g = surface(id),
    ctx = { g, M: curvature(id), maxBound: 0 }
  const overviewData = overview(g, ctx.M)
  const sitesData = map(['C1', 'C2'], (s) =>
    region(
      ctx,
      sites.find((v) => v.id === s),
    ),
  )
  const routesData = map([-36, 0, 36], (z) =>
    span(7, (i) => {
      const Z = z + 2.05 * (i - 3)
      return travel(ctx, [
        [-45, Z],
        [45, Z],
      ])
    }),
  )
  const cross = map([-25, 0, 25], (x) =>
    travel(ctx, [
      [x, -36],
      [x, 36],
    ]),
  )
  const reference = sample(ctx, [-2, -24], [19, -24], 2, 4 / (0.94 * 0.9))
  assert(ctx.maxBound < 0.01)
  return {
    M: ctx.M,
    ...overviewData,
    sites: sitesData,
    lanes: routesData,
    cross,
    reference,
    maxBound: ctx.maxBound,
  }
}
const result = {
  baseline: '4c36f356d5e427ffa5d182416e9074bcf359ff8d',
  node: process.version,
  source: map(
    [
      'shape.mjs',
      'study.mjs',
      '../terrain.js',
      '../conditions.js',
      '../orders.js',
      '../cavalry.js',
      '../program.js',
      '../local.js',
    ],
    (k) =>
      createHash('sha256')
        .update(fs.readFileSync(file(k), 'utf8').replaceAll('\r\n', '\n'))
        .digest('hex'),
  ),
  sites,
  spawn: deployment(presets.standard),
  data: map(terrains, study),
}
const bytes =
  JSON.stringify(result, (_, x) => (typeof x === 'number' ? Math.round(x * 1e8) / 1e8 : x), 2) + '\n'
if (process.argv.includes('--write')) fs.writeFileSync(file('results.json'), bytes)
else
  assert.equal(
    bytes === fs.readFileSync(file('results.json'), 'utf8'),
    true,
    'Different geometry results, source or Node version',
  )
console.log(result.node, createHash('sha256').update(bytes).digest('hex'))
