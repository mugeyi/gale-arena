// Reproducible CPU reference for the isolated renderer and collision grid.
import { surface } from './profile.mjs'
export const model = 'ridge-4096-poly24-um10'
export const grid = 4096
const um = (x) => Math.sign(x) * Math.round(Math.abs(x) * 1e6)
const fixed = (x) => Math.sign(x) * Math.round(Math.abs(x) * 1e7)
export function track(a, g) {
  const h = g(a.sx, a.sz) + (a.riding ? 2.18 : 1.44),
    dy = g(a.x, a.z) + 1 - h
  const N = a.end - a.start,
    arc = 0.01225 * N * N,
    dx = a.x - a.sx,
    dz = a.z - a.sz
  return (f) => ({
    x: a.sx + f * dx,
    z: a.sz + f * dz,
    y: h + dy * f + arc * f * (1 - f),
    slope: dy + arc * (1 - 2 * f),
  })
}
export function reference(map) {
  if (!['A', 'C1'].includes(map)) throw Error('map')
  return surface(map)
}
export function solve(a, map, seq) {
  const g = reference(map)
  const sign = Math.sign(a.sx || a.sz || a.x || a.z) || 1
  const [x, z, X, Z] = [a.sx, a.sz, a.x, a.z].map((p) => fixed(p) * sign)
  let num = 1,
    den = 1
  for (const [start, end, max] of [
    [x, X, 720000000],
    [z, Z, 480000000],
  ]) {
    if (Math.abs(start) > max) throw Error('origin')
    if (Math.abs(end) <= max) continue
    const n = max - start * Math.sign(end),
      d = Math.abs(end - start)
    if (BigInt(n) * BigInt(den) < BigInt(d) * BigInt(num)) {
      num = n
      den = d
    }
  }
  const b = num / den,
    N = a.end - a.start
  const path = track({ ...a, sx: x / 1e7, sz: z / 1e7, x: X / 1e7, z: Z / 1e7 }, g)
  const M =
    ((map === 'A' ? 0.056 : 0.056 + (6 * 2.2) / 7.5 ** 2) * (((X - x) / 1e7) ** 2 + ((Z - z) / 1e7) ** 2) +
      0.0245 * N * N) *
    b *
    b
  let evals = 2
  function gap(j) {
    const p = path(b * (j / grid))
    evals++
    return p.y - g(p.x, p.z)
  }
  function search(i, j, l, r) {
    if (Math.min(l, r) > (M * ((j - i) / grid) ** 2) / 8 + 0.00001) return 0
    if (j - i === 1) return um(r) <= -10 ? j : 0
    const k = (i + j) / 2,
      v = gap(k)
    return search(i, k, l, v) || search(k, j, v, r)
  }
  const j = b ? search(0, grid, gap(0), gap(grid)) : 0
  if (!j) return { seq, evals, cut: null }
  const n = num * j,
    d = den * grid,
    p = path(n / d)
  if (!Number.isSafeInteger(n * N) || !Number.isSafeInteger(d)) throw Error('ratio')
  const tick = a.start + Number((BigInt(n) * BigInt(N) + BigInt(d) - 1n) / BigInt(d))
  return { seq, evals: evals + 1, cut: { j, n, d, tick, x: p.x * sign, y: g(p.x, p.z), z: p.z * sign } }
}
