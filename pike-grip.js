import { Vector3, Matrix4, CatmullRomCurve3 } from 'three'
import { ease } from './motion.js'
import { offhandSocket } from './contact-pose.js'

const mix = (a, b, t) => a + (b - a) * t
const v = (x, y, z) => new Vector3(x, y, z)
const pos = (m) => v().setFromMatrixPosition(m)
const maxShift = 1.32

// Unobstructed short thrust, in the soldier's local metres. Guide keys
// every quarter tick from lock to extension, rounded from the accepted
// 07 motion with a 1.32 m grip. No receiver, hit sample or result needed.
const shortLine = new CatmullRomCurve3(
  [
    v(0.29, 0.919, 0.042),
    v(0.293, 0.92, 0.032),
    v(0.313, 0.925, 0.034),
    v(0.35, 0.938, 0.037),
    v(0.403, 0.939, 0.045),
    v(0.478, 0.946, 0.06),
    v(0.567, 0.969, 0.065),
    v(0.662, 0.982, 0.067),
    v(0.761, 0.994, 0.068),
    v(0.848, 1.002, 0.057),
    v(0.914, 0.983, 0.061),
    v(0.965, 0.975, 0.069),
    v(0.994, 0.994, 0.055),
  ],
  false,
  'catmullrom',
)

// Fixed-step observations only. The view can be sampled backwards, on a
// jump, or multiple times at a sub-tick without advancing a grip state.
export function gripSpace(u, units) {
  const c = u.sign * Math.cos(u.a),
    s = u.sign * Math.sin(u.a)
  let range = 4,
    room = maxShift,
    shield = 0,
    facing = 0,
    row = 0,
    carry = 0,
    flank = 0
  const ahead = []
  for (const other of units) {
    if (other === u || !other.hp) continue
    const dx = other.x - u.x,
      dz = other.z - u.z
    if (Math.abs(dx) > 3.6 || Math.abs(dz) > 3.6) continue
    const forward = dx * c + dz * s,
      side = dz * c - dx * s
    if (forward > 0) {
      if (other.team === u.team) {
        if (other.k < 3 && Math.abs(side) < 1.4)
          ahead.push({ x: other.x, z: other.z, px: other.px, pz: other.pz })
        // A front rank directly in the line of thrust needs the shaft
        // to pass outside the shoulder, into the gap on the right.
        const front = ease((forward - 0.32) / 0.48) * ease((2 - forward) / 0.52) * ease((0.49 - side) / 0.27)
        row = Math.max(row, front * ease((side + 0.37) / 0.22))
        carry = Math.max(carry, front * ease((side + 0.72) / 0.36))
      }
      if (other.team !== u.team && !other.mounted) {
        const distance = Math.hypot(dx, dz)
        range = Math.min(range, distance)
        if (other.k === 0) {
          const close = ease((1.75 - distance) / 0.55) * ease((forward / distance - 0.68) / 0.29)
          shield = Math.max(shield, close)
          const front = (-other.sign * (dx * Math.cos(other.a) + dz * Math.sin(other.a))) / distance
          if (u.aim == null || u.aim < 0 || other.id === u.aim)
            facing = Math.max(
              facing,
              ease((1.8 - distance) / 0.32) *
                ease((forward / distance - 0.68) / 0.29) *
                ease((front - 0.52) / 0.39),
            )
        }
      }
    } else {
      // Sweep past the right hip with clearance for the butt and the
      // neighbour behind. Do not shift the soldier to manufacture room.
      if (other.team === u.team && side > 0.9)
        flank = Math.max(
          flank,
          ease((side - 0.9) / 0.31) * ease((1.98 - side) / 0.4) * ease((forward + 3) / 0.58),
        )
      const overlap = Math.abs(side - (0.325 - 0.215 * forward))
      if (overlap < (other.mounted ? 0.79 : 0.48))
        room = Math.min(room, Math.max(0, -forward - 1.47 - (other.mounted ? 0.81 : 0.41)))
    }
  }
  const ready = Math.min(room, 1.04 * ease((2.55 - range) / 1.42))
  return { range, room, ready, ahead, flank, shield, facing, row, carry, request: u.stroke?.grip }
}

