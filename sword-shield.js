// Sword-and-shield infantry. All guides are actor-local metres. X forward,
// Y up, Z sword side. Nothing in this file advances on rendered frames.
import { Vector3, Matrix4, Quaternion } from 'three'
import { ease } from './motion.js'
const v = (...p) => new Vector3(...p)
const pos = (m) => v().setFromMatrixPosition(m)
const rot = (m) => new Quaternion().setFromRotationMatrix(m).normalize()
const unit = v(1, 1, 1)
const length = Math.hypot(0.152, 0.933)
const lerp = (a, b, t) => a + (b - a) * t
const pulse = (age, peak, tail) => ease(age / peak) * (1 - ease((age - peak) / (tail - peak)))

// Anticipation comes from visible opponents, including during a simultaneous
// exchange. The pressure/rebound itself is driven only by a received block.
export function swordRange(b, u, x, z, f, t, gap) {
  if (u.mounted || (u.dead && t - u.dead > 6)) return null
  const ready = ease((5.6 - gap) / 2.3)
  if (!ready && !u.wind && t > (u.animEnd ?? -100) + 13) return null
  let approach = 0,
    threat = 0,
    space = 1.1,
    leftRank = 0,
    lane = 0
  const c = u.sign * Math.cos(u.a),
    d = u.sign * Math.sin(u.a)
  for (const a of b.units) {
    if (!a.hp || (a.team === u.team ? a.k !== 1 : a.k !== 0)) continue
    const dx = lerp(a.px ?? a.x, a.x, f) - x,
      dz = lerp(a.pz ?? a.z, a.z, f) - z
    if (a.team === u.team) {
      // A second-rank pike can return through the gap to the right even
      // after a bash is over. Do not drift back across its line.
      const back = -dx * c - dz * d,
        side = dz * c - dx * d
      const near = ease(back / 0.5) * ease((2.4 - back) / 0.8)
      leftRank = Math.max(leftRank, near * ease((-side - 0.28) / 0.4) * ease((1.34 + side) / 0.34))
      lane = Math.max(lane, near * ease((side + 0.12) / 0.46) * ease((1.26 - side) / 0.45))
      continue
    }
    const range = Math.hypot(dx, dz)
    const face = (c * dx + d * dz) / Math.max(0.01, range)
    const near = ease((5.5 - range) / 2.25) * ease((face - 0.05) / 0.65)
    approach = Math.max(approach, near)
    const headOn = ease((face - 0.68) / 0.25) * ease((0.92 - Math.abs(dx * d - dz * c)) / 0.39)
    space = Math.min(space, lerp(1.1, Math.max(0.232, 0.5 * range - 0.132), headOn))
    const end = a.animEnd ?? -100,
      age = t - end
    const pre = Math.max(2, a.pre ?? 6)
    threat = Math.max(threat, near * ease((age + pre) / Math.max(1, pre - 2)) * (1 - ease((age - 1) / 6)))
  }
  return { ready, approach, threat, space, lane, leftRank }
}

