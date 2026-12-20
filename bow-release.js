import { Vector3 as V } from 'three'
import { ease } from './motion.js'

// WeaponR is the nock, WeaponL the grip. In the bow frame +X is downrange.
// The first 46 mm of the 689 mm arrow are the head. Keep the rest on wood.
export const arrowLength = 0.689
export const drawLength = 0.61
export const arrowRest = () => new V(0, 0.054, -0.042)
export const drawAxis = (mounted, yaw) =>
  new V(1, mounted ? -0.123 + 0.022 * Math.sin(yaw) ** 2 : -0.052, -0.01).normalize()

// W opens the fingers. The string keeps pushing the nock until brace
// height, then oscillates freely. Evaluate from the fixed-step clock even
// if playback starts midway through the stroke. Never sample a future hit.
export const pushTime = 0.64
export function pushOff(age, bow, axis, braceX, aim, pace, support) {
  const stroke = drawLength + braceX / axis.x
  // Lower horizontal speed on lofted shots and a longer power stroke
  // on the short bow both delay separation from the string.
  const duration =
    support?.duration ?? Math.min(0.84, Math.max(pushTime, Math.sqrt(stroke / Math.max(0.1, pace))))
  const u = age / duration
  const free = ease((age - duration) / (1 - duration))
  const rest = arrowRest().applyMatrix4(bow)
  // Pivot about the rest as the bow straightens. The shot direction
  // becomes available at W, never during the draw.
  const line = axis.clone().transformDirection(bow).lerp(aim, ease(u)).normalize()
  const start = support ? 0.035 : 0.32
  const distance = Math.min(1, u * (start + (1 - start) * u))
  const string = rest.addScaledVector(line, stroke * distance - drawLength)
  return { line, string, free, duration, tension: 1 - distance, speed: (stroke * 1.68) / duration }
}

// Join the physical push to the existing flight at W+1. A lofted shot
// can travel barely more than the stroke in that step. Limit both Hermite
// tangents together so the tip doesn't shoot past its destination and reverse.
export function releaseArrow(shot, age, center, aim, velocity) {
  const { line, free, string, speed, duration } = shot
  const start = string.clone().addScaledVector(line, arrowLength)
  aim.lerp(line, 1 - free).normalize()
  if (age <= duration) return center.copy(start)
  const span = 1 - duration,
    t = (age - duration) / span
  if (shot.guided) return center.copy(shot.guided)
  const end = center.clone().addScaledVector(velocity, 1 - age)
  const distance = Math.max(0, end.clone().sub(start).dot(line))
  const scale = Math.min(span, (3 * distance) / (speed + Math.max(0, velocity.dot(line))))
  return center
    .lerpVectors(start, end, free)
    .addScaledVector(line, speed * scale * t * (1 - t) ** 2)
    .addScaledVector(velocity, -scale * t * t * (1 - t))
}

// Full-draw poses sampled in the shooter's frame (X downrange, Y up,
// Z across). Rest, left canter and right draw, in metres. Keep the arms
// on the chosen side of the face before the fingers open.
const mounted = [
  [
    [0.787, 2.104, 0.142],
    [0.86, 2.184, 0.114],
    [0.787, 2.095, 0.07],
  ],
  [
    [0.807, 2.084, 0.058],
    [0.803, 2.091, 0.035],
    [0.868, 2.101, -0.046],
  ],
  [
    [0.794, 2.094, 0.181],
    [0.86, 2.164, 0.183],
    [0.838, 2.097, 0.106],
  ],
]
const standing = [
  [0.774, 1.386, 0.088],
  [0.781, 1.387, 0.086],
]
export function drawPoint(u, end, yaw, speed) {
  const riding = u.k === 4
  const index = (u.idx + Math.floor(end / (riding ? 56 : 58))) % (riding ? 3 : 2)
  if (!riding) return new V(...standing[index])
  const [idle, left, right] = mounted[index]
  const side = yaw < 0 ? right : left
  const mix = yaw < 0 ? Math.min(1, -yaw / 0.1344, speed / 0.8) : Math.min(1, yaw / 1.5583, speed / 4.9)
  return new V(...idle).lerp(new V(...side), mix)
}

// Resolve the bow hand before IK. After the fingers open, let it absorb
// the horse's travel so the rest stays under the shaft. Blend into flight
// from the pose, keeping the same nock and arrow length throughout.
export function supportGrip(launch, age, draw, frame, axis, grip) {
  const { arrow: a, path, brace } = launch
  const { x, z, range, h, dy, rise, aim, dt } = path
  const start = new V(a.sx + (x * 0.72) / range, h, a.sz + (z * 0.72) / range)
  const ray = axis.clone().transformDirection(frame)
  const setback = Math.max(0, draw.clone().sub(start).dot(ray))
  const pace = (range - 0.72) / dt
  const stroke = drawLength + brace / axis.x
  // The flight origin can sit behind a fully extended arrow. Release
  // its longitudinal offset progressively so the nock never backs up.
  const position = (t) => {
    const f = t / dt
    const along = f + ((1 - f) * 0.72) / range
    return new V(a.sx + x * along, h + dy * f + rise * f * (1 - f), a.sz + z * along)
      .lerp(draw, 1 - t)
      .addScaledVector(ray, (setback + 0.012) * t * (1 - t) ** 6)
  }
  const duration = Math.min(
    0.84,
    Math.max(pushTime, (setback + Math.sqrt(setback ** 2 + 4 * pace * stroke)) / (2 * pace)),
  )
  const shot = pushOff(age, frame, axis, brace, aim, pace, { duration })
  const adjust = position(Math.min(age, duration)).sub(shot.string).addScaledVector(shot.line, -arrowLength)
  grip.copy(adjust.add(new V().setFromMatrixPosition(frame)))
  return { tip: position(age), duration, free: shot.free }
}