export function prepareGrip(s, state, t, sample) {
  const { u, pre, endTick } = s
  const clock = s.interrupt?.tick ?? t,
    keep = s.interrupt?.keep ?? 1,
    age = clock - endTick,
    start = endTick - pre
  const at = (n) => sample(u, n)?.grip ?? s.grip
  // Causal box filter with the initial stance as the pre-roll.
  function guard(time, key = 'ready') {
    const tick = Math.ceil(time),
      f = time - tick + 1
    let ready = 0
    for (let n = 0; n <= 7; n++) {
      const observation = at(Math.max(0, tick - n))
      ready += observation[key] * (n === 0 ? f : n === 7 ? 1 - f : 1)
    }
    return ready / 7
  }
  const live = guard(t)
  const active = age >= -pre && age <= 13
  const env = active ? at(start) : s.grip
  const stroke = u.stroke?.end === endTick ? u.stroke : null
  const request = stroke?.grip ?? Math.min(maxShift, Math.max(0, 2.48 - env.range))
  const first = active ? (at(start + 1).request ?? request) : request
  const initial = active ? guard(start) : live
  // The simulation can revise the reach during preparation. Keep the
  // last three loaded ticks at a single grip, even when a target moves.
  const load = Math.max(1, pre - 3)
  const time = clock - start
  const returnToGuard = ease((age - 2) / 7)
  const grip = (wanted) => Math.min(env.room, Math.max(0, wanted))
  const adjust = ease((age + 7) / 4)
  const goal = mix(grip(first), grip(request), adjust)
  const amount = active ? goal - initial : 0
  const lead = Math.min(0.15, 0.075 / Math.max(0.001, Math.abs(amount)))
  const progress = (lag) => ease((time / load - lag) / (1 - lead))
  const slide = (lag) => mix(initial, goal, progress(lag))
  const hold = active ? (1 - returnToGuard) * keep : 0
  const rank = state.list.reduce((sum, [name, , w]) => sum + (/^Act_1[0-3]\/upper$/.test(name) ? w : 0), 0)
  const standing = (1 - rank) * (1 - s.fall)
  const rear = mix(live, slide(lead), hold) * standing
  const front = mix(live, slide(0), hold) * standing
  const carry = guard(t, 'carry')
  const block = active ? guard(t, 'facing') * ease((goal - 0.82) / 0.16) * (1 - carry) * standing * keep : 0
  const control = {
    rear,
    spacing: offhandSocket + front - rear,
    age,
    distance: env.range,
    request,
    limit: env.room,
    shield: guard(t, 'shield'),
    block: block * ease(time / load) * (1 - ease((age - 1) / 6)),
    setback:
      (0.32 - 0.095 * ease((env.range - 1) / 0.46)) *
      block *
      ease(time / (0.65 * load)) *
      (1 - ease((age - 1.6) / 5.4)),
    row: guard(t, 'row') * standing,
    carry: carry * standing,
    attack: active ? ease(time / load) * (1 - ease((age - 4) / 6)) * standing * keep : 0,
    keep,
    withdraw: 4 * keep * (1 - keep) * standing,
    short: Math.max(ease(rear / 0.38), hold * ease(time / 3) * ease(request / 0.38) * standing),
  }
  // The second reach of 07 is a long-range reprise. Finish a close
  // thrust by settling back into guard instead of starting it again.
  if (active && rank < 0.01) {
    const recover = ease((age - 0.6) / 5)
    const share = 0.15 * control.short * (1 - recover) + 0.99 * recover
    const guardTime = t / 70 + u.id * 0.17
    for (const layer of ['/upper', '/base']) {
      const key = 'PikeGuard' + layer
      let removed = 0
      for (const row of state.list) {
        if (!/^Act_0[789]/.test(row[0]) || !row[0].endsWith(layer)) continue
        // On a close block keep the weight over the rear foot. A full
        // lunge here would carry the front shoulder through the shield.
        const set = row[0].startsWith('Act_07') ? 0.165 : 0.36
        row[1] = mix(row[1], Math.min(row[1], set), block)
        const w = row[2] * (layer === '/upper' ? share : recover * 0.94)
        removed += w
        row[2] -= w
      }
      const old = state.list.find((r) => r[0] === key)
      if (old) old[2] += removed
      else if (removed > 0) state.list.push([key, guardTime - Math.floor(guardTime), removed])
    }
  }
  // Keep the thrust height determined by the take, before an impact
  // redistributes upper-body weights around the locked weapon.
  control.high = state.list.find(([name]) => name === 'Act_09/upper')?.[2] ?? 0
  const take = state.list.find(([name]) => /^Act_0[789]\/upper$/.test(name))
  control.take = take && Number(take[0].slice(4, 6))
  control.hedge = s.pre === 8 && !stroke
  const guide = control.take && active && request <= env.room + 0.001
  // Release the braced hold before the arms fold back toward the body.
  control.guide = guide
    ? control.attack *
      (1 - ease(control.block / 0.35)) *
      (1 - ease((age - 0.1) / (control.hedge ? 3.45 : 4.7)))
    : 0
  if (control.take === 9 && !control.hedge) {const fade=s.joint ? 0.36 : 0.54; control.guide *= 1 - ease((age+fade)/fade)}
  control.setback += control.guide * (control.take === 9 ? 0.31 : 0.266) * (1 - ease((age + 1.65) / 1.8))
  control.short = Math.max(control.short, control.attack * ease((age + 3) / 3))
  control.flank = env.flank
  control.ahead = s.grip.ahead
  control.f = clock - Math.ceil(clock) + 1
  return control
}

