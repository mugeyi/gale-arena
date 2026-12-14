// Inspect the exact instance matrices used in the WebGL scene at 120 Hz.
// No inference from animation state labels. Far bodies use instancing;
// fine bodies are skinned, with the same gloves, feet and equipment frames.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { tipOfBow } from './bow-mesh.js'
import { probe, point } from './mesh-probe.js'
import { ground, init, report, step } from './sim.js'
import { recording } from './replay.js'
import { drawPosition } from './riding-pose.js'
import { stepView, seekView } from './view-motion.js'
import { mountDrill, mountChapters } from './mount-scenes.js'
const renderer = await probe()
const foot = (p) => p.y - ground(p.x, p.z)
const center = (a, b) => a.clone().lerp(b, 0.5)
const floor = (p, x = 0, y = 0, z = 0) => foot(point(p, x, y, z))
const round = (n) => Math.round(n * 1e5) / 1e5
const seq = []
function sample(b, t, id, near) {
  const u = b.units[id],
    k = u.k,
    h = b.mounts[u.mount]
  const frames = renderer(b, t, id, near)
  const parts = (key) => frames[key + 'fine'] ?? frames[key]
  const body = parts('body' + k)?.[0],
    animal = parts('horse' + k)?.[0]
  const right = parts('fingers1')?.[0] ?? parts('hand')[1],
    left = parts('fingers-1')?.[0] ?? parts('hand')[0]
  const main = k === 3 ? parts('gear31')[0] : k === 4 ? parts('arc4')[0] : parts('gear51')[0]
  const blade = k === 5 ? main : parts('sabre3')[0]
  const shield = k === 3 ? parts('gear3-1')[0] : k === 4 ? parts('round4')[0] : null
  const pos = {
    hip: center(...frames.leg.map((m) => point(m))),
    chest: center(...frames.arm0.map((m) => point(m))),
    left: point(left),
    right: point(right),
    kit: point(main),
    blade: point(blade),
  }
  if (animal) {
    pos.barrel = point(animal, 0, 1.13, 0)
    pos.crest = point(animal, 1.09, 1.96)
  }
  if (body) pos.head = point(body, 0, 0.792)
  if (shield) pos.shield = point(shield)
  let lowBoot = 5,
    lowKnee = 5,
    lowHoof = 5,
    joint = 0
  const legs = frames.hoof ?? []
  for (const [i, p] of legs.entries()) {
    pos['hoof' + i] = point(p, 0, -0.135)
    lowHoof = Math.min(lowHoof, foot(pos['hoof' + i]))
  }
  for (let i = 0; i < 2; i++) {
    const knee = frames.boot[i],
      boot = frames.shoe[i]
    pos['knee' + i] = point(knee)
    pos['ankle' + i] = point(boot)
    lowBoot = Math.min(lowBoot, floor(boot, 0.174, -0.083), floor(boot, -0.075, -0.083))
    lowKnee = Math.min(lowKnee, floor(knee, 0, -0.08))
    joint = Math.max(
      joint,
      point(frames.arm1[i], 0, 1).distanceTo(point(i ? right : left)),
      point(knee, 0, -0.366).distanceTo(point(boot)),
    )
  }
  assert(legs.length === 0 || legs.length === 4)
  assert.equal(frames.leg.length, 2)
  assert.equal(frames.arm0.length, 2)
  assert.equal(frames.shoe.length, 2)
  if (!near) assert.equal(parts('body' + k).length, 1)
  if (!h?.exit || t < h.exit + (h.dead ? 110 : 43)) assert.equal(legs.length, 4)
  let grip = 0
  const q = drawPosition(u, u.dead ? Math.min(u.dead, t) : t)
  if (k === 5 || q >= 0.99) grip = pos.right.distanceTo(pos.blade)
  if (k === 3) {
    if (q <= 0.42) grip = Math.max(grip, pos.right.distanceTo(pos.kit))
    if (q >= 0.52) grip = Math.max(grip, pos.right.distanceTo(pos.blade))
    grip = Math.max(grip, pos.shield.distanceTo(pos.left))
  }
  if (k === 4) {
    if (q <= 0.36) grip = Math.max(grip, pos.left.distanceTo(pos.kit))
    if (q >= 0.36) grip = Math.max(grip, pos.right.distanceTo(pos.blade))
    if (q >= 0.99) grip = Math.max(grip, pos.shield.distanceTo(pos.left))
  }
  for (const p of Object.values(pos)) assert(Number.isFinite(p.lengthSq()))
  const handFloor = Math.min(foot(pos.left), foot(pos.right))
  const bladeFloor = k === 5 ? floor(blade, 0.152, 0.933) : floor(blade, 0, 0.826)
  const [x, y] = tipOfBow(4)
  pos.peakEnd = k === 3 ? point(main, 0, 2.811) : k === 4 ? point(main, x, y) : point(blade, 0.152, 0.933)
  pos.footEnd = k === 3 ? point(main, 0, -1.035) : k === 4 ? point(main, x, -y) : point(blade, 0, -0.18)
  pos.bladeEnd = k === 5 ? pos.peakEnd : point(blade, 0, 0.826)
  const kitFloor =
    k === 3
      ? Math.min(floor(main, 0, -1.035), floor(main, 0, 2.811))
      : k === 4
        ? Math.min(floor(main, x, y), floor(main, x, -y))
        : bladeFloor
  let rim = 5
  if (shield)
    for (let i = 0; i < 20; i++)
      rim = Math.min(
        rim,
        floor(shield, 0.027, 0.287 * Math.cos(i * Math.PI * 0.1), 0.287 * Math.sin(i * Math.PI * 0.1)),
      )

  return {
    pos,
    joint,
    grip,
    lowBoot,
    lowKnee,
    lowHoof,
    handFloor,
    bladeFloor,
    kitFloor,
    rim,
    hipFloor: foot(pos.hip),
    chestFloor: foot(pos.chest),
    hooves: legs.length,
  }
}
function scan(c, near) {
  const b = c.build?.() ?? mountDrill(c.name)
  const id = c.id ?? 0
  const tape = recording(b)
  const peak = {},
    floor = {},
    samples = new Map()
  let prev,
    frames = 0
  function result(dst, k, v, t, sign = 1) {
    if (!dst[k] || dst[k][0] * sign < v * sign) dst[k] = [v, t]
  }
  const lo = c.exit - 3,
    hi = c.exit + (c.loose ? 46 : Math.max(c.tick - c.exit + 7, 39))
  for (let i = lo * 6; i <= hi * 6; i++) {
    const t = i / 6
    while (b.tick < Math.ceil(t) && !b.result) {
      stepView(b)
      tape.save(b)
    }
    if (b.tick < t) break
    const r = sample(b, t, id, near)
    const { pos } = r
    if (prev)
      for (const k of Object.keys(pos)) {
        if (prev[k]) result(peak, k.replace(/\d$/, ''), prev[k].distanceTo(pos[k]), t)
      }
    for (const k of ['joint', 'grip']) result(peak, k, r[k], t)
    for (const k of [
      'lowBoot',
      'lowKnee',
      'lowHoof',
      'handFloor',
      'bladeFloor',
      'kitFloor',
      'rim',
      'hipFloor',
      'chestFloor',
    ])
      result(floor, k, r[k], t, -1)
    if ([0, 3, 4, 6, 10, 11, 15, 18, 21, 28, 29, 30, 32, 37, 44].includes(t - c.exit)) samples.set(t, pos)
    prev = pos
    frames++
  }
  const final = report(b)
  assert.equal(b.mounts[b.units[id].mount].exit, c.exit)
  let seekError = 0
  for (const [t, pos] of [...samples].reverse()) {
    const x = seekView(tape, t)
    const r = sample(x, t, id, near)
    for (const k of Object.keys(pos)) seekError = Math.max(seekError, r.pos[k].distanceTo(pos[k]))
  }
  assert.deepEqual(report(b), final)
  for (const r of [peak, floor])
    for (const x of Object.values(r)) {
      x[0] = round(x[0])
      x[1] = round(x[1] - c.exit)
    }
  return { name: c.name, id, near, frames, seekError, peak, floor }
}
import { plans } from './orders.js'
const matches = [
  ['fast', 9, 86, 188, 237],
  ['cancel', 1, 38, 763, 801],
  ['shortbow', 1, 43, 728, 771],
  ['struck', 1, 45, 643, 676],
  ['wing', 11, 96, 606, 678],
  ['lord', 9, 99, 896, 932],
].map(([name, j, id, exit, tick]) => ({
  name,
  id,
  build: () => init(17, plans[0], plans[j]),
  exit,
  tick,
}))
for (const c of [...mountChapters(), ...matches]) {
  for (const near of [false, true]) {
    const a = scan(c, near)
    seq.push(a)
    if (!near) console.log(c.name, JSON.stringify([a.peak, a.floor, a.seekError]))
  }
}
const tag = process.argv[2] ?? 'pose'
if (tag !== '--check') writeFileSync('mounts-v24/' + tag + '.json', JSON.stringify(seq, null, 2) + '\n')
for (const { name, peak, floor, seekError } of seq) {
  assert.equal(seekError, 0, name)
  assert(peak.joint[0] < 0.00002 && peak.grip[0] < 0.00002, name + ' socket')
  assert(floor.lowBoot[0] > -0.012 && floor.lowHoof[0] > -0.012, name + ' floor')
  assert(floor.handFloor[0] > 0.07 && floor.lowKnee[0] > -0.006, name + ' limbs')
  assert(
    floor.kitFloor[0] > 0 && floor.bladeFloor[0] > 0 && floor.rim[0] > 0,
    name + ' equipment below terrain',
  )
  assert(
    peak.peakEnd[0] < 0.3 && peak.footEnd[0] < 0.15 && peak.bladeEnd[0] < 0.26,
    name + ' end of prop changed too quickly',
  )
  assert(peak.left[0] < 0.1 && peak.right[0] < 0.1 && peak.hip[0] < 0.085, name + ' frame delta')
}
console.log('PASS mounts, 120 Hz close and field poses, sockets and reverse seeks')
