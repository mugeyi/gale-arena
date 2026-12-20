import { ease } from './motion.js'
import { guides } from './pike-guides.js'

// At very close quarters a prepared short guard must precede the attack.
// Reserve the tail's swept corridor, including a margin for the rear body.
export function pikeSpace(u, units) {
  const c = u.sign * Math.cos(u.a),
    s = u.sign * Math.sin(u.a)
  let room = 3,
    range = 3,
    close = 3
  for (const v of units) {
    if (!v.hp || v === u) continue
    const dx = u.x - v.x,
      dz = u.z - v.z
    if (Math.abs(dx) > 3 || Math.abs(dz) > 3) continue
    const back = dx * c + dz * s
    if (v.id === u.aim) range = Math.hypot(dx, dz)
    if (back < 0 && !v.mounted && v.team !== u.team) close = Math.min(close, Math.hypot(dx, dz))
    if (back <= 0 || back > 3) continue
    const across = dx * s - dz * c
    if (Math.abs(across - (0.29 + 0.205 * back)) < (v.mounted ? 0.65 : 0.43))
      room = Math.min(room, back - (v.mounted ? 0.76 : 0.39))
  }
  const reserve = Math.max(0, room - 1.53)
  return {
    room,
    range,
    mounted: !!units[u.aim]?.mounted,
    requested: u.stroke?.grip,
    ready: Math.min(reserve, 1.035 * ease((2.2 - close) / 0.98)),
  }
}

export function pikeControl(s, state, t, sample) {
  const { u, endTick, pre } = s
  const age = t - endTick
  const hold = state.rankHold || 0
  const free = state.attack * (1 - hold)
  const tick = Math.ceil(t),
    f = t - tick + 1
  // Stop sampling distance when the point starts its loaded travel.
  const lock = endTick - 3
  const focus = tick > lock
  const freeze = ease((age + 4) / 1.5) * (1 - ease((age - 1) / 6))
  let ready = 0
  for (let j = 0; j <= 9; j++) {
    const frame = j ? sample(u, tick - j)?.pike : null
    const live = (frame ?? s.pike)?.ready ?? 0
    const fixed = focus && freeze ? (sample(u, lock - j)?.pike?.ready ?? live) : live
    const w = j === 0 ? f : j === 9 ? 1 - f : 1
    ready += (live * w * (1 - freeze) + (j > 0 ? fixed : 0) * freeze) / 9
  }
  ready *= 1 - hold
  if (!free && !hold && !ready && !s.hit) return null
  const env = sample(u, endTick - pre + 1)?.pike ?? s.pike
  const range = env?.range ?? 3
  const budget = Math.min(1.32, Math.max(0, (env?.room ?? 3) - 1.53))
  // Two separate palm releases before loading. Never slide while thrusting.
  const intended = u.stroke?.end === endTick ? u.stroke.grip : undefined
  const revised = ease((age + pre - 3) / 2)
  const requested =
    intended == null ? 2.52 - range : (env?.requested ?? intended) * (1 - revised) + intended * revised
  const amount = Math.min(0.063 * pre, Math.max(0, Math.min(budget, requested) - ready)) * free
  const slide = (lag) => ease((age + pre - lag) / (0.54 * pre)) * (1 - ease((age - 2 + lag) / 6))
  const rear = Math.min(1.32, ready + amount * slide(0.16 * pre))
  const front = Math.min(1.32, ready + amount * slide(0))
  const gather = ease((age + pre) / (0.42 * pre)) * (1 - ease((age + pre * 0.42) / (0.43 * pre)))
  const close = ease((rear - 0.42) / 0.82)
  const blocked = ease((1.74 - range) / 0.45) * ease((0.95 - budget) / 0.48) * free
  const pull = Math.min(0.16, amount * 0.36) * gather + 0.205 * close + blocked * 0.12
  return {
    rear,
    spacing: 0.424 + front - rear,
    pull,
    push: hold * (1 - state.attack) * 0.11 * (s.rank?.push ?? 0),
    room: env?.room,
    range,
    blocked,
  }
}

