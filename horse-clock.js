import { recordMarch, copyMarch } from './locomotion.js'
// Visual history lives outside the match and the serialized replay.
const cycles = new WeakMap()
export const strides = { Idle: 0, Walk: 1.48, Trot: 2.19, Canter: 3.07, Gallop: 3.81 }
const names = Object.keys(strides)
const bands = [
  [0.04, 0.68],
  [1.72, 2.55],
  [3.1, 4.12],
  [4.96, 6.03],
]
export function gaitWeights(speed) {
  for (let i = 0; i < bands.length; i++) {
    const [low, high] = bands[i]
    if (speed < low) return [[names[i], 1]]
    if (speed < high) {
      const x = (speed - low) / (high - low),
        f = x * x * (3 - 2 * x)
      return [
        [names[i], 1 - f],
        [names[i + 1], f],
      ]
    }
  }
  return [['Gallop', 1]]
}
export function sampleStride(b) {
  for (const u of b.units) {
    if (u.k < 3 && !u.dead) recordMarch(u, b.tick)
    if (u.k < 3 || u.dead || u.mounted === false) continue
    const prev = cycles.get(u)
    if (prev?.tick === b.tick) continue
    const delta = Math.max(0, u.path - (prev?.path ?? 0))
    const speed = Math.hypot(u.vx, u.vz)
    const v = 0.55 * speed + 0.29 * (prev?.speed ?? speed) + 0.16 * (prev?.last ?? speed)
    let span = 0
    for (const [name, w] of gaitWeights(v)) span += w * strides[name]
    const start = prev?.end ?? 0
    cycles.set(u, {
      tick: b.tick,
      start,
      end: start + delta / Math.max(0.82, span),
      speed,
      last: prev?.speed ?? speed,
      path: u.path,
    })
  }
}
export function copyStride(from, to) {
  for (let i = 0; i < from.units.length; i++) {
    copyMarch(from.units[i], to.units[i])
    const state = cycles.get(from.units[i])
    if (state) cycles.set(to.units[i], state)
  }
}
export function strideAt(u, tick, f) {
  const a = cycles.get(u)
  if (a?.tick === tick) return a.start + f * (a.end - a.start)
}
