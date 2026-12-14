// Offline study only. No world, simulation, strategy execution or render hooks.
import { ground } from '../terrain.js'
export const sites = [
  { id: 'C1', x: 32, z: -10, nx: 8 / Math.sqrt(65), nz: 1 / Math.sqrt(65), a: 7.5, b: 15, H: 2.2 },
  { id: 'C2', x: 10, z: -17, nx: 12 / 13, nz: -5 / 13, a: 10, b: 15, H: 2.8 },
]
export const terrains = ['A', 'C1', 'C2']
export function local({ x, z, nx, nz }, u, v = 0) {
  return [x + u * nx - v * nz, z + u * nz + v * nx]
}
export function surface(id) {
  if (id === 'A') return ground
  const { x, z, nx, nz, a, b, H } = sites.find((s) => s.id === id)
  function rise(dx, dz) {
    const q = 1 - ((dx * nx + dz * nz) / a) ** 2 - ((dz * nx - dx * nz) / b) ** 2
    return q > 0 ? H * q * q * q : 0
  }
  return (X, Z) => ground(X, Z) + (rise(X - x, Z - z) + rise(X + x, Z + z))
}
export function slope(g, x, z) {
  const dx = (g(x + 0.01, z) - g(x - 0.01, z)) / 0.02,
    dz = (g(x, z + 0.01) - g(x, z - 0.01)) / 0.02
  return [dx, dz, Math.hypot(dx, dz)]
}
export const curvature = (id) => {
  const s = sites.find((s) => s.id === id)
  return 0.056 + (s ? (6 * s.H) / s.a ** 2 : 0)
}
export const routes = (s) => {
  const p = (u, v) => local(s, u, v),
    start = p(16, 6),
    end = p(-16, 6)
  return { direct: [start, end], over: [start, p(0, 0), end], around: [start, p(8, 17), p(-8, 17), end] }
}
export const shots = (s) => ({ start: local(s, 8), target: local(s, -8), flank: local(s, -6, 14) })
