// A side follow remembers its original viewing direction through a reversal.
// In a crowd it may rise and slide sideways by up to 18 degrees to see past
// the nearest horse. Only current public positions are used,
// never a replay lookahead or a command. Free orbit immediately releases it.
import { Vector3 } from 'three'
import { ground, clamp } from './sim.js'
import { renderFraction } from './view-motion.js'
import { ease } from './motion.js'

const V = Vector3
const tau = Math.PI * 2
const blend = (a, b, t) => a + (b - a) * t
function height(u, t) {
  if (u.mounted) return 1.68
  const age = t - (u.fall || u.dead)
  const rise = u.fall && (!u.dead || u.up) ? ease((t - u.stand + 13) / 13) : 0
  return blend(1.68, 0.55, ease((age - 1) / 12)) + 0.48 * rise
}
function nearby(b, u, base) {
  const near = []
  let pressure = 0
  for (const v of b.units) {
    if (u === v || (v.dead && b.tick - v.dead > 16)) continue
    const x = v.x - u.x,
      z = v.z - u.z
    if (Math.abs(x) > 14 || Math.abs(z) > 14) continue
    const dx = v.vx - u.vx,
      dz = v.vz - u.vz
    const contact = clamp(-(x * dx + z * dz) / (dx * dx + dz * dz + 0.001), 0, 0.54)
    const d = Math.hypot(x + contact * dx, z + contact * dz)
    if (d > 7.8) continue
    const seat = v.mounted
    const y = ground(v.x, v.z) - base
    const speed = Math.min(1, Math.hypot(dx, dz) / 4)
    const age = v.dead ? b.tick - v.dead : 0
    const top = (seat ? 2.72 : v.fall && !v.up ? height(v, b.tick) + 0.96 : 1.92) - 1.3 * ease(age / 14)
    const c = v.sign * Math.cos(v.a),
      s = v.sign * Math.sin(v.a)
    pressure += ease((4.1 - d) / 2.5) * (seat ? 1.12 : 0.8) * (1 - 0.6 * contact)
    function point(f, w, h, delay = 0, k = 1, floor = 0) {
      near.push({
        x: x + c * f + delay * dx,
        z: z + s * f + delay * dz,
        w,
        y: y + h,
        k,
        bottom: y + floor,
      })
    }
    point(0, seat ? 0.46 : 0.4, top)
    if (seat) {
      point(0.88, 0.44, 2.12, 0, 1, 0.7)
      point(1.24, 0.26, 2.01, 0, 1, 1.32)
      point(-0.66, 0.43, 1.54)
    }
    if (speed > 0.35 && d < 5) {
      point(0, seat ? 0.72 : 0.46, top, 0.19, 0.58 * speed)
      point(0, seat ? 0.82 : 0.54, top, 0.39, 0.35 * speed)
    }
  }
  return { near, pressure }
}
function pitch(view, dx, dz, y, recover) {
  const { near, pressure } = view
  const dense = ease(pressure / 5.8)
  const bottom = 0.265 + dense * 0.27 + recover * (0.1 + 0.21 * dense)
  let needed = bottom
  // A soft cone accommodates the helmet, shoulders and hands. Use the
  // near side of each blocking silhouette, not just its centre.
  for (const v of near) {
    if (v.bottom - v.y > -0.8) continue
    const along = v.x * dx + v.z * dz
    if (along < 0.12 || along > 6.6) continue
    const cross = Math.abs(v.z * dx - v.x * dz)
    const w = v.w + 0.29
    if (cross >= w) continue
    const factor = ease((w - cross) / 0.36) * ease((along - 0.12) / 0.33) * v.k
    const slope = Math.atan2(v.y + 0.09 - y, Math.max(0.12, along - 0.6 * v.w))
    needed = Math.max(needed, blend(bottom, Math.min(1.29, slope + 0.08), factor))
  }
  return needed
}
function parallax(view, dx, dz, y, tilt, previous) {
  if (tilt < 0.69) return 0
  // A horse's head may overhang the focus point. Raising the lens
  // alone in that case still places its silhouette across the subject.
  let best = Infinity,
    bank = 0
  const horizontal = Math.cos(tilt)
  const vertical = Math.sin(tilt)
  for (const a of [0, 0.145, -0.145, 0.31, -0.31]) {
    const lateral = Math.sin(a)
    const along = horizontal * Math.cos(a)
    const x = dx * along + dz * lateral,
      z = dz * along - dx * lateral
    const length = x * x + z * z
    const slope = vertical * Math.cos(a)
    let cost = 1.2 * Math.abs(a) + 1.35 * Math.abs(a - previous)
    for (const v of view.near) {
      if (v.k < 1 || Math.abs(v.x) > 3 || Math.abs(v.z) > 3) continue
      const u = (v.x * x + v.z * z) / length
      if (u <= 0 || u > 5) continue
      const t = clamp(u, (v.bottom - y - 0.18) / slope, (v.y - y - 0.18) / slope)
      if (t <= 0) continue
      const d = Math.hypot(v.x - x * t, v.z - z * t)
      cost += ease((v.w + 0.43 - d) / 0.57) * Math.min(1, t * 1.9)
    }
    if (cost < best) {
      best = cost
      bank = a
    }
  }
  return bank * ease((tilt - 0.69) / 0.27)
}
function choose(u, view, y, low) {
  let best = Infinity,
    chosen
  const facing = u.a + (u.sign === 1 ? 0 : Math.PI)
  const side = u.k === 4 ? 1 : -1
  for (const a of [1.3, 1.55, 1.82, 1.07, 2.06, 0.82, 2.37]) {
    for (const sign of [side, -side]) {
      const dir = (facing + a * sign) % tau
      const dx = Math.cos(dir),
        dz = Math.sin(dir)
      const tilt = pitch(view, dx, dz, y, low)
      const cost = tilt + 0.14 * Math.abs(a - 1.44) + (sign === side ? 0 : 0.038)
      if (cost < best) {
        best = cost
        chosen = { dx, dz, tilt }
      }
    }
  }
  return chosen
}
export function riderLens() {
  let frame,
    old = -Infinity,
    owner = -1,
    mark,
    target,
    bank = 0,
    goal = 0,
    slope = 0
  return (b, t, u, dt) => {
    const age = t - (u.fall || u.dead)
    const low = u.mounted ? 0 : ease(age / 9) * (u.up ? 1 - ease((t - u.stand) / 11) : 1)
    const y = height(u, t)
    const cut = !frame || u.id !== owner || Math.abs(dt) > 7
    if (cut || old !== b.tick || mark !== b) {
      const view = nearby(b, u, ground(u.x, u.z))
      old = b.tick
      owner = u.id
      mark = b
      if (cut) {
        frame = choose(u, view, y, low)
        slope = 0
        target = frame.tilt
      } else target = pitch(view, frame.dx, frame.dz, Math.min(y, height(u, t + 3)), low)
      // Wait until the initial drop is complete. Banking during the
      // descent is distracting and may put a new horse in the way.
      goal = u.mounted
        ? 0
        : ease((age - 11) / 5) * parallax(view, frame.dx, frame.dz, y, target, cut ? 0 : goal)
      if (cut) bank = goal
    }
    if (dt < 0) {
      frame.tilt = target
      bank = goal
      slope = 0
    }
    if (!cut && dt > 0) {
      // Critical damping in simulation time. Stepping or pausing does
      // not continue moving the camera, nor does a refresh-rate change.
      const n = Math.ceil(dt / 0.33)
      for (let i = 0; i < n; i++) {
        const h = dt / n,
          err = target - frame.tilt
        const speed = err > 0 ? 0.53 : 0.25
        slope += h * (speed * speed * err - 2 * speed * slope)
        bank += h * clamp((goal - bank) * 0.172, -0.037, 0.037)
        slope = clamp(slope, -0.05, 0.072)
        frame.tilt += h * slope
      }
    }
    const f = renderFraction(u, b, t)
    const x = blend(u.px ?? u.x, u.x, f),
      z = blend(u.pz ?? u.z, u.z, f)
    const span = 6.04 - (u.mounted ? 0 : ease(age / 24) * 0.92)
    const radius = span * Math.cos(frame.tilt) * Math.cos(bank)
    const lateral = span * Math.sin(bank)
    return {
      aim: new V(x, ground(x, z) + y, z),
      offset: new V(
        frame.dx * radius + frame.dz * lateral,
        span * Math.sin(frame.tilt) * Math.cos(bank),
        frame.dz * radius - frame.dx * lateral,
      ),
    }
  }
}
