import { pikeRank } from './combat-clips.js'
import { gripSpace } from './pike-grip.js'
// A short, read-only history for interpolation. No fields are added to simulation state.
// The keys are unit identities, so abandoned matches and replay cursors are collectible.
import { step, wrap, clamp, hz } from './sim.js'
import {sampleStride} from './horse-clock.js'
const history = new WeakMap()
// Formation and grip space depend on the fixed simulation state only.
// Interpolation, weapon travel and grip adjustment still run every draw.
// The same observation becomes history immediately before advancing a tick.
const pikeSamples = new WeakMap()
function pikeSample(b, u) {
  let sample = pikeSamples.get(u)
  if (sample?.tick !== b.tick || sample.units !== b.units) {
    sample = {
      tick: b.tick,
      units: b.units,
      rank: pikeRank(u, b.units, +!!u.braced || Math.min(1, (u.setTicks || 0) / 6)),
      grip: gripSpace(u, b.units),
    }
    pikeSamples.set(u, sample)
  }
  return sample
}
export function currentGrip(b, u) {
  return pikeSample(b, u).grip
}
// Include a short lead-in for the turning and fall animation when scrubbing.
const windowSize = 32
// Read only the matching fixed step, including after a replay seek.
export function trailSample(u, tick) {
  const sample = history.get(u)?.[tick % windowSize]
  return sample?.tick === tick ? sample : undefined
}
// The lower body switches from thrust to walk using actual displacement.
// A whole-tick jump here also rotates both wrists in the middle of recovery.
const travelled = u => Math.hypot(u.x - (u.px ?? u.x), u.z - (u.pz ?? u.z)) * hz
export function travelSpeed(u, tick, f) {
  const now = travelled(u)
  if (u.k !== 1) return now
  const last = trailSample(u, tick - 1)?.travelSpeed ?? now
  return last + f * (now - last)
}
// Start/stop detection uses eight candidates. Its nested lookback still
// reads the full history ring; cancellation and smoothing need fewer.
const motionDepth = 8
const rotation = new WeakMap()
const viewAngle = (u) => wrap((u.look ?? u.a) - u.a)
function saddleAim(u, ring, tick, ago) {
  // Reconstruct from a finite window, never from the last rendered frame.
  // In the unconstrained direction ordinary motion tracks the sight line
  // exactly. Crossing the back meridian takes multiple fixed steps.
  let pose = 0
  for (let n = ago + 19; n >= ago; n--) {
    const instant = tick - n
    const h = n ? ring?.[(instant + windowSize) % windowSize] : u
    if (!h || (n && h.tick !== instant)) continue
    const offset = n ? h.lookAngle : viewAngle(u)
    if (offset === undefined) continue
    const end = n ? h.end : u.animEnd
    // Keep the same shoulder after reaching for the arrow. A target
    // moving across the back may cross the angle seam twice in one draw.
    const set = end - 9
    let goal = offset
    if (h.pre === 13 && instant > set && instant <= end + 3 && Math.abs(offset) > 1.91) {
      const start = ring?.[(set + windowSize) % windowSize]
      // A turn can also reach the rear meridian *during* the draw,
      // after a fairly ordinary starting angle. Keep the shoulder the
      // rider has already committed to, including the first flight step.
      const shoulder = start?.tick === set && Math.abs(start.lookAngle) > 2.1 ? start.lookAngle : pose
      if (Math.abs(shoulder) > 2.1 && shoulder * offset < 0) {
        goal = Math.sign(shoulder) * Math.min(4.4, 2 * Math.PI - Math.abs(offset))
      }
    }
    const error = goal - pose
    pose += 0.9 * clamp(error, -0.42, 0.42) + 0.1 * error
  }
  return pose
}
export function riderAim(u, tick, f) {
  const t = u.dead || tick
  const age = u.dead ? tick - t : 0
  if (age > 6) return 0
  let r = rotation.get(u)
  if (r?.tick !== t) {
    const ring = history.get(u)
    const now = saddleAim(u, ring, t, 0)
    const prior = ring ? saddleAim(u, ring, t, 1) : now
    r = { tick: t, prior, now }
    rotation.set(u, r)
  }
  const w = clamp((age - 1 + f) / 5, 0, 1)
  return (r.prior + (r.now - r.prior) * f) * (1 - w * w * (3 - 2 * w))
}
// Split a rearward look between the trunk and the lifted arms. No need to
// twist the entire upper body all the way around as the horse turns.
export const saddleYaw = (aim) => 0.685 * aim + 0.29 * Math.sin(aim)
export const riderTurn = (u, tick, f) => saddleYaw(riderAim(u, tick, f))
// Once the last displacement has played out, a casualty must no longer
// repeat that displacement at the beginning of every new simulation step.
export function renderFraction(u, b, t) {
  return u.dead && b.tick > u.dead ? 1 : clamp(t - b.tick + 1, 0, 1)
}
const spaces = new WeakMap()
function clearance(b, u) {
  if (u.k !== 0 && u.k !== 1 && u.k !== 3 && !u.secondary) return 8
  const record = spaces.get(u)
  if (record?.tick === b.tick) return record.value
  const c = u.sign * Math.cos(u.a),
    s = u.sign * Math.sin(u.a)
  let gap = 8,
    mountAhead = false
  for (let j = 0; j < b.units.length; j++) {
    const v = b.units[j]
    if (v.team === u.team || (v.dead && b.tick > v.dead + 12)) continue
    const dx = v.x - u.x,
      dz = v.z - u.z
    if (Math.abs(dx) > gap || Math.abs(dz) > gap) continue
    const d = Math.hypot(dx, dz),
      forward = (c * dx + s * dz) / Math.max(0.01, d)
    const back = clamp((0.48 - forward) / 1.48, 0, 1)
    const cost = d + 2.25 * back * back * (3 - 2 * back) + (v.dead ? 0.38 * (b.tick - v.dead) : 0)
    if (cost < gap) {
      gap = cost
      mountAhead = !!v.mounted
    }
  }
  spaces.set(u, { tick: b.tick, value: gap, mountAhead })
  return gap
}
// The simulator clears forward speed on release. Keep interpolating
// the travel already completed on that tick in the camera and gait.
function frameSpeed(b, u) {
  return b.mounts?.[u.mount]?.exit === b.tick && b.tick
    ? Math.hypot(u.x - u.px, u.z - u.pz) * 20
    : Math.hypot(u.vx, u.vz)
}
export function releaseMotion(b, u, h) {
  const ring = history.get(u),
    age = b.tick - h.exit
  if (age > 13 || !ring) return { speed: h.speed, bend: 0 }
  let speed = 0,
    bend = 0
  for (let i = 0; i < 3; i++) {
    const at = h.exit - i,
      past = ring[(at + windowSize) % windowSize],
      w = [0.55, 0.29, 0.16][i]
    if (at === b.tick) {
      speed += w * frameSpeed(b, u)
      bend += w * wrap(u.a - (u.pa ?? u.a))
    } else if (past?.tick === at) {
      speed += w * past.speed
      bend += w * past.turn
    } else speed += w * h.speed
  }
  return { speed, bend }
}
// A finished spectator tape can supply the exact next state. Live battles
// and normal replays always advance through the shared fixed-step engine.
export function stepView(b, advance = step) {
  if (b.result) return
  const contacts = new Map()
  for (const note of b.notes) {
    if (!note.hit && note.code !== 'yield') continue
    let list = contacts.get(note.id)
    if (!list) contacts.set(note.id, list = [])
    list.push(note)
  }
  for (const u of b.units) {
    if (u.dead) continue
    let ring = history.get(u)
    if (!ring) {
      ring = []
      history.set(u, ring)
    }
    const i = b.tick % windowSize
    const s = ring[i] ?? (ring[i] = {})
    s.tick = b.tick
    s.x = u.x
    s.z = u.z
    s.a = u.a
    if (u.secondary && u.k === 4) s.lookAngle = viewAngle(u)
    s.path = u.path
    s.speed = frameSpeed(b, u)
    s.turn = wrap(u.a - (u.pa ?? u.a))
    s.braced = +!!u.braced
    if (u.k === 1) {
      const sample = pikeSample(b, u)
      s.rank = sample.rank
      s.grip = sample.grip
      s.travelSpeed = travelled(u)
    }
    s.space = clearance(b, u)
    if (u.k === 1) s.cover = u.cover
    s.contacts = contacts.get(u.id) ?? []
    s.pre = u.pre
    s.end = u.animEnd
    s.wind = u.wind
    s.hit = u.hit
  }
  advance(b)
  sampleStride(b)
}
export function seekView(tape, t) {
  const tick = clamp(Math.trunc(t), 0, tape.last)
  const b = tape.seek(Math.max(0, tick - windowSize))
  while (b.tick < tick && !b.result) stepView(b, tape.advanceFrame)
  return b
}
// Keep the upper-body follow-through across a sudden change in the
// simulation's facing. Preserve the exact angle at the hit, then blend
// out of the old bearing over the short recovery. Never change u.a.
export function followThrough(u, t, end, yaw) {
  const age = t - end
  if (u.k !== 3 || !u.up || u.kit || end < u.up || age <= 0 || age >= 7) return yaw
  const ref = history.get(u)?.[end % windowSize]
  if (ref?.tick !== end) return yaw
  const w = 1 - age / 7
  return yaw + 0.64 * w * w * (3 - 2 * w) * clamp(wrap(ref.a - yaw), -1, 1)
}
// Reconstruct the pose from fixed samples so a seek and a live frame agree.
// Changes in the nearest horse or in the line ahead must not snap a knee.
export function rankAt(b, u, f) {
  if (u.k !== 1) return null
  let weight = 0, rear = 0
  const current = pikeSample(b, u).rank
  for (let n = 0; n <= 4; n++) {
    const sample = n ? trailSample(u, b.tick - n) : null
    const rank = sample ? sample.rank : current
    if (!rank) continue
    const w = rank.weight * (n === 0 ? f : n === 4 ? 1 - f : 1) / 4
    weight += w
    rear += rank.rear * w
  }
  return weight > 0.00001 ? { weight, rear: rear / weight } : null
}
export function motionSample(b, u, f) {
  const tick = b.tick,
    space = clearance(b, u)
  let gap = space
  const current = frameSpeed(b, u)
  let velocity = current,
    bend = wrap(u.a - (u.pa ?? u.a)),
    braced = +!!u.braced
  const ring = history.get(u)
  let cancel, stop, start
  if (ring) {
    const speed = current,
      turn = bend,
      line = braced
    let later = speed
    for (let n = 1; n <= motionDepth; n++) {
      const h = ring[(tick + windowSize - n) % windowSize]
      if (!h || h.tick !== tick - n) continue
      const w =
        n === 1
          ? 0.55 * (1 - f) + 0.29 * f
          : n === 2
            ? 0.29 * (1 - f) + 0.16 * f
            : n === 3
              ? 0.16 * (1 - f)
              : 0
      if (w) {
        velocity += w * (h.speed - speed)
        bend += w * (h.turn - turn)
        braced += w * (h.braced - line)
        gap += w * (h.space - space)
      }
      if ((u.k < 3 || u.up) && !stop && n <= 8 && later < 1.9 && h.speed >= 1.9) {
        const previous = ring[(tick + windowSize - n - 1) % windowSize]
        if (previous?.tick === h.tick - 1 && previous.speed >= 1.9) stop = { ...h, age: n - 1 + f }
      }
      if ((u.k < 3 || u.up) && !start && n <= 8 && later > 0.25 && h.speed <= 0.01) {
        const prior = ring[(tick + windowSize - n - 1) % windowSize]
        if (prior?.tick === h.tick - 1 && prior.speed <= 0.01) {
          // A small crowd displacement shouldn't restart a step in midair.
          let clear = true,
            last = h.speed
          for (let j = 1; j <= 8; j++) {
            const q = ring[(tick + windowSize - n - j) % windowSize]
            if (q?.tick !== h.tick - j) break
            if (last > 0.25 && q.speed <= 0.01) clear = false
            last = q.speed
          }
          if (clear) start = { ...h, age: n - 1 + f }
        }
      }
      later = h.speed
      if (n <= 5 && u.animEnd === -100 && !cancel && h.end > h.tick) {
        // Read the first cancelled tick, even if the unit was hit again.
        // The interpolation interval leading into it is still live windup.
        const tick = h.tick + 1
        const next = n === 1 ? u : trailSample(u, tick)
        cancel = (u.k < 3 || (u.k === 4 && !u.mounted && u.field?.mode === 'shoot')) && h.wind > 0 && h.end > tick && next?.hit === tick
          ? { ...h, tick, age: Math.max(0, n - 2 + f), hurt: true }
          : { ...h, age: n - 1 + f }
      }
    }
  }
  return { velocity, bend, braced, cancel, gap, stop, start, mountAhead: spaces.get(u)?.mountAhead }
}