// Local hand and point, 0.1 mm, sampled at 1/8 step from the accepted
// 07–09 clips (converge/bake). The pole stays rigid during interpolation.
// 0 A.D. / Wildfire Games and contributors, CC BY-SA 3.0.
const lines = {
  7: [
    [-7298, 9923, 2360, 16129, 8253, 4768],
    [-7281, 9969, 2396, 16164, 8205, 4549],
    [-7234, 9995, 2427, 16218, 8182, 4454],
    [-7153, 10007, 2452, 16304, 8205, 4436],
    [-7035, 10010, 2470, 16429, 8290, 4453],
    [-6869, 10025, 2504, 16607, 8420, 4444],
    [-6658, 10061, 2568, 16830, 8525, 4400],
    [-6401, 10113, 2656, 17097, 8564, 4349],
    [-6097, 10123, 2763, 17403, 8470, 4328],
    [-5734, 10155, 2874, 17766, 8418, 4349],
    [-5329, 10202, 2973, 18178, 8515, 4381],
    [-4893, 10236, 3049, 18629, 8711, 4397],
    [-4436, 10256, 3090, 19105, 8980, 4355],
    [-3969, 10276, 3102, 19583, 9156, 4330],
    [-3484, 10299, 3123, 20069, 9217, 4354],
    [-2979, 10311, 3178, 20580, 9289, 4339],
    [-2458, 10308, 3284, 21121, 9481, 4170],
    [-1963, 10250, 3388, 21635, 9699, 3910],
    [-1535, 10176, 3424, 22070, 9815, 3741],
    [-1178, 10100, 3416, 22428, 9798, 3710],
    [-894, 10024, 3387, 22706, 9585, 3874],
    [-641, 10007, 3394, 22952, 9382, 4035],
    [-392, 10030, 3435, 23202, 9391, 3998],
    [-178, 10057, 3481, 23424, 9557, 3817],
    [-37, 10044, 3515, 23571, 9815, 3561],
  ],
  8: [
    [-4746, 8069, 3016, 18797, 9384, 4216],
    [-4880, 8501, 2843, 18675, 9653, 3949],
    [-5063, 8897, 2703, 18500, 9327, 4124],
    [-5194, 9167, 2621, 18356, 9034, 4297],
    [-5193, 9331, 2600, 18363, 9189, 4196],
    [-5134, 9453, 2597, 18421, 9202, 4182],
    [-5061, 9570, 2582, 18475, 8963, 4356],
    [-4982, 9709, 2547, 18502, 8526, 4675],
    [-4775, 9809, 2512, 18660, 8232, 4911],
    [-4402, 9845, 2563, 19040, 8338, 4938],
    [-3950, 9872, 2694, 19527, 8632, 4868],
    [-3470, 9865, 2767, 20013, 8706, 4921],
    [-2885, 9728, 2790, 20605, 8766, 4970],
    [-2144, 9532, 2918, 21392, 9109, 4741],
    [-1412, 9326, 3122, 22150, 9199, 4620],
    [-715, 9050, 3336, 22852, 9011, 4761],
    [59, 8790, 3485, 23642, 9309, 4465],
    [797, 8613, 3570, 24368, 9919, 3884],
    [1361, 8441, 3673, 24920, 9978, 3814],
    [1808, 8322, 3736, 25356, 10022, 3760],
    [2178, 8288, 3737, 25699, 10310, 3477],
    [2441, 8255, 3737, 25954, 10356, 3423],
    [2566, 8225, 3732, 26090, 10218, 3544],
    [2598, 8251, 3702, 26119, 10276, 3475],
    [2594, 8280, 3685, 26103, 10428, 3322],
  ],
  9: [
    [-5978, 9705, 2801, 17601, 10810, 3300],
    [-5887, 9635, 2757, 17678, 11031, 3162],
    [-5778, 9788, 2641, 17807, 10596, 3367],
    [-5593, 9845, 2577, 17993, 10289, 3543],
    [-5353, 9604, 2578, 18222, 10629, 3347],
    [-5117, 9339, 2518, 18428, 10982, 3132],
    [-4862, 9302, 2534, 18686, 10873, 3210],
    [-4613, 9296, 2604, 18943, 10742, 3283],
    [-4404, 9220, 2663, 19150, 10738, 3259],
    [-4231, 9140, 2688, 19323, 10641, 3310],
    [-4079, 9158, 2762, 19484, 10481, 3410],
    [-3959, 9384, 2938, 19623, 10443, 3420],
    [-3889, 9723, 3036, 19709, 10185, 3641],
    [-3609, 10086, 3041, 19985, 9913, 3872],
    [-3197, 10276, 3160, 20405, 10040, 3745],
    [-2671, 10323, 3248, 20938, 10351, 3417],
    [-2123, 10393, 3184, 21486, 10349, 3357],
    [-1563, 10488, 3095, 22047, 10383, 3262],
    [-990, 10532, 3036, 22620, 10612, 2987],
    [-357, 10488, 2989, 23248, 10886, 2680],
    [363, 10424, 2961, 23954, 11170, 2376],
    [1020, 10405, 2946, 24597, 11358, 2166],
    [1500, 10349, 2970, 25085, 11197, 2299],
    [1873, 10301, 2987, 25447, 11305, 2185],
    [2064, 10285, 2982, 25631, 11382, 2110],
  ],
}
function guidedPoint(c) {
  const track = lines[c.take],
    step = Math.max(0, Math.min(24, 8 * (3 + c.age)))
  const i = Math.min(23, Math.floor(step))
  const sample = (k) =>
    v()
      .fromArray(track[i], k)
      .lerp(v().fromArray(track[i + 1], k), step - i)
      .multiplyScalar(0.0001)
  const hand = sample(0),
    axis = sample(3).sub(hand).normalize()
  // Keep the attack on the same line from lock until extension. A
  // shortened guard turns farther inward to compensate for the grip.
  const end = v().fromArray(track[24], 0).multiplyScalar(0.0001)
  const d = v().fromArray(track[24], 3).multiplyScalar(0.0001).sub(end).normalize()
  const span = 2.361 - c.rear
  const turn =
    Math.asin(((c.rear > 0.001 ? 0.055 : 0.15) - end.z) / (span * Math.hypot(d.x, d.z))) -
    Math.atan2(d.z, d.x)
  const yaw = c.hedge ? 0 : c.rear > 0.001 ? turn : Math.max(-0.13, Math.min(0.13, turn))
  return hand.addScaledVector(axis.applyAxisAngle(v(0, 1, 0), -yaw), span)
}

