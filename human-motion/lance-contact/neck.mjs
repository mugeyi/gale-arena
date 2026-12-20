// Conservative radial clearance in the actual shaft frame. Use triangles
// from the skinned horse, including the mane, poll, jaw and bridle.
import { Vector3 as V, Matrix4 } from 'three'
const cache = new WeakMap()
function shape(mesh) {
  const { geometry: g, skeleton } = mesh
  if (cache.has(g)) return cache.get(g)
  const { skinWeight: w, skinIndex: s } = g.attributes
  const neck = skeleton.bones.map((b) => /^(Neck|Mane|Head|Jaw|Ear|Bit)/.test(b.name))
  const selected = new Uint8Array(s.count)
  for (let i = 0; i < s.count; i++)
    for (let k = 0; k < 4; k++) if (w.getComponent(i, k) > 0 && neck[s.getComponent(i, k)]) selected[i] = 1
  const all = [],
    indices = new Set()
  for (let i = 0; i < g.index.count; i += 3) {
    const [a, b, c] = g.index.array.subarray(i, i + 3)
    if (!selected[a] && !selected[b] && !selected[c]) continue
    all.push(a, b, c)
    indices.add(a)
    indices.add(b)
    indices.add(c)
  }
  const data = { all, indices: [...indices], vertices: Array.from({ length: s.count }, () => new V()) }
  cache.set(g, data)
  return data
}
const edge = (a, b) => {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const t = Math.max(0, Math.min(1, -(a.x * dx + a.z * dz) / (dx * dx + dz * dz || 1)))
  return (a.x + t * dx) ** 2 + (a.z + t * dz) ** 2
}
function distance(a, b, c) {
  const x = a.x * b.z - a.z * b.x,
    y = b.x * c.z - b.z * c.x,
    z = c.x * a.z - c.z * a.x
  if ((x > 0 && y > 0 && z > 0) || (x < 0 && y < 0 && z < 0)) return 0
  return Math.min(edge(a, b), edge(b, c), edge(c, a))
}
function clip(poly, bound, side) {
  let prev = poly.at(-1)
  const out = []
  for (const point of poly) {
    const inside = side * (point.y - bound) >= 0
    if (inside !== side * (prev.y - bound) >= 0)
      out.push(prev.clone().lerp(point, (bound - prev.y) / (point.y - prev.y)))
    if (inside) out.push(point)
    prev = point
  }
  return out
}
function interval({ all, vertices }, lo, hi, radius) {
  let best = Infinity
  for (let i = 0; i < all.length; i += 3) {
    const a = vertices[all[i]],
      b = vertices[all[i + 1]],
      c = vertices[all[i + 2]]
    const x = Math.min(a.y, b.y, c.y),
      y = Math.max(a.y, b.y, c.y)
    if (x > hi || y < lo) continue
    if (x >= lo && y <= hi) best = Math.min(best, distance(a, b, c))
    else {
      let poly = [a, b, c]
      if (x < lo) poly = clip(poly, lo, 1)
      if (y > hi) poly = clip(poly, hi, -1)
      for (let j = 1; j + 1 < poly.length; j++) best = Math.min(best, distance(poly[0], poly[j], poly[j + 1]))
    }
  }
  return 1000 * (Math.sqrt(best) - radius)
}
export function clearance(horse, mat) {
  const mesh = horse.getObjectByName('Coat')
  const data = shape(mesh),
    frame = new Matrix4().copy(mat).invert().multiply(mesh.matrixWorld)
  for (const i of data.indices) mesh.getVertexPosition(i, data.vertices[i]).applyMatrix4(frame)
  // Max radii from build-weapons.py, including thicker sections at
  // the vamplate, grip and the socket of the spearhead.
  const shaft = interval(data, -1.035, 2.811, 0.036)
  const guard = interval(data, 0.125, 0.26, 0.12)
  const head = interval(data, 2.45, 2.811, 0.049)
  return { shaft, guard, head, clearance: Math.min(shaft, guard, head), triangles: data.all.length / 3 }
}
