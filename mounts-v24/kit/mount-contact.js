// Abstract, top-down contact model. The battle already decided whether
// it touched a mounted unit. Subregions split one contact, never multiply it.
// These coordinates are local to that unit, independent of team and camera.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const snap = (x) => Math.round(x * 1e5) / 1e5 || 0
function local(v, dx, dz) {
  const c = v.sign * Math.cos(v.a),
    s = v.sign * Math.sin(v.a)
  return [snap(dx * c + dz * s), snap(dz * c - dx * s)]
}
export function arrowPoint(v, a) {
  return local(v, a.x - v.x, a.z - v.z)
}
export function closePoint(u, v, reach) {
  const dx = u.x - v.x,
    dz = u.z - v.z,
    d = Math.max(0.001, Math.hypot(dx, dz))
  const x = dx / d,
    z = dz / d
  const depth = clamp(0.37 + 0.53 * (d / reach - 0.8) + (u.mounted ? -0.04 : 0.035), 0.21, 0.59)
  const bend = clamp(u.sign * (x * Math.sin(u.a) - z * Math.cos(u.a)) * (d - depth) * 0.66, -0.57, 0.57)
  return local(v, x * depth - z * bend, z * depth + x * bend)
}
export function recipient([x, z], span = 0.43) {
  // Central ellipse wins ties against front and rear lobes.
  // Lateral displacement favours the central silhouette.
  const person = (x / span) ** 2 + (z / 0.5) ** 2
  const body = Math.min(((x - 0.65) / 0.36) ** 2, ((x + 0.63) / 0.34) ** 2) + (z / 0.39) ** 2
  return body < person ? 'mount' : 'rider'
}