function alignPoint(base, hand, axis, c) {
  const tip = guidedPoint(c)
  const reach = 2.361 - c.rear
  // Keep the back hand beside the chest rather than following the
  // original animated wrist into the torso on a short thrust.
  const dy = tip.y - (1.176 + 0.046 * c.short),
    dz = tip.z - (0.483 + 0.025 * c.short - 0.17 * c.flank + 0.093 * ease(c.age + 1) * (1 - c.flank))
  const dir = v(Math.sqrt(Math.max(0.01, reach * reach - dy * dy - dz * dz)), dy, dz).normalize()
  const target = tip.addScaledVector(dir, -reach).applyMatrix4(base)
  hand.lerp(target, c.guide)
  axis.lerp(dir.transformDirection(base), c.guide).normalize()
}

function polePose(base, rear, control, plate) {
  const hand = pos(rear)
  const axis = v(0, 1, 0).transformDirection(rear)
  const { age, attack, short, request, limit, high } = control
  if (short > 0) {
    const drive = ease((age + 3.8) / 4.25) * (1 - ease((age - 0.45) / 5.25)) * control.keep
    const deep = ease((control.rear - 0.42) / 0.88)
    const blocked = ease((request - limit) / 0.55) * attack
    // Anticipate at the hip. The rear elbow stays behind the hand. The
    // shoulders and feet still come from the original blended animation.
    const back = -0.055 - 0.075 * deep - attack * (0.21 + 0.05 * deep)
    const thrust = drive * (0.474 - 0.082 * deep) * (1 - 0.7 * blocked)
    const x = back + thrust
    const y = 1.02 + 0.016 * attack + 0.048 * drive + 0.115 * high
    const z = 0.414 - 0.013 * drive + 0.029 * blocked
    // At shield distance work around the visible outside rim. A loaded
    // short guard keeps the point off the opponent until the forward stroke.
    const yaw =
      -0.18 -
      0.16 * deep +
      0.25 * blocked +
      (0.26 - 0.18 * attack) * deep +
      0.225 * control.shield +
      0.095 * control.row
    const pitch = 0.074 + 0.04 * high - 0.028 * attack + 0.025 * drive
    const dir = v(Math.cos(yaw), pitch, Math.sin(yaw)).normalize().transformDirection(base)
    hand.lerp(v(x, y, z).applyMatrix4(base), short)
    axis.lerp(dir, short).normalize()
  }
  // The walking guard can sweep across the front rank before either
  // hand has started to slide. Carry outside the shoulder until loaded.
  if (control.carry > 0) {
    const outside = v(0, 0, 1).transformDirection(base)
    const lane = ease(control.carry / 0.72)
    const side = hand.clone().sub(pos(base)).dot(outside)
    const inward = -0.17 * ease((control.rear - 0.15) / 0.75)
    hand.addScaledVector(outside, lane * Math.max(0, 0.38 - side))
    axis.addScaledVector(outside, lane * Math.max(0, inward - axis.dot(outside))).normalize()
  }
  if (control.guide) alignPoint(base, hand, axis, control)
  if (control.carry && age > 0) {
    const rise = control.carry * ease(age / 4) * (1 - ease((age - 6) / 4))
    axis.addScaledVector(v(0, 1, 0), 0.215 * rise).normalize()
  }
  if (control.block > 0) braceAtShield(hand, axis, base, control, plate)
  // Withdraw on the shared shaft before solving either wrist.
  if (control.carry && control.guide) {
    const outer = v(0, 0, 1).transformDirection(base)
    const forward = v(1, 0, 0).transformDirection(base)
    const length = 2.361 - control.rear
    const tip = hand.clone().addScaledVector(axis, length)
    for (const a of control.ahead) {
      const mid = v(mix(a.px, a.x, control.f), 0, mix(a.pz, a.z, control.f))
      const delta = mid.sub(hand)
      const across = delta.dot(outer)
      if (across > 0) continue
      const along = delta.dot(forward)
      const x = along / Math.max(0.5, axis.dot(forward))
      if (x < 0.2 || x > length + 0.33) continue
      const near = Math.max(0, along - length * axis.dot(forward))
      const min = Math.sqrt(Math.max(0, 0.305 ** 2 - near ** 2))
      const add = Math.max(0, across + min - Math.min(length, x) * axis.dot(outer))
      tip.addScaledVector(outer, ((add * length) / Math.min(length, x)) * ease((0.33 - near) / 0.07))
    }
    axis.copy(tip).sub(hand).normalize()
  }
  if (control.withdraw) hand.addScaledVector(axis, -0.105 * control.withdraw)
  return { hand, axis }
}

