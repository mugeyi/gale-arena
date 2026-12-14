import * as T from 'three'
import { clamp } from './sim.js'
const V = T.Vector3
// Solve the targets in pelvis space, exactly matching the rotations used by
// the near skinned torso. Coordinates are identical for both quality tiers.
export function upperBody(frame, pose, turn, power, phase, hit, rest, fold) {
  const chest = new T.Euler(
    0.022 * power * Math.cos(phase) + 0.58 * pose.lift,
    turn,
    0.017 * rest + 0.09 * hit - 0.18 * pose.lift,
  )
  pose.shoulders = new T.Quaternion()
    .setFromRotationMatrix(frame)
    .multiply(new T.Quaternion().setFromEuler(chest))
  const shoulder = (side) => {
    const p = new V(0, 0.372, side * 0.245)
    p.applyEuler(chest)
    p.y += 0.04
    return p.applyMatrix4(frame)
  }
  const right = shoulder(1),
    left = shoulder(-1)
  const a = new V(...pose.right.p),
    b = new V(...pose.left.p)
  a.y -= 0.06 * fold
  b.y -= 0.06 * fold
  a.x -= 0.14 * fold
  b.x -= 0.14 * fold
  pose.right.start = right.toArray()
  pose.left.start = left.toArray()
  pose.right.p = a.toArray()
  pose.left.p = b.toArray()
  fitGrips(pose)
  return chest
}
export function fitGrips(pose) {
  const right = new V(...pose.right.start),
    left = new V(...pose.left.start)
  const a = new V(...pose.right.p),
    b = new V(...pose.left.p)
  // Keep both grips rigid even when projecting unreachable targets into reach.
  const link = pose.linked
  const delta = new V()
  for (let j = 0; j < (link ? 5 : 1); j++) {
    const d = limit(a, right, delta)
    if (link) b.add(delta)
    const e = limit(b, left, delta)
    if (link) a.add(delta)
    if (d + e < 1e-7) break
  }
  pose.right.p = a.toArray()
  pose.left.p = b.toArray()
}
const armReach = 0.623
function limit(p, shoulder, change) {
  change.subVectors(shoulder, p)
  const length = change.length()
  const excess = Math.max(0, length - armReach)
  change.multiplyScalar(excess / Math.max(0.001, length))
  p.add(change)
  return excess
}
export function elbow(start, end, side, open, rod) {
  const from = new V(...start),
    to = new V(...end)
  const dir = to.sub(from),
    len = dir.length()
  dir.normalize()
  const back = rod ? -0.77 : -0.61
  const pole = new V(back, -1 + 0.74 * open, side * (0.46 + 0.76 * open))
  // Parallel-transport a bend frame from a stable reference direction.
  // Projecting a fixed pole onto the *current* direction can flip the elbow.
  const reference = rod && side === -1 ? new V(0.84, -0.17, 0.49) : new V(0.88, -0.23, 0.46 * side)
  reference.normalize()
  pole.addScaledVector(reference, -reference.dot(pole))
  pole.applyQuaternion(new T.Quaternion().setFromUnitVectors(reference, dir))
  const upper = 0.311,
    lower = 0.318
  const along = clamp((upper * upper - lower * lower + len * len) / (2 * Math.max(len, 0.001)), 0, upper)
  const bend = Math.sqrt(Math.max(0, upper * upper - along * along))
  return from.addScaledVector(dir, along).addScaledVector(pole.normalize(), bend).toArray()
}
