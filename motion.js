import data from './motion-data.js'
const unit = (x) => Math.min(1, Math.max(0, x))
export function ease(x) {
  x = unit(x)
  return x * x * (3 - 2 * x)
}
const rest = Object.freeze(Array(12).fill(0))
export function sweepVariant(id, end) {
  return (((id + Math.floor((end + 10) / 43)) % 3) + 3) % 3
}
// Local, additive channels. Rewind and pause never require a previous animation state.
export function gesture(k, id, end, pre, t, fade = 1) {
  const dt = t - end,
    recovery = [13, 12, 16, 10, 15, 14][k]
  if (!(dt > -pre && dt < recovery) || !fade) return rest
  let phase = dt / (dt < 0 ? pre : recovery)
  const variant = k === 0 ? sweepVariant(id, end) : (id + Math.floor(end / 7)) & 1
  if (k === 0) {
    // Start the low cut earlier. Its tip has the longest way to travel
    // through the guard. All three cuts still pass key 30 at contact.
    if (dt < 0) {
      const lead = [0.43, 0.39, 0.58][variant]
      phase -= lead * phase * (phase + 1)
    } else {
      const carry = variant === 2 ? 0.69 : 0.9
      phase *= carry + (1 - carry) * phase
    }
  }
  const frame = 30 + 30 * phase
  const key = Math.floor(frame)
  const clip = variant === 2 ? 12 : k * 2 + variant
  const base = (clip * 61 + key) * 12
  const out = []
  for (let j = base; j < base + 12; j++)
    out.push((data[j] + (data[j + 12] - data[j]) * (frame - key)) * fade * 0.0001)
  return out
}
// Each event has its own continuous recoil envelope. A new hit must not
// truncate another reaction while the display time is between simulation steps.
export function impacts(b, t = b.tick, settle = 0) {
  const recent = new Map()
  for (let i = b.events.length - 1; i >= 0; i--) {
    const [tick, kind, from, to, n, , , horse] = b.events[i]
    if (tick < t - 10) break
    if ((!n && !horse) || tick > t) continue
    const v = b.units[to],
      u = b.units[from]
    if (!v || !u) continue
    const a = recent.get(to) ?? { block: false, guard: 0, weight: 0, lateral: 0 }
    const block = kind.includes('block')
    const recoil = reaction(t + (v.dead ? settle : 0) - tick)
    if (horse) a.mount = Math.max(a.mount ?? 0, recoil * Math.min(1, 0.37 + horse / 56))
    const strength = recoil * Math.min(1.25, 0.42 + (horse || n) / 50) * (block ? 0.36 : horse ? 0.24 : 1)
    const lateral = Math.sin(Math.atan2(u.z - v.z, u.x - v.x) - v.a) * v.sign
    const total = a.weight + strength
    if (!block && strength > (a.peak ?? 0)) {
      a.peak = strength
      a.hitTick = tick
    }
    if (total > 0) a.lateral = (a.lateral * a.weight + strength * lateral) / total
    a.weight = total
    if (block) {
      if (recoil > a.guard) a.guardTick = tick
      a.guard = Math.max(a.guard, recoil)
      a.block = true
    }
    recent.set(to, a)
  }
  for (const a of recent.values()) a.weight = Math.min(a.weight, 1.18)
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
