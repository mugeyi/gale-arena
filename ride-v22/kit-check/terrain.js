export function ground(x, z) {
  return (
    0.52 * Math.sin(0.15 * x) * Math.sin(0.19 * z) +
    0.33 * Math.cos(0.24 * x + 0.11 * z) +
    0.0012 * z * z +
    0.00036 * x * x
  )
}

// Only positive grades reduce pace. Use the same central symmetry as the map.
export function uphill(x, z, dx, dz) {
  const length = Math.hypot(dx, dz)
  if (!length) return 1
  const rise = ground(x + dx / length, z + dz / length) - ground(x, z)
  return 1 - Math.min(0.18, Math.max(0, rise - 0.025) * 1.1)
}
