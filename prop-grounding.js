// Terrain contacts for props in a falling pose. The palm, weapon and
// holder share one slot. Rotate the slot around the grip, never pull a
// shaft through a hand. These transforms stay in the view layer.
import { Vector3 as V, Euler, Quaternion } from 'three'
import { ground, clamp } from './sim.js'
import { tipOfBow } from './bow-mesh.js'
const [bx, by] = tipOfBow(4)
const extents = {
  pole: [
    [0, -1.035, 0.032],
    [0, 2.811, 0.031],
  ],
  bow: [
    [bx, -by, 0.036],
    [bx, by, 0.036],
  ],
  blade: [[0, 0.826, 0.021]],
  captain: [[0.152, 0.933, 0.021]],
}
function axes(frame, slot) {
  const [z, x = 0, y = 0] = slot.r
  const parent = new Quaternion().setFromRotationMatrix(frame)
  const rotation = parent.clone().multiply(new Quaternion().setFromEuler(new Euler(x, y, z, 'YZX')))
  return { parent, rotation }
}
function restHeight(x, band = 0.046) {
  return x < -band ? 0 : x >= band ? x : (x + band) ** 2 / (4 * band)
}
export function propFloor(frame, slot, key, stowed = false) {
  const origin = new V(...slot.p).applyMatrix4(frame)
  const base = ground(origin.x, origin.z)
  if (key !== 'pole' && origin.y > base + 1.22) return slot
  const { parent, rotation } = axes(frame, slot)
  let lift = stowed ? restHeight(base + (key === 'bow' ? 0.18 : 0.069) - origin.y) : 0
  origin.y += lift
  let rotated = false
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    for (const [x, y, margin] of extents[key]) {
      const end = new V(x, y, 0).applyQuaternion(rotation)
      const h = ground(origin.x + end.x, origin.z + end.z)
      const need = h + margin - origin.y - end.y
      const dy = pass === 0 ? restHeight(need, 0.081) : Math.max(0, need)
      if (dy < 0.0002) continue
      // Find the shortest rotation that clears this end. Solve again
      // after its horizontal projection moves over a slope.
      const length = end.length()
      const angle =
        Math.asin(clamp((end.y + dy) / length, -1, 1)) - Math.asin(clamp(end.y / length, -1, 1))
      const axis = new V(-end.z, 0, end.x)
      if (axis.lengthSq() < 1e-9) axis.set(0, 0, 1)
      rotation.premultiply(new Quaternion().setFromAxisAngle(axis.normalize(), angle))
      rotated = moved = true
    }
    if (!moved) break
  }
  if (!rotated && !lift) return slot
  const r = new Euler().setFromQuaternion(parent.invert().multiply(rotation), 'YZX')
  const p = lift ? origin.applyMatrix4(frame.clone().invert()).toArray() : slot.p
  return { ...slot, p, r: [r.z, r.x, r.y] }
}
export function shieldFloor(frame, slot) {
  const p = new V(...slot.p).applyMatrix4(frame)
  if (p.y - ground(p.x, p.z) > 0.55) return slot
  const { rotation } = axes(frame, slot)
  const normal = new V(1, 0, 0).applyQuaternion(rotation)
  const radius = Math.sqrt(Math.max(0, 1 - normal.y ** 2)) * 0.288
  const h = ground(p.x, p.z) + radius + Math.max(0.004, -normal.y * 0.083) + 0.024
  const lift = restHeight(h - p.y)
  if (!lift) return slot
  p.y += lift
  return { ...slot, p: p.applyMatrix4(frame.clone().invert()).toArray() }
}
