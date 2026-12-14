import data from './motion-data.js'
const unit = (x) => Math.min(1, Math.max(0, x))
export function ease(x) {
  x = unit(x)
  return x * x * (3 - 2 * x)
}
const rest = Object.freeze(Array(12).fill(0))
// Local, additive channels. Rewind and pause never require a previous animation state.
export function gesture(k, id, end, pre, t, fade = 1) {
  const dt = t - end,
    recovery = [13, 12, 16, 10, 15, 14][k]
  if (!(dt > -pre && dt < recovery) || !fade) return rest
  const frame = 30 + (30 * dt) / (dt < 0 ? pre : recovery)
  const key = Math.floor(frame)
  const variant = (id + Math.floor(end / 7)) & 1
  const base = ((k * 2 + variant) * 61 + key) * 12
  const out = []
  for (let j = base; j < base + 12; j++)
    out.push((data[j] + (data[j + 12] - data[j]) * (frame - key)) * fade * 0.0001)
  return out
}
export function impacts(b) {
  const recent = new Map()
  for (let i = b.events.length - 1; i >= 0; i--) {
    const [tick, kind, from, to, n] = b.events[i]
    if (tick < b.tick - 10) break
    if (!n || recent.has(to)) continue
    const v = b.units[to],
      u = b.units[from]
    if (!v || !u) continue
    const lateral = Math.sin(Math.atan2(u.z - v.z, u.x - v.x) - v.a) * v.sign
    recent.set(to, { block: kind.includes('block'), lateral, weight: Math.min(1.25, 0.42 + n / 50) })
  }
  return recent
}
export function reaction(age) {
  return ease(age / 1.65) * (1 - ease((age - 1.65) / 7))
}
export function handOnShaft(x, y, z, pitch, yaw, length) {
  return [
    x - length * Math.sin(pitch) * Math.cos(yaw),
    y + length * Math.cos(pitch),
    z + length * Math.sin(pitch) * Math.sin(yaw),
  ]
}