function braceAtShield(hand, axis, base, control, plate) {
  const { age } = control
  const weight = control.block
  const reach = 2.361 - control.rear
  const phase = Math.min(1, Math.max(0, 1 + age / 3))
  const extension = maxShift - control.rear
  const stopAt = Math.max(0.41 + extension, control.distance - 0.56)
  const tip = shortLine.getPoint(phase)
  // The additional bare wood lowers the point while the hands rise.
  tip.x = Math.min(tip.x + 1.025 * extension, stopAt)
  tip.y -= 0.08 * extension * (1 - ease(phase))
  tip.z += 0.086 * extension * (1 - ease(phase))
  // A high butt and a lowered point keep the forearm off the chest
  // while retaining the full length of wood beyond the front hand.
  const dy = tip.y - 1.24,
    dz = tip.z - 0.52
  const dir = v(Math.sqrt(Math.max(0.01, reach * reach - dy * dy - dz * dz)), dy, dz).normalize()
  const target = tip.addScaledVector(dir, -reach).applyMatrix4(base)
  hand.lerp(target, weight)
  axis.lerp(dir.transformDirection(base), weight).normalize()
  const around = 4 * weight * (1 - weight)
  axis.addScaledVector(v(0, 0.115, 0.305).transformDirection(base), 0.33 * around).normalize()
  // Use the final, blended point on entry and withdrawal as well as
  // during the thrust. Plate coordinates follow build-weapons.py.
  if (plate) {
    const forward = v(1, 0, 0).transformDirection(base)
    const dx = forward.clone().transformDirection(plate.inverse)
    const p = hand.clone().addScaledVector(axis, reach).applyMatrix4(plate.inverse)
    const rim = 1 - ease((Math.hypot(p.y, p.z) - 0.45) / 0.36)
    if (dx.x < -0.4 && rim > 0) {
      const start = p.clone()
      let back = 0
      for (let i = 0; i < 4; i++) {
        const radius = Math.hypot(p.y, p.z)
        // The curved board sits behind both the domed boss and the
        // metal edging. Allow for the rivet heads on the way back out.
        const board = 0.098 - 0.049 * (Math.min(0.435, radius) / 0.435) ** 2
        const boss = 0.081 * ease((0.14 - radius) / 0.06)
        const edging = 0.008 * ease((radius - 0.33) / 0.045)
        const stop = board + 0.01 + boss + edging
        back = Math.max(0, stop - start.x) / -dx.x
        p.copy(start).addScaledVector(dx, -back)
      }
      hand.addScaledVector(
        forward,
        -back * rim * plate.weight * ease(weight / 0.35) * ease((-dx.x - 0.4) / 0.18),
      )
    }
  }
}