export function prepareSword(s, state, t) {
  // Trial 02 remains observable on an explicitly forced diagnostic copy.
  // Use the same replacement as the I ruleset for ordinary rotation slots.
  if (!s.u.stroke) {
    for (const row of state.list)
      if (row[0].startsWith('Act_02/')) {
        row[0] = row[0].replace('Act_02/', 'Act_03/')
        row[1] = row[1] <= 19 / 30 ? (row[1] * 20) / 19 : 1 - ((1 - row[1]) * 10) / 11
      }
  }
  const take = state.list.find(([name]) => /^Act_0[1-6]\/upper$/.test(name))
  const clip = take ? Number(take[0].slice(4, 6)) : 0

  const { ready, approach, threat } = s.sword
  const age = (s.interrupt?.tick ?? t) - s.endTick,
    pre = Math.max(1, s.pre)
  const time = age < -3 ? -3 + ((age + 3) * 3) / Math.max(1, pre - 3) : age
  const attack = clip
    ? ease((age + pre) / Math.max(1, pre - 3)) * (1 - ease((age - 5) / 7)) * (s.interrupt?.keep ?? 1)
    : 0
  const weight = Math.max(ready, attack) * (1 - s.fall) * (s.u.dead ? 1 - ease((t - s.u.dead) / 5) : 1)
  if (weight <= 0) return null
  // Let the lead foot take a short step, without throwing the entire
  // shoulder beyond a checked hand. Retain the authored torso rotation.
  if (clip && clip !== 6) {
    for (const suffix of ['/base', '/upper']) {
      const take = state.list.find(([name]) => name === 'Act_0' + clip + suffix)
      if (!take) continue
      const share = take[2] * (suffix === '/base' ? 0.59 : 0.24) * weight * (1 - (s.jointCut||0))
      take[2] -= share
      const rest = state.list.find(([name]) => name === 'MixGuard' + suffix)
      if (rest) rest[2] += share
      else state.list.push(['MixGuard' + suffix, (t / 70 + s.u.id * 0.17) % 1, share])
    }
  }
  const elapsed = s.guardTick == null ? -1 : t - s.guardTick
  const press = pulse(elapsed, 1.55, 4.4)
  const rebound = pulse(elapsed - 2.3, 2.1, 5.9)
  const move = ease((s.velocity - 0.25) / 2.1)
  return { clip, age, time, weight, attack, approach, threat, press, rebound, move }
}

function solve(a, s, side, goal, weight, reach) {
  if (weight <= 0) return
  const bone = 'Hand' + side
  goal.premultiply(s.base)
  if (weight < 1) {
    const before = a.socket(bone)
    goal.compose(pos(before).lerp(pos(goal), weight), rot(before).slerp(rot(goal), weight), unit)
  }
  const start = pos(a.bones['Upper' + side].matrixWorld)
  const bend = v(-0.78, -1, side === 'R' ? 0.38 : -0.36).transformDirection(s.base)
  const authored = pos(a.bones['Forearm' + side].matrixWorld)
    .sub(start)
    .normalize()
  reach(a, 'Upper' + side, 'Forearm' + side, bone, goal, authored.lerp(bend, weight))
  // The captured forearm can reverse its twist when asked to point
  // opposite the authored swing. Rebuild roll from the forearm axis,
  // preserving the final glove transform and both segment lengths.
  const fore = a.bones['Forearm' + side],
    hand = a.bones[bone]
  const q = rot(hand.matrixWorld)
  const y = pos(hand.matrixWorld).sub(pos(fore.matrixWorld)).normalize()
  const x = v(0, 0, 1).transformDirection(s.base).cross(y).normalize()
  if (x.lengthSq() < 0.5) return
  const frame = new Matrix4().makeBasis(x, y, x.clone().cross(y))
  fore.quaternion.slerp(rot(fore.parent.matrixWorld).invert().multiply(rot(frame)), weight).normalize()
  if (a.hierarchy) a.hierarchy.forearm(fore, hand)
  else fore.updateWorldMatrix(false, true)
  hand.quaternion.copy(rot(hand.parent.matrixWorld).invert().multiply(q))
  if (a.hierarchy) a.hierarchy.hand(hand)
  else hand.updateWorldMatrix(false, true)
}

