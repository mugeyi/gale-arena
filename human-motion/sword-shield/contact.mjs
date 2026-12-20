// Probe the rendered triangle soup, both sides of each face. A centre
// ray and each sharpened line are independent of the collision tables.
import { Ray, Vector3 as V } from 'three'
const cache = new WeakMap()
function triangles(g) {
  if (!cache.has(g)) {
    const pts = Array.from({ length: g.attributes.position.count }, (_, i) =>
      new V().fromBufferAttribute(g.attributes.position, i),
    )
    cache.set(g, g.index ? Array.from(g.index.array, (i) => pts[i]) : pts)
  }
  return cache.get(g)
}
export function pierces(shield, start, end) {
  const inv = shield.mat.clone().invert()
  const a = start.clone().applyMatrix4(inv),
    b = end.clone().applyMatrix4(inv)
  const d = b.sub(a),
    length = d.length()
  const ray = new Ray(a, d.normalize()),
    pt = new V()
  if (ray.distanceSqToPoint(new V()) > 0.46 ** 2) return false
  const tri = triangles(shield.mesh.geometry)
  for (let i = 0; i < tri.length; i += 3)
    if (ray.intersectTriangle(tri[i], tri[i + 1], tri[i + 2], false, pt) && pt.distanceTo(a) < length)
      return true
  return false
}
const reach = Math.hypot(0.152, 0.933)
const shape = [
  [0.105, 0.034],
  [0.206, 0.032],
  [0.535, 0.026],
  [0.755, 0.02],
  [0.863, 0.013],
  [reach, 0.0003],
]
export function inspectBlade(f, shield) {
  const p = (t, r) =>
    new V((t * 0.152 + r * 0.933) / reach, (t * 0.933 - r * 0.152) / reach, 0).applyMatrix4(f.blade)
  const grip = p(0, 0),
    tip = p(reach, 0),
    inv = shield.mat.clone().invert()
  const a = grip.clone().applyMatrix4(inv),
    b = tip.clone().applyMatrix4(inv)
  const t = (0.055 - a.x) / (b.x - a.x)
  const rim = t > 0 && t < 1 ? Math.hypot(a.y + t * (b.y - a.y), a.z + t * (b.z - a.z)) - 0.435 : null
  const rail = (sign) => {
    let last
    for (const [d, r] of shape) {
      const pt = p(d, sign * r)
      if (last && pierces(shield, last, pt)) return true
      last = pt
    }
    return false
  }
  return { centre: pierces(shield, p(0.105, 0), tip), edge: rail(1), back: rail(-1), rim }
}