// Two-link IK up to the wrist, plus the palm beyond it. Bend in opposite
// planes: the rear elbow opens out, the front elbow hangs under the shaft.
// The thumb runs along Y. Both hands can roll independently about that axis.
function arm(shoulder, hand, shaft, side, base, block) {
  const d = hand.clone().sub(shoulder),
    distance = Math.max(1e-5, d.length())
  if (distance === 1e-5) d.set(0, -1, 0)
  d.normalize()
  const length = 0.311,
    fore = 0.318,
    depth = 0.096
  // As the shoulder passes the fist, let the rear palm square up with the wood.
  const lead =
    side === 1 ? 0.049 - 0.024 * ease((-d.dot(shaft) * distance - 0.2) / 0.115) : 0.002 - 0.025 * block
  const radial = shaft.clone().projectOnPlane(d)
  const across = radial.length()
  if (across < 0.0001) radial.copy(v(0, 1, 0).transformDirection(base)).projectOnPlane(d)
  radial.normalize()
  const normal = d.clone().cross(radial)
  let span = fore + Math.hypot(depth, lead)
  const direction = v(),
    x = v(),
    offset = v()
  for (let j = 0; j < 3; j++) {
    const cosine = Math.min(
      1,
      Math.max(-1, (distance * distance + span * span - length * length) / (2 * distance * span)),
    )
    const radius = Math.sqrt(Math.max(0, 1 - cosine * cosine))
    const along =
      ((side === 1 ? 0.715 : -0.225 - 0.275 * block) - cosine * d.dot(shaft)) / Math.max(0.001, across)
    const maximum = 0.97 * radius
    // A very close guard crosses the elbow's usual bend plane. Ease
    // into the limit to keep the wrist roll smooth on both sides of it.
    const tangent = mix(
      Math.max(-maximum, Math.min(maximum, along)),
      maximum * Math.tanh(along / Math.max(1e-6, maximum)),
      ease(block / 0.45),
    )
    direction
      .copy(d)
      .multiplyScalar(cosine)
      .addScaledVector(radial, tangent)
      .addScaledVector(normal, -side * Math.sqrt(Math.max(0, radius * radius - tangent * tangent)))
    x.copy(direction).projectOnPlane(shaft).normalize()
    offset.copy(x).multiplyScalar(depth).addScaledVector(shaft, lead)
    const projection = direction.dot(offset)
    span = projection + Math.sqrt(fore * fore - offset.lengthSq() + projection * projection)
  }
  const wrist = hand.clone().sub(offset)
  const elbow = hand.clone().addScaledVector(direction, -span)
  const frame = new Matrix4().makeBasis(x, shaft, x.clone().cross(shaft)).setPosition(wrist)
  return { wrist, elbow, frame }
}