export function guardShield(a, s, c, reach) {
  const { clip, age, attack, approach, threat, press, rebound, move } = c
  const bash = clip === 6 ? attack : 0
  const tuck = attack - bash
  // Keep the outside lane open for the sword. On contact, give at the
  // elbow first, then return a little past guard before settling.
  const ready = approach * (1 - 0.45 * move)
  const height = 0.91 + 0.041 * ready + 0.178 * threat + 0.016 * s.breath + 0.186 * move
  const grip = v(0.435 + 0.05 * threat + 0.116 * move, height, 0.142 + 0.067 * threat - 0.32 * move)
  grip.lerp(v(0.389, 0.981 - 0.301 * threat, -0.232), tuck)
  const drive = pulse(age + 3, 3, 7.5)
  const range = s.sword.space
  const load = Math.min(0.44, range - 0.139)
  grip.lerp(v(lerp(load, Math.min(0.849, range), drive), 1.03 + 0.115 * drive, -0.268 + 0.148 * drive), bash)
  grip.x = Math.min(grip.x, range + 0.055 * (1 - bash))
  grip.x += -0.108 * press + 0.028 * rebound
  // During a cut the shield elbow is already tucked. Yield at the
  // shoulder but keep the upper rim covering the opening under the arm.
  const cover = tuck * press
  grip.y += -0.05 * press + 0.017 * rebound + 0.127 * cover
  grip.z += -0.032 * press
  // On the pike side let the shield drop at the end of a swing.
  grip.y -= 0.395 * s.sword.leftRank * ease((age - 0.1) / 3) * (1 - ease((age - 6) / 3)) * (1 - press)
  grip.z -= Math.max(0, grip.z + 0.148) * s.sword.lane
  const normal = v(
    1,
    0.105 + 0.048 * move - 0.12 * press + 0.046 * rebound + 0.097 * cover,
    -0.223 + 0.13 * move + 0.075 * tuck - 0.21 * press + 0.065 * rebound,
  ).normalize()
  // Keep the back of the board clear of the forward-moving helmet
  // and the pauldron as the planted leg changes.
  const inv = s.base.clone().invert()
  for (const [bone, radius] of [
    ['Head', 0.169],
    ['UpperL', 0.105],
  ]) {
    const centre = pos(a.bones[bone].matrixWorld).applyMatrix4(inv).sub(grip)
    const along = centre.dot(normal)
    const radial = centre.addScaledVector(normal, -along).length()
    grip.x += (Math.max(0, radius + along) * ease((0.49 - radial) / 0.19)) / normal.x
  }
  const up = v(0, 1, -0.05 + 0.16 * press - 0.08 * rebound)
    .projectOnPlane(normal)
    .normalize()
  const goal = new Matrix4().makeBasis(normal, up, normal.clone().cross(up)).setPosition(grip)
  solve(a, s, 'L', goal, c.weight * Math.max(approach, attack, move, s.sword.lane), reach)
}

