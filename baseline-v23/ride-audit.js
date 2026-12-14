// Quantify the same instanced meshes used by the browser, sampled at 120 Hz.
// No renderer state is used by the battle model.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { chapters, practice } from './ride-scenes.js'
import { advance, duel } from './pose-scenes.js'
import { probe, point } from './mesh-probe.js'
import { drawPosition } from './riding-pose.js'
import { ground } from './terrain.js'
const dir = (m) => new Vector3().setFromMatrixColumn(m, 1).normalize()
const degrees = 180 / Math.PI
const dotAngle = (a, b) => dir(a).angleTo(dir(b)) * degrees
const abs = Math.abs
const round = (n) => +n.toFixed(5)
const fmt = (obj) =>
  Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, typeof v === 'number' ? round(v) : v]))
function disk(m, shield, len) {
  const frame = shield.clone().invert().multiply(m)
  const a = point(frame),
    b = point(frame, 0, len)
  const v = b.clone().sub(a)
  const t = Math.min(1, Math.max(0, (0.07 - a.x) / v.x))
  const hit = a.clone().addScaledVector(v, t)
  const r = Math.hypot(hit.y, hit.z)
  let gap = Infinity,
    domed = Infinity
  for (let i = 0; i <= 100; i++) {
    const p = a.clone().addScaledVector(v, i / 100)
    const radius = Math.hypot(p.y, p.z)
    gap = Math.min(gap, Math.hypot(p.x - 0.07, Math.max(0, radius - 0.435)))
    if (radius < 0.131)
      domed = Math.min(domed, abs(p.x - 0.115 - 0.086 * Math.sqrt(1 - (radius / 0.131) ** 2)))
  }
  return { inside: t > 0 && t < 1 && r < 0.42, gap, domed: Math.min(gap, domed) }
}
export async function drill() {
  const now = await probe(),
    old = await probe('v21'),
    rows = []
  for (const c of chapters.filter((c) => c.k === 3)) {
    const b = practice(c)
    let prev,
      topAngle = 0,
      topLocal = 0,
      topWrist = 0,
      topElbow = 0,
      topSword = 0,
      loc = '',
      worstSword = 0,
      worstChange = 0,
      bind = 0,
      left = 0,
      quality = 0
    let first,
      firstFast,
      firstLow,
      firstReturn,
      arc = 0,
      arcSamples = 0,
      nearContact = null,
      flatGap = null,
      cross = 0,
      before = 0,
      after = 0
    const last = c.tick + c.after
    for (let frame = 0; frame <= 6 * last; frame++) {
      const t = frame / 6
      advance(b, t)
      const u = b.units[0],
        v = b.units[2]
      const p = now(b, t, 0, true)
      const part = (k) => {
        assert.equal(p[k].length, 1, k)
        return p[k][0]
      }
      const m = part('gear31'),
        s = part('sabre3'),
        hand = point(part('fingers1'))
      const shield = part('gear3-1fine')
      const elbow = point(p.arm1[1])
      const q = drawPosition(u, t)
      if (q <= 0.42 || q >= 0.52) bind = Math.max(bind, hand.distanceTo(point(q <= 0.42 ? m : s)))
      left = Math.max(left, point(part('fingers-1')).distanceTo(point(shield)))
      if (frame % 6 === 0) {
        const far = now(b, t, 0, false)
        for (const [high, key] of [
          [m, 'gear31'],
          [s, 'sabre3'],
          [shield, 'gear3-1'],
        ])
          quality = Math.max(quality, ...far[key][0].elements.map((x, i) => abs(x - high.elements[i])))
      }
      const height = Math.asin(dir(m).y) * degrees
      const dx = u.sign * Math.cos(u.a),
        dz = u.sign * Math.sin(u.a)
      const slope =
        Math.atan2(
          ground(u.x + 0.69 * dx, u.z + 0.69 * dz) - ground(u.x - 0.69 * dx, u.z - 0.69 * dz),
          1.38,
        ) * degrees
      const gap = Math.hypot(u.x - v.x, u.z - v.z)
      if (t > 0 && height < 10 && u.level >= 8 && !first) first = { t: round(t), gap: round(gap) }
      if (t > 0 && u.forward > 8 && !firstFast) firstFast = t
      if (u.forward > 6.5 && gap > 8 && u.level === 11 && !q) {
        arc = Math.max(arc, abs(height - slope))
        arcSamples++
      }
      if (c.name === 'wheel' && t > c.tick) {
        if (!firstLow && height > 37) firstLow = round(t)
        if (firstLow && height < 10 && !firstReturn) firstReturn = round(t)
      }
      const x = u.x + (b.tick - t) * ((u.px ?? u.x) - u.x)
      const z = u.z + (b.tick - t) * ((u.pz ?? u.z) - u.z)
      const local = hand.clone().sub(new Vector3(x, ground(x, z), z))
      if (prev) {
        topLocal = Math.max(topLocal, local.distanceTo(prev.local))
        const wrist = hand.distanceTo(prev.hand),
          e = elbow.distanceTo(prev.elbow)
        const a = dotAngle(m, prev.m),
          sw = dotAngle(s, prev.s)
        if (a > topAngle) {
          topAngle = a
          loc = round(t)
        }
        if (sw > topSword) {
          topSword = sw
          worstSword = round(t)
        }
        if (wrist > topWrist) {
          topWrist = wrist
          worstChange = round(t)
        }
        topElbow = Math.max(topElbow, e)
      }
      prev = { hand, m, s, elbow, local }
      if ((c.name === 'horse' || c.name === 'halt') && t >= c.tick - 12 && t <= c.tick + 12) {
        const guard = now(b, t, 2, true)['gear0-1fine'][0]
        const hit = c.name === 'horse' ? disk(m, guard, 2.811) : disk(s, guard, 0.826)
        if (hit.inside) cross++
        if (t === c.tick) {
          nearContact = hit.domed
          flatGap = hit.gap
        }
        if (t === c.tick - 4) before = hit.gap
        if (t === c.tick + 4) after = hit.gap
      }
    }
    rows.push(
      fmt({
        name: c.name,
        tick: c.tick,
        frames: 6 * last + 1,
        first,
        firstFast,
        firstLow,
        firstReturn,
        arc,
        arcSamples,
        bind,
        left,
        quality,
        topAngle,
        loc,
        topSword,
        worstSword,
        topWrist,
        worstChange,
        topElbow,
        topLocal,
        cross,
        nearContact,
        flatGap,
        before,
        after,
      }),
    )
  }
  const comparison = []
  for (const version of ['v21', 'v22']) {
    const c = chapters.find((c) => c.name === 'charge'),
      b = version === 'v21' ? duel(c) : practice(c)
    const expose = version === 'v21' ? old : now
    let firstFlat,
      n = 0,
      count = 0,
      vertical = 0,
      speed = 0
    const poses = []
    for (let t = 1; t < 180; t++) {
      advance(b, t)
      const u = b.units[0],
        v = b.units[2]
      const m = expose(b, t, 0, true).gear31[0]
      const h = Math.asin(dir(m).y) * degrees
      const gap = Math.hypot(u.x - v.x, u.z - v.z)
      const a = fmt({ tick: t, height: h, gap, speed: Math.hypot(u.vx, u.vz) })
      if (!firstFlat && abs(h) < 10) firstFlat = a
      if (gap >= 8 && a.speed >= 6.25) {
        n++
        if (abs(h) < 10) count++
        vertical += abs(h)
        speed += a.speed
      }
      if ([10, 25, 35, 45, 55, 65, 75, 85].includes(t)) poses.push(a)
      if (b.events.some((e) => e[2] === 0 && e[4])) {
        comparison.push({
          version,
          firstFlat,
          contact: a,
          fastFrames: n,
          flat: count,
          mean: round(vertical / n),
          speed: round(speed / n),
          poses,
        })
        break
      }
    }
  }
  return { rows, comparison }
}
if (import.meta.main) {
  const result = await drill()
  console.table(result.rows.map(({ first, ...r }) => r))
  console.log(JSON.stringify(result.comparison))
  writeFileSync('ride-v22/motion.json', JSON.stringify(result, null, 2) + '\n')
}
