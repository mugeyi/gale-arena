// Round-nine display only. The locked tables are read-only. Contact time
// affects the follow-through only, never the approach or the blade angle.
import { Vector3 as V, Matrix4 as M, Quaternion as Q } from 'three'
import { ease } from '../../motion.js'
import { holdPike } from '../../pike-grip.js'
import { weapon as foot } from '../../combat-lab/fit/shape.js'
import { weapon as field, at, line } from '../../combat-lab/flight/space.js'
import { hedge } from '../../combat-lab/flight/close.js'
import { trailSample } from '../../view-motion.js'

const v = (p) => new V(...p),
  pos = (m) => new V().setFromMatrixPosition(m),
  rot = (m) => new Q().setFromRotationMatrix(m).normalize()
const up = new V(0, 1, 0),
  one = new V(1, 1, 1),
  straight = Math.hypot(0.152, 0.933)
const side = (s) => new V(0, 0, 1).transformDirection(s.base)
function note(s, t, test) {
  for (let k = 0; k <= 13; k++) {
    const rows = k === 0 ? s.joint.notes : trailSample(s.u, s.joint.tick - k)?.contacts
    if (!rows?.length) continue
    for (let i = rows.length - 1; i >= 0; i--) {
      const n = rows[i]
      if (n.tick < t - 13) break
      if (n.id === s.u.id && test(n) && t >= (n.hit?.t ?? n.tick)) return n
    }
  }
}
export function easeLance(s, t) {
  if (s.k !== 3 || !s.m || !s.acting?.primaryGrip) return
  const waiting = note(s, t, (n) => n.code === 'yield')
  if (!waiting) return
  const age = t - waiting.tick
  s.yield = ease(age / 1.5) * (1 - ease((age - 5) / 4))
  s.acting.aligned *= 1 - s.yield
}
export function prepare(a, s, t) {
  a.root.userData.jointPose = undefined
  // Keep the horse's head to the outside of a mounted sidearm cut.
  // Spread the turn over the neck, before the bridle and reins are drawn.
  const j = s.u.field
  if (s.m && s.actor && j?.mode === 'sabre' && !s.fall && !s.air) {
    const w = ease((t - j.start + 1) / 4) * (1 - ease((t - j.end - 1) / 4))
    if (w > 0) {
      s.sabre = w
      for (const [i, yaw] of [0.13, 0.08, 0.04].entries()) {
        const bone = s.actor.bones['Neck' + i]
        const inv = rot(bone.parent.matrixWorld).invert()
        const axis = up.clone().applyQuaternion(inv)
        bone.quaternion.premultiply(new Q().setFromAxisAngle(axis, yaw * w))
        bone.updateWorldMatrix(false, true)
      }
    }
  }
  const stroke = s.u.stroke
  s.jointCut =
    stroke?.clip <= 5 && stroke.clip !== 2 && stroke.end === s.endTick
      ? ease((t - stroke.start + 1) / Math.max(1, stroke.end - stroke.start - 2)) *
        (1 - ease((t - stroke.end) / 4))
      : 0
}
function frame(q, p) {
  return new M().compose(p, q, one)
}
function aim(matrix, direction, local = up) {
  const q = rot(matrix)
  return new Q().setFromUnitVectors(local.clone().applyQuaternion(q), direction).multiply(q)
}
// Project a preferred rigid grip onto the reachable spherical cap about
// the tip. At full extension retain the arm limit and give up excess reach.
function fit(point, grip, shoulder, length, arm = 0.621) {
  const axis = point.clone().sub(grip).normalize()
  const span = point.clone().sub(shoulder),
    d = span.length()
  if (d < 1e-6) return axis
  span.normalize()
  const cosine = (d * d + length * length - arm * arm) / (2 * d * length)
  if (cosine <= axis.dot(span)) return axis
  if (cosine >= 1) return span
  const radial = axis.projectOnPlane(span).normalize()
  return span
    .multiplyScalar(cosine)
    .addScaledVector(radial, Math.sqrt(1 - cosine * cosine))
    .normalize()
}
function reachGrip(a, s, id, goal, weight, reach, correction = weight) {
  const name = 'Hand' + id
  const before = a.socket(name)
  const q = rot(before).slerp(rot(goal), weight)
  const hand = pos(before).lerp(pos(goal), weight)
  // On recovery a direct cross-fade can cut through the inside rim of
  // the shield. Lead with the elbow and round the hand away from the rim.
  if (id === 'R' && s.k === 0 && s.returning) hand.addScaledVector(side(s), 0.19 * 4 * weight * (1 - weight))
  if (id === 'R' && s.sabre) {
    const room = hand.clone().sub(pos(s.actor.bones.Neck0.matrixWorld)).dot(side(s))
    hand.addScaledVector(side(s), Math.max(0, 0.59 - room) * s.sabre * (1 - ease(weight)))
  }
  const target = frame(q, hand)
  const pole = pos(a.bones['Forearm' + id].matrixWorld)
    .sub(pos(a.bones['Upper' + id].matrixWorld))
    .normalize()
  const bend = new V(-0.83, -0.92, id === 'R' ? 0.43 : -0.42).transformDirection(s.base)
  reach(a, 'Upper' + id, 'Forearm' + id, name, target, pole.lerp(bend, 0.73 * correction))
  if (s.k !== 2) return
  // Use a vertical reference for the forearm roll through the overhead
  // cut. The authored pole can point back on itself during the draw.
  const windup = s.acting.age < -3
  const fade = windup ? ease((correction - 0.22) / 0.34) : ease((correction - 0.8) * 5)
  if (!fade) return
  const fore = a.bones['Forearm' + id],
    wrist = a.bones[name]
  const qHand = rot(wrist.matrixWorld)
  const y = pos(wrist.matrixWorld).sub(pos(fore.matrixWorld)).normalize()
  const forward = new V(1, 0, 0).transformDirection(s.base)
  const x = forward.applyQuaternion(new Q().setFromUnitVectors(up, y))
  const roll = new M().makeBasis(x, y, x.clone().cross(y))
  fore.quaternion.slerp(rot(fore.parent.matrixWorld).invert().multiply(rot(roll)), fade)
  fore.updateWorldMatrix(false, true)
  wrist.quaternion.copy(rot(wrist.parent.matrixWorld).invert().multiply(qHand))
  wrist.updateWorldMatrix(false, true)
}
function press(a, s, path, weight, reach) {
  const [center, above, normal] = path.map(v)
  const x = normal.sub(center).normalize(),
    y = above.sub(center).projectOnPlane(x).normalize()
  const h = new M().makeBasis(x, y, x.clone().cross(y)).setPosition(center.addScaledVector(x, -0.06))
  reachGrip(a, s, 'L', h, weight, reach)
}
function paired(a, start, point, length, spacing) {
  const r = pos(a.bones.UpperR.matrixWorld),
    l = pos(a.bones.UpperL.matrixWorld)
  let axis = fit(point, start, r, length)
  for (let n = 0; n < 5; n++) {
    axis = fit(point, point.clone().addScaledVector(axis, spacing - length), l, length - spacing)
    axis = fit(point, point.clone().addScaledVector(axis, -length), r, length)
  }
  const hand = point.clone().addScaledVector(axis, -length)
  const left = l.addScaledVector(axis, -spacing)
  for (let i = 0; i < 8; i++)
    for (const p of [left, r]) {
      const d = p.distanceTo(hand)
      if (d > 0.621) hand.lerp(p, 1 - 0.621 / d)
    }
  return { axis, hand }
}
function cut(a, s, start, point, edge, weight, reach) {
  const length = s.k === 0 || s.k === 5 ? straight : s.k === 2 ? 1.04 : 0.826
  const shoulder = pos(a.bones.UpperR.matrixWorld)
  if (s.k === 2) {
    const offset = s.acting.gripOffset
    const forward = new V(1, 0, 0).transformDirection(s.base)
    // The greatsword travels through a short-radius arc. A chord
    // through the inner reach limit has no rigid two-hand solution.
    // Keep the pair together there, then recover the exact tip on extension.
    const axis = point.clone().sub(start).normalize()
    const l = pos(a.bones.UpperL.matrixWorld)
    const span = Math.min(point.distanceTo(shoulder) - length, point.distanceTo(l) - length + offset)
    const extra = ease((span + 0.49) / 0.145)
    if (extra > 0) axis.lerp(paired(a, start, point, length, offset).axis, extra).normalize()
    const hand = point.clone().addScaledVector(axis, -length)
    const before = a.socket('HandR')
    const source = up.clone().transformDirection(before)
    const middle = forward.clone().multiplyScalar(1.5 * weight * (1 - weight))
    const dir = source.lerp(axis, weight).add(middle).normalize()
    const x = up.clone().negate().applyQuaternion(new Q().setFromUnitVectors(forward, dir))
    const q = new Q()
      .setFromUnitVectors(forward, dir)
      .multiply(aim(before, forward))
      .slerp(rot(new M().makeBasis(x, dir, x.clone().cross(dir))), ease((weight - 0.38) / 0.44))
    const target = pos(before).lerp(hand, weight)
    const left = pos(a.bones.UpperL.matrixWorld).addScaledVector(dir, -offset)
    for (let j = 0; j < 8; j++)
      for (const p of [left, shoulder]) {
        const d = target.distanceTo(p)
        if (d > 0.626) target.lerp(p, 1 - 0.626 / d)
      }
    reachGrip(a, s, 'R', frame(q, target), 1, reach, weight)
    reachGrip(a, s, 'L', frame(q, target.addScaledVector(dir, offset)), 1, reach, weight)
    return
  }
  if (s.sabre) {
    const out = side(s)
    const room = start.clone().sub(pos(s.actor.bones.Neck0.matrixWorld)).dot(out)
    // Open the elbow only on low cuts near the chest, so the flat
    // of a high cut still follows the captured segment.
    const height = point.y - pos(s.actor.bones.Neck0.matrixWorld).y
    const outside = 0.375 + 0.165 * (1 - ease((height - 0.13) / 0.21))
    start = start.clone().addScaledVector(out, Math.max(0, outside - room) * s.sabre)
  }
  const axis = fit(point, start, shoulder, length)
  const grip = point.clone().addScaledVector(axis, -length)
  const cross = edge?.clone().projectOnPlane(axis).normalize()
  let goal
  if (length === straight && cross?.lengthSq() > 0.9) {
    // Use the transverse direction captured with the source blade. Do not
    // derive it from the guided wrist or from the target surface normal.
    const x = axis
      .clone()
      .multiplyScalar(0.152 / length)
      .addScaledVector(cross, 0.933 / length)
    const y = axis
      .clone()
      .multiplyScalar(0.933 / length)
      .addScaledVector(cross, -0.152 / length)
    goal = new M().makeBasis(x, y, x.clone().cross(y)).setPosition(grip)
  } else {
    const local = length === straight ? new V(0.152, 0.933, 0).normalize() : up
    goal = frame(aim(a.socket('HandR'), axis, local), grip)
  }
  reachGrip(a, s, 'R', goal, weight, reach)
}
// A dismounted lance keeps the original butt, guard and tip. Slide real
// wood through the pair of hand sockets while preparing the thrust.
function longarm(a, s, human, start, point, pull, weight, reach, trace) {
  const spacing = 0.424
  const { hand, axis } = paired(a, start, point, 2.811 - pull, spacing)
  const from = a.socket('HandR')
  const offset = axis.clone().multiplyScalar(spacing)
  const x = side(s).negate().projectOnPlane(axis).normalize()
  reachGrip(a, s, 'R', frame(aim(from, axis), hand), weight, reach)
  const front = hand.clone().add(offset)
  const palm = new M().makeBasis(x, axis, x.clone().cross(axis)).setPosition(front)
  reachGrip(a, s, 'L', palm, weight, reach)
  trace.pull = pull * weight
  const socket = a.socket('WeaponR')
  // The buckler is strapped outside the front forearm. Let the shaft
  // slide past its handle, with the slings behind the front glove.
  const palmFrame = a.socket('WeaponL')
  const strap = ease(weight / 0.47)
  const dir = up.clone().transformDirection(socket)
  const outward = new V(1, 0, 0).transformDirection(palmFrame).projectOnPlane(dir).normalize()
  const brace = new M().makeBasis(outward, dir, outward.clone().cross(dir))
  const q = rot(palmFrame).slerp(rot(brace), strap)
  human.buckler = frame(q, pos(palmFrame)).multiply(new M().makeTranslation(0.087 * strap, -0.095 * strap, 0))
  trace.buckler = pos(human.buckler).toArray()
  human.longarm = socket.clone().multiply(new M().makeTranslation(0, -trace.pull, 0))
}
function spear(a, s, human, start, tip, weight, reach) {
  const hand = pos(human.right).lerp(start, weight)
  const axis = up
    .clone()
    .transformDirection(human.shaft ?? human.right)
    .lerp(tip.clone().sub(start).normalize(), weight)
    .normalize()
  holdPike(
    a,
    s,
    human,
    { aim: { hand, axis }, rear: 0, spacing: 0.424, short: 0, block: 0, guide: weight },
    reach,
  )
}
function wall(s, t) {
  const { u, joint: b } = s,
    f = t - b.tick + 1
  const impact = note(s, t, (n) => n.code === 'wall')
  const past = impact && trailSample(u, impact.tick)
  const cover = u.cover ?? past?.cover
  if (!cover) return
  const target = b.units[cover.id]
  const relative = (i) => (target[i] - u[i]) * f + (target['p' + i] - u['p' + i]) * (1 - f)
  const d = Math.hypot(relative('x'), relative('z'))
  const weight = impact
    ? 1 - ease((t - impact.hit.t - 0.3) / 3.4)
    : ease((9.6 - d) / 3.5) * ease((u.setTicks - 2) / 4)
  if (!weight) return
  const behind =
    impact?.hit.rear ??
    b.units.some(
      (v) =>
        v.hp &&
        v.team === u.team &&
        v.k === 1 &&
        v !== u &&
        Math.cos(u.a - v.a) > 0.8 &&
        Math.abs((v.x - u.x) * Math.sin(u.a) - (v.z - u.z) * Math.cos(u.a)) < 0.8 &&
        (v.x - u.x) * u.sign * Math.cos(u.a) + (v.z - u.z) * u.sign * Math.sin(u.a) > 0.5 &&
        (v.x - u.x) * u.sign * Math.cos(u.a) + (v.z - u.z) * u.sign * Math.sin(u.a) < 2.4,
    )
  const w = hedge({ ...u, cover }, target, f, behind, b.trial.field)
  return { kind: 'hedge', start: v(w.hand), point: v(w.point.b), weight }
}
function motion(s, t) {
  const u = s.u,
    b = s.joint,
    f = t - b.tick + 1
  if (u.dead || s.fall || s.air || s.acting?.passing) return
  if (u.k === 1) {
    const wait = wall(s, t)
    if (wait) return wait
  }
  const j = u.k === 0 ? u.stroke : u.field
  if (!j || j.clip === 2 || j.start == null || t < j.start - 1) return
  if (
    ![
      'cut',
      'press',
      'mounted',
      'general',
      'soldier',
      'ranger',
      'longarm',
      'sabre',
      'great',
      'pike',
    ].includes(j.mode)
  )
    return

  const open = j.open ?? j.end - 3
  if (t > j.end + 5 || s.endTick < 0) return
  const hit = note(s, t, (n) => n.hit && n.start === j.start && n.mode === j.mode)
  const age = hit ? t - hit.hit.t : 0
  const weight =
    ease((t - j.start + 1) / Math.max(1, open - j.start + 1)) *
    (1 - ease((t - j.end) / 4)) *
    (1 - ease((age - 0.24) / 3.25))
  if (!weight && !s.sabre) return
  // Brake from the resolved fractional contact, not the end of the windup.
  const time = t - (age > 0.24 ? age - 0.12 : (age * age) / 0.48)
  const q = { kind: j.mode, weight, open, end: j.end, phase: time, axis: j.axis, returning: age > 0 }
  if (u.k === 0) {
    const w = foot(j, time - j.end, at(u, f, j.axis))
    return j.clip === 6
      ? { ...q, disc: w.path, point: v(w.path[0]) }
      : { ...q, start: v(w.path[0]), point: v(w.path[2]), edge: v(w.edge) }
  }
  let locked = j
  if (j.axis === undefined) {
    const limit = j.mode === 'longarm' ? 0.085 : j.mode === 'sabre' ? 0.38 : 0
    const tip = limit && line(j.key, 0)[1]
    const adjust = limit ? Math.max(-limit, Math.min(limit, -Math.atan2(tip[2], tip[0]))) : 0
    const turn = u.a - u.pa
    locked = { ...j, axis: u.pa + f * Math.atan2(Math.sin(turn), Math.cos(turn)) + adjust }
  }
  const w = field(locked, u, time, f)
  return {
    ...q,
    axis: locked.axis,
    start: v(w.hand),
    point: v(w.blade.b),
    edge: w.bevel && v(w.bevel),
    pull: j.pull,
  }
}
export function guide(a, s, t, human, reach) {
  const m = motion(s, t)
  if (!m) return
  const contact = human.contact
  human.contact = (shields) => {
    contact?.(shields)
    const trace = (a.root.userData.jointPose = {
      kind: m.kind,
      weight: m.weight,
      open: m.open,
      end: m.end,
      phase: m.phase,
      axis: m.axis,
      hit: s.hit,
      raw: [pos(human.right).toArray(), pos(human.left).toArray()],
      target: m.point.toArray(),
    })
    if (m.disc) press(a, s, m.disc, m.weight, reach)
    else if (m.kind === 'longarm') longarm(a, s, human, m.start, m.point, m.pull, m.weight, reach, trace)
    else if (m.kind === 'hedge' || m.kind === 'pike') spear(a, s, human, m.start, m.point, m.weight, reach)
    else {
      s.returning = m.returning
      cut(a, s, m.start, m.point, m.edge, m.weight, reach)
      human.sidearm = true
    }
    human.right = a.socket('WeaponR')
    human.left = a.socket('WeaponL')
    trace.final = [pos(human.right).toArray(), pos(human.left).toArray()]
  }
}