// Time relative to W, grip, direction to the tip, inclination of the
// cutting plane. The bevel points down through 01 and up on the reverse
// pass of 03. 04 keeps a compact point-first extension, 06 leads with the boss.
const ready = [0.216, 1.15, 0.475, 0.39, 0.915, 0.041, 0.3]
const high = [0.18, 1.603, 0.431, -0.12, 0.98, 0.055, 0.3]
const low = [0.31, 1.018, 0.44, 0.65, -0.72, 0.055, 0.22]
const rest = [0.359, 1.147, 0.415, 0.77, 0.61, 0.079, 0.32]
// The two high-to-low paths share the entry through the lock window.
// Preserve the measured approach to the shield, then either continue
// past the target or let the front of the edge skip off the rim.
const entry = [
  [-2.5, 0.081, 1.576, 0.454, 0.901, 0.437, 0.036, 0.32],
  [-2, 0.107, 1.446, 0.415, 0.985, -0.136, -0.002, 0.4],
  [-1.75, 0.264, 1.372, 0.39, 0.924, -0.202, -0.023, 0.52],
  [-1.625, 0.375, 1.306, 0.351, 0.889, -0.297, -0.118, 0.57],
  [-1.5, 0.489, 1.264, 0.328, 0.876, -0.316, -0.163, 0.47],
]
const cuts = {
  1: [
    [-6, ...ready],
    [-4.25, 0.054, 1.58, 0.417, -0.57, 0.78, 0.14, 0.27],
    [-3, 0.122, 1.631, 0.46, 0.584, 0.782, 0.055, 0.26],
    ...entry,
    [-0.25, 0.685, 1.081, 0.251, 0.734, -0.627, -0.257, 0.34],
    [1.6, 0.572, 0.926, 0.254, 0.51, -0.779, -0.248, 0.33],
    [4, ...low],
    [7, ...rest],
    [11, ...ready],
  ],
  // The reverse diagonal remains diagnostic only. Carry the edge past
  // the shoulder in one plane instead of snapping the wrist at extension.
  2: [
    [-6, ...ready],
    [-4, 0.13, 1.45, 0.61, 0.12, 0.81, 0.65, 0.65],
    [-3, 0.18, 1.54, 0.58, 0.46, 0.54, 0.64, 0.87],
    [-1.5, 0.48, 1.3, 0.44, 0.94, 0.09, 0.26, 0.89],
    [0, 0.68, 1.16, 0.27, 0.91, -0.31, -0.2, 0.93],
    [1.8, 0.52, 1.1, 0.24, 0.69, -0.48, -0.46, 0.83],
    [4, 0.39, 1.14, 0.39, 0.88, -0.36, -0.02, 0.4],
    [8, ...rest],
    [11, ...ready],
  ],
  3: [
    [-6, ...ready],
    [-4.35, 0.142, 1.063, 0.516, 0.685, -0.69, 0.28, 0.25],
    [-3, 0.175, 0.98, 0.492, 0.443, -0.87, 0.231, 0.23],
    [-2, 0.341, 1.06, 0.45, 0.894, -0.442, 0.13, 0.14],
    [-1.35, 0.518, 1.158, 0.392, 0.992, -0.058, 0.07, 0.13],
    [0, 0.72, 1.405, 0.324, 0.82, 0.536, 0.11, 0.14],
    [2, 0.58, 1.55, 0.44, 0.43, 0.87, 0.21, 0.22],
    [5, ...high],
    [9, ...ready],
  ],
  4: [
    [-6, ...ready],
    [-3.6, 0.188, 1.235, 0.384, 0.934, 0.238, -0.26, 0.47],
    [-2, 0.338, 1.244, 0.362, 0.968, 0.128, -0.213, 0.56],
    [0, 0.855, 1.258, 0.182, 0.984, 0.02, -0.17, 0.56],
    [1, 0.813, 1.236, 0.202, 0.983, 0.013, -0.17, 0.56],
    [4, 0.245, 1.143, 0.398, 0.946, 0.29, -0.084, 0.39],
    [8, ...ready],
  ],
  5: [
    [-6, ...ready],
    [-4.3, 0.141, 1.455, 0.56, -0.154, 0.69, 0.715, 0.77],
    [-3, 0.23, 1.477, 0.594, 0.416, 0.556, 0.719, 1.04],
    [-1.6, 0.484, 1.324, 0.511, 0.93, 0.104, 0.344, 1.05],
    [-0.4, 0.703, 1.159, 0.283, 0.952, -0.167, -0.242, 1.08],
    [1.5, 0.573, 1.079, 0.207, 0.723, -0.328, -0.57, 1.04],
    [4.5, 0.363, 1.048, 0.333, 0.88, -0.41, -0.068, 0.48],
    [8, ...rest],
    [11, ...ready],
  ],
  6: [
    [-6, ...ready],
    [-3, 0.127, 1.17, 0.491, 0.43, 0.867, 0.214, 0.38],
    [0.4, 0.083, 1.26, 0.519, 0.284, 0.919, 0.197, 0.37],
    [5, ...ready],
  ],
}
const checks = {
  1: [
    [-1.32, 0.513, 1.25, 0.34, 0.921, -0.361, -0.116, 0.42],
    [-0.51, 0.44, 1.294, 0.356, 0.916, -0.35, -0.082, 0.3],
    [1, 0.349, 1.322, 0.429, 0.948, -0.217, 0.154, 0.29],
    [3.5, 0.232, 1.218, 0.489, 0.87, 0.234, 0.411, 0.31],
    [7, ...rest],
    [11, ...ready],
  ],
  3: [
    [-1.42, 0.467, 1.131, 0.408, 0.968, -0.148, 0.157, 0.145],
    [0, 0.478, 1.153, 0.436, 0.986, -0.068, 0.169, 0.16],
    [2, 0.287, 1.25, 0.518, 0.825, 0.37, 0.426, 0.29],
    [5, ...rest],
    [10, ...ready],
  ],
  4: [
    [-1.6, 0.327, 1.223, 0.411, 0.971, 0.114, -0.188, 0.56],
    [0, 0.31, 1.196, 0.427, 0.963, 0.073, -0.112, 0.52],
    [2, 0.191, 1.158, 0.44, 0.907, 0.213, 0.28, 0.34],
    [6, ...ready],
  ],
  5: [
    [-0.94, 0.522, 1.265, 0.457, 0.987, -0.051, 0.096, 1.08],
    [0.45, 0.504, 1.214, 0.45, 0.994, -0.107, 0.062, 1.06],
    [2.5, 0.323, 1.17, 0.524, 0.842, 0.22, 0.448, 0.71],
    [6, ...rest],
    [10, ...ready],
  ],
}
checks[2] = checks[5].map((row) => row.slice())
for (const [k, track] of Object.entries(checks))
  track.unshift(...cuts[k].filter((r) => r[0] < track[0][0] - 0.08))