export function holdPike(a, s, human, control, reach, shields) {
  const plate = control.block && shields?.find((p) => p.id === s.u.aim && p.weight > 0)
  const {hand,axis}=control.aim ?? polePose(s.base,human.right,control,plate)
  const right = pos(a.bones.UpperR.matrixWorld),
    left = pos(a.bones.UpperL.matrixWorld)
  const offset = axis.clone().multiplyScalar(control.spacing)
  const forward = v(1, 0, 0).transformDirection(s.base)
  const centre = pos(a.bones.Thorax.matrixWorld)
  const clearance = hand.clone().add(offset).sub(centre).dot(forward)
  if (clearance < 0.206 && control.short > 0)
    hand.addScaledVector(
      forward,
      (0.206 - clearance) * control.short * (1 - control.block) * (1 - control.guide),
    )
  // The rear wrist cannot turn back on itself when a long wind-up
  // takes the fist behind its shoulder. Keep the butt clear of the elbow.
  const backward = right.clone().sub(hand).dot(axis)
  const drawLimit = 0.34 - 0.08 * control.short + 0.25 * Math.max(control.block, control.guide)
  if (backward > drawLimit) hand.addScaledVector(axis, backward - drawLimit)
  const anchor = left.clone().sub(offset)
  // Constrain the *pair*, not the individual fingers. Preserve the
  // rigid shaft even when a blended shoulder approaches full extension.
  for (let pass = 0; pass < 5; pass++) {
    for (const p of [anchor, right]) {
      const dist = hand.distanceTo(p)
      if (dist > 0.664) hand.lerp(p, 1 - 0.664 / dist)
    }
  }
  for (const side of [1, -1]) {
    const id = side === 1 ? 'R' : 'L'
    const target = side === 1 ? hand : hand.clone().add(offset)
    const shoulder = side === 1 ? right : left
    const { frame, elbow } = arm(shoulder, target, axis, side, s.base, Math.max(control.block, control.guide))
    const b = a.bones['Hand' + id]
    reach(a, 'Upper' + id, 'Forearm' + id, 'Hand' + id, frame, elbow.sub(shoulder))
    b.position.copy(target).applyMatrix4(b.parent.matrixWorld.clone().invert())
    // The bare wood tapers beyond the two leather bindings. Curl the
    // padded fingers to match it, allowing slack while passing a collar.
    const g = control.rear + (side === 1 ? 0 : control.spacing)
    const bare = ease((g - 0.61) / 0.11) * (1 - ease((g - 1.49) / 0.11))
    const squeeze = 1 - 0.18 * bare
    a.bones['Grip' + id].scale.set(squeeze, 1, squeeze)
    if (a.hierarchy) a.hierarchy.hand(b)
    else b.updateWorldMatrix(false, true)
  }
  human.right = a.socket('WeaponR')
  human.left = a.socket('WeaponL')
  // Roll of a mitten is not roll of the wood. Use a stable shaft frame.
  const x = v(0, 1, 0).transformDirection(s.base).projectOnPlane(axis).normalize()
  human.shaft = new Matrix4()
    .makeBasis(x, axis, x.clone().cross(axis))
    .setPosition(hand.clone().addScaledVector(axis, -control.rear))
  a.root.userData.pike = control
}