// Blend the baked grip and shaft in actor space. Interpolating a chain of
// shoulder, elbow and wrist rotations alone describes a different spear arc.
export function guidePike(matrix, base, layers, control, T) {
  const palm = new T.Vector3(),
    axis = new T.Vector3()
  let weight = 0
  const recoil = layers.some(([name]) => name === 'Hit/upper')
  for (const [name, phase, w] of layers) {
    if (recoil && name === 'PikeGuard/upper') {
      // Lift the lever from the measured guard, not from the unarmed
      // wrist interpolation (which can turn through the wrong half-plane).
      palm.x += 0.072 * w
      palm.y += 0.986 * w
      palm.z += 0.289 * w
      axis.x += 0.934 * w
      axis.y += 0.108 * w
      axis.z -= 0.34 * w
      weight += w
      continue
    }
    if (name === 'Hit/upper') {
      // The recoil clip is unarmed. Keep both palms on the pole while
      // letting the upper body absorb the blow.
      palm.x -= 0.105 * w
      palm.y += 1.068 * w
      palm.z += 0.328 * w
      axis.x += 0.957 * w
      axis.y += 0.28 * w
      axis.z -= 0.066 * w
      weight += w
      continue
    }
    const a = guides[name]
    if (!a) continue
    const x = phase * (a.length - 1),
      i = Math.min(a.length - 2, Math.floor(x))
    for (let j = 0; j < 2; j++) {
      const v = a[i + j],
        k = w * (j ? x - i : 1 - (x - i))
      palm.x += v[0] * k
      palm.y += v[1] * k
      palm.z += v[2] * k
      axis.x += v[3] * k
      axis.y += v[4] * k
      axis.z += v[5] * k
    }
    // Recess the rear hand into the shoulder pocket while waiting,
    // then advance along the shaft, with no second reach bonus at contact.
    const brace = name === 'Act_10/upper' || name === 'Act_11/upper'
    const high = name === 'Act_12/upper' || name === 'Act_13/upper'
    if (brace || high) {
      const release =
        name === 'Act_11/upper' || name === 'Act_13/upper'
          ? ease((phase - 0.5) / 0.28) * (1 - ease((phase - 0.8) / 0.2))
          : 0
      palm.x -= (brace ? 0.116 : 0.13) * w * (1 - release)
      palm.y -= (brace ? 0.05 : 0.037) * w * (1 - release)
      if (high) {
        // Leave a clear lane outside the front man's helmet.
        palm.z += 0.058 * w
        axis.z += 0.052 * w * (1 - release)
      }
    }
    weight += w
  }
  // A pre-gripped close guard stays drawn after the thrust. In an
  // obstructed lane keep the point outside the opponent's centre line.
  const short = ease((control.rear - 0.42) / 0.76)
  if (short && weight < 1) {
    const w = short * (1 - weight)
    palm.x -= 0.175 * w
    palm.y += 1.03 * w
    palm.z += 0.268 * w
    axis.x += 0.97 * w
    axis.y += 0.12 * w
    axis.z -= 0.2 * w
    weight += w
  }
  if (weight > 0) {
    palm.y -= weight * 0.065 * short
    axis.z -= weight * 0.09 * short
    axis.z += weight * 0.4 * control.blocked
    const dir = new T.Vector3(0, 1, 0).transformDirection(matrix)
    const mix = 1 - (1 - weight) ** 3
    const target = dir.clone().lerp(axis.transformDirection(base), mix).normalize()
    const rot = new T.Quaternion().setFromUnitVectors(dir, target)
    const pos = new T.Vector3()
      .setFromMatrixPosition(matrix)
      .lerp(palm.divideScalar(weight).applyMatrix4(base), mix)
    matrix.premultiply(new T.Matrix4().makeRotationFromQuaternion(rot)).setPosition(pos)
  }
  matrix.multiply(new T.Matrix4().makeTranslation(0, control.push - control.pull, 0))
}