// Cubic Hermite in elapsed ticks. Tangents respect unequal key intervals.
function sample(path, t) {
  const i = path.findIndex((p) => p[0] >= t)
  if (i <= 0) return path[i === 0 ? 0 : path.length - 1].slice(1)
  const p = path[i - 2] ?? path[0],
    a = path[i - 1],
    b = path[i],
    q = path[i + 1] ?? b
  const span = b[0] - a[0],
    f = (t - a[0]) / span
  return ready.map((_, j) => {
    const k = j + 1
    return (
      lerp(a[k], b[k], ease(f)) +
      span * f * (1 - f) * (((1 - f) * (b[k] - p[k])) / (b[0] - p[0]) - (f * (q[k] - a[k])) / (q[0] - a[0]))
    )
  })
}

// Reconstruct the 01 entry at the captured substeps. Keep the wrist
// roll continuous while respecting the length of both cutting edges.
const contactKeys = [
  [1222, 14159, 4087, 10501, 12356, 3962],
  [2643, 13721, 3896, 11875, 11702, 3675],
  [3747, 13063, 3508, 12642, 10089, 2333],
  [4890, 12637, 3284, 13648, 9477, 1648],
  [6395, 12251, 3147, 15337, 9521, 1755],
]
function entryFrame(path, t) {
  if (t < -1.875 || t > -1.375) return
  const step = (t + 1.875) * 8,
    i = Math.min(3, Math.floor(step)),
    f = step - i
  const p = contactKeys[i].map((x, k) => lerp(x, contactKeys[i + 1][k], f) * 0.0001)
  const tip = v(...p.slice(3)),
    dir = tip
      .clone()
      .sub(v(...p.slice(0, 3)))
      .normalize()
  const w = ease((t + 1.875) / 0.125) * (1 - ease((t + 1.5) / 0.125))
  const goal = [...tip.addScaledVector(dir, -length).toArray(), ...dir.toArray()]
  for (let j = 0; j < 6; j++) path[j] = lerp(path[j], goal[j], w)
}
function bladeFrame([x, y, z, dx, dy, dz, incline]) {
  const along = v(dx, dy, dz).normalize()
  const side = v(0, -Math.sin(incline), Math.cos(incline)).projectOnPlane(along).normalize()
  const edge = along.clone().cross(side)
  // gear01 already seats the blade at (.152,.933,0). Convert the desired
  // blade frame back into the socket frame without tilting the model twice.
  const u = edge
    .clone()
    .multiplyScalar(0.933 / length)
    .addScaledVector(along, 0.152 / length)
  const w = along
    .clone()
    .multiplyScalar(0.933 / length)
    .addScaledVector(edge, -0.152 / length)
  return new Matrix4().makeBasis(u, w, side).setPosition(x, y, z)
}
export function cutSword(a, s, c, reach, shields) {
  const { clip, time, weight, attack, move } = c
  const hold = ready.slice()
  hold[1] += 0.021 * s.breath - 0.047 * move
  hold[2] += 0.044 * move
  hold[3] += 0.133 * move
  let path = hold
  if (cuts[clip]) {
    path = sample(cuts[clip], time)
    if (checks[clip]) {
      let block = 0
      const forward = v(1, 0, 0).transformDirection(s.base)
      const origin = pos(s.base)
      for (const plate of shields ?? []) {
        if (plate.size < 1) continue
        const d = v(plate.x - origin.x, 0, plate.z - origin.z)
        const x = forward.dot(d),
          z = forward.x * d.z - forward.z * d.x
        const normal = -forward.clone().transformDirection(plate.inverse).x
        const front = ease((x - 0.17) / 0.49) * ease((2.25 - x) / 0.48) * ease((0.92 - Math.abs(z)) / 0.47)
        block = Math.max(block, front * plate.weight * ease((normal - 0.25) / 0.5))
      }
      if (block > 0) {
        const check = sample(checks[clip], time)
        path = path.map((n, i) => lerp(n, check[i], block))
      }
    }
    if (clip === 1) entryFrame(path, time)
    path = path.map((n, i) => lerp(hold[i], n, attack))
  }
  const goal = bladeFrame(path)
  // Follow the outside of the shield with either bevel. Only the
  // point-first thrust retracts along the shield normal. Include the
  // local half-width of the blade when clearing the metal rim.
  if (attack > 0 && clip !== 6) {
    const blend = attack * ease((time + 3) / 0.9) * (1 - ease((time - 2) / 4))
    for (const plate of shields ?? []) {
      if (plate.size !== 1 || plate.weight <= 0) continue
      const toFace = plate.inverse.clone().multiply(s.base)
      if (toFace.elements[0] > -0.25) continue
      const blade = toFace.clone().multiply(goal)
      const h = pos(blade),
        tip = v(0.152, 0.933, 0).applyMatrix4(blade)
      const depth = h.x - tip.x
      if (depth <= 0.12 || h.x <= 0.04 || tip.x >= 0.166) continue
      const f = Math.min(1, (h.x - 0.055) / depth)
      const p = h.clone().lerp(tip, f)
      const r = Math.hypot(p.y, p.z)
      if (r >= (clip === 1 ? 0.57 : 0.466)) continue
      const w =
        blend *
        plate.weight *
        ease((-0.25 - toFace.elements[0]) / 0.34) *
        ease((0.166 - tip.x) / 0.11) *
        ease((h.x - 0.04) / 0.14)
      const slide = clip === 4 ? v(1, 0, 0) : v(0, p.y, Math.min(-0.045, p.z))
      const amount = clip === 4 ? 0.166 - tip.x : 0.466 - r
      const travel = slide.transformDirection(toFace.invert()).multiplyScalar(w)
      // For a glancing cut pivot about the point. The glove steers the
      // middle of the edge around the rim without displacing the point.
      // When the point itself reaches metal the whole blade has to give.
      const pivot =
        clip === 1
          ? Math.min(0.017, 0.055 * (1 - f)) *
            ease((0.57 - r) / 0.11) *
            ease((1 - f) / 0.14) *
            (1 - ease((0.44 - r) / 0.09))
          : 0
      if (pivot > 0) {
        const end = v(0.152, 0.933, 0).applyMatrix4(goal)
        const axis = pos(goal).sub(end).normalize()
        const next = axis
          .clone()
          .multiplyScalar((1 - f) * length)
          .addScaledVector(travel, pivot)
          .normalize()
        const rotation = new Quaternion().setFromUnitVectors(axis, next)
        goal.premultiply(new Matrix4().makeRotationFromQuaternion(rotation))
        goal.setPosition(end.addScaledVector(next, length))
      }
      goal.setPosition(pos(goal).addScaledVector(travel, Math.max(0, amount - pivot)))
    }
  }
  solve(a, s, 'R', goal, weight, reach)
}
