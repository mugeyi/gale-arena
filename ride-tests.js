import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { init, step, finish, observe, report, hz, shield, separate } from './sim.js'
import { plans, validate, presets } from './orders.js'
import { melee, actual } from './conditions.js'
import { recording, archive, restore } from './replay.js'
import { stepView, seekView } from './view-motion.js'
import { summary } from './debrief.js'
import { kitPlan } from './riding-display.js'
import { policies, changing, swapDuration, measureRide, updateLoadout, lanceRules } from './cavalry.js'
import { practice, chapters } from './ride-scenes.js'
import { drill } from './ride-audit.js'
import { hoofPath, mountedPhase } from './stride.js'
import { inspectPlan, prepare, mirror, pair } from './arena.js'
import * as old from './baseline-v21/sim.js'
import * as oldCup from './baseline-v21/arena.js'
const read = (n) => JSON.parse(readFileSync(n, 'utf8'))
const test = async (name, fn) => {
  await fn()
  console.log('PASS', name)
}
const advance = (b, t, how = step) => {
  while (!b.result && b.tick < t) how(b)
  return b
}
const idle = { name: 'watch', rules: [{ group: 'rider', mode: 'attack' }] },
  attack = { name: 'go', rules: [{ group: 'lance', mode: 'attack' }] }
const only = (k) => Array.from({ length: 5 }, (_, i) => +(i === k))
const scene = (name) => practice(chapters.find((c) => c.name === name))
const plan = read('ride-plan.json')
const to = (u, x, z = 0) => Object.assign(u, { x, z })
await test('mounted initiative stays on the same side of a half-step turn in Node and Edge', () => {
  // Reproduced in the exported three-way cup, independently checked in ride-lockstep.js.
  const b = init(1, plans[1], read('ride-initiative.json'), presets.mounted)
  step(b)
  assert.equal(b.units[39].oldLook, -0.0106118)
  // Isolate the half-grid input from the original #82 turn. The revised path
  // now moves that rider away from the queue before tick 184.
  const exact = init(1, undefined, undefined, [0, 0, 0, 1, 0])
  exact.tick = 183
  const u = exact.units[0]
  Object.assign(u, {
    a: 0.2668088,
    speed: 3.2725,
    cmd: { mode: 'move', x: u.x + 10, z: u.z - 3, face: -0.1, pace: 5 },
  })
  step(exact)
  assert.equal(u.a, 0.1375326)
  assert.equal(u.pa, 0.2668088)
})
await test('mounted stride locks a planted hoof across walk and gallop, including fractional frames', () => {
  for (const speed of [0.4, 1, 2.5, 5, 6.35, 8.2]) {
    const at = (seconds) =>
      hoofPath(
        mountedPhase(speed * seconds, seconds),
        1,
        1,
        Math.min(1, speed / 2.6),
        +(speed > 5),
        +(speed < 2),
        speed,
      )
    const start = at(0.01),
      end = at(0.03)
    assert(start.contact && end.contact)
    assert(Math.abs(start.x - end.x - 0.02 * speed) < 1e-10)
  }
  assert.equal(hoofPath(3.2, 1, 1, 0, 0, 1, 0).lift, 0)
  const stride = chapters.filter((c) => c.k === 3)
  assert.equal(stride.length, 5)
  for (const c of stride) {
    const b = advance(practice(c), c.cueTick)
    const u = b.units[0]
    assert(c.cueFrame > 0 && c.cueFrame < c.length)
    if (c.cueLabel === '持平') assert.equal(u.level, 11)
    else assert(changing(u))
  }
})
await test('early level and unforced gallop on a long clear approach', () => {
  const b = scene('charge'),
    u = b.units[0]
  advance(b, 20)
  assert.equal(u.level, 0)
  advance(b, 31)
  assert(u.level >= 8 && u.run < 8 && !u.wind)
  assert(Math.hypot(u.x - b.units[2].x, u.z - b.units[2].z) > 30)
  for (let i = 0; i < 30; i++) {
    const p = u.level
    step(b)
    assert(u.level >= p && !u.wind && !u.kit)
  }
  assert.equal(u.level, 11)
  assert.equal(actual(u), 8.2)
  advance(b, 98)
  const hit = b.events.find((e) => e[2] === 0 && e[4])
  assert.equal(hit[1], 'charge')
  assert(hit[5] >= 8)
  assert.equal(hit[4], 63)
  assert.equal(u.run, 0)
  assert.equal(u.pre, 2)
  assert(Math.hypot(b.units[2].x - u.x, b.units[2].z - u.z) <= 2.95 + 0.17)
})
await test('corner raises and recovers, no bonus from side displacement or a standing pose', () => {
  const b = scene('wheel'),
    u = b.units[0]
  advance(b, 69)
  assert(u.level === 11 && u.run > 8)
  advance(b, 83)
  assert(u.level < 4 && u.run === 0 && u.speed < 6.35)
  advance(b, 110)
  assert(u.level === 11 && u.run > 8 && actual(u) > 7)
  for (let i = 0; i < 12; i++) measureRide(u, 0, 0)
  assert.equal(u.level, 0)
  assert.equal(u.straight, 0)
  const rider = { x: 0, z: 0, k: 3, a: 0, sign: 1, charge: true, vx: 0, vz: 8.2, speed: 8.2 },
    v = { x: 2, z: 0 }
  assert.equal(melee(rider, v, 2)[1], 23)
  assert.equal(melee({ ...rider, vx: 8.2, vz: 0, kit: 1 }, v, 2)[0], 'cut')
})
function jammed(side = 0, gap = 3.25, delay = 3) {
  const b = init(1, attack, idle, [0, 0, 0, 3, 0], only(0))
  b.tick = 1
  const [u, lead, neighbour, commander, enemy, lord] = b.units
  to(u, 0)
  to(lead, 1.76, 0.1)
  to(neighbour, side ? 0.85 : -8, side ? side * 1.75 : 10)
  to(enemy, gap)
  to(commander, -28)
  to(lord, 28)
  Object.assign(u, { a: 0, jam: delay, cmd: { mode: 'attack', target: enemy.id } })
  for (const v of [lead, neighbour, enemy, commander, lord]) v.a = 0
  step(b)
  return { u, lead, enemy, b }
}
await test('close queue chooses the open side with ordinary turn and collision limits', () => {
  for (const side of [-1, 1]) {
    const { u, lead, b } = jammed(side)
    assert.equal(u.passId, lead.id)
    assert.equal(u.passSide, -side)
    assert.equal(u.a, -side * 0.18)
    while (b.tick < 10) {
      step(b)
      assert(Math.abs(u.a - u.pa) <= 0.1800001)
      assert(Math.hypot(u.x - lead.x, u.z - lead.z) >= u.r + lead.r - 0.01)
      assert.equal(u.run, 0)
      assert.equal(u.wind, 0)
    }
    assert(-side * u.z > 0.3)
  }
  const brief = jammed(0, 3.25, 1).u
  assert.equal(brief.passId, undefined)
  const inReach = jammed(0, 2.9).u
  assert.equal(inReach.passId, undefined)
  assert(inReach.wind > 0)
})
await test('blocked travel loses stored drive and cannot immediately recharge', () => {
  const b = init(17, attack, idle, only(3), only(0)),
    [u, , v] = b.units
  to(u, -1.46)
  to(v, 0)
  Object.assign(u, { speed: 8.2, vx: 8.2, run: 14, level: 11, straight: 11, ready: 100 })
  step(b)
  assert(u.speed < 6 && u.run === 0)
  advance(b, 18)
  assert(u.speed < 0.5 && actual(u) < 0.5 && u.level === 0 && !u.charge)
  assert(Math.hypot(u.x - v.x, u.z - v.z) > 1.45)
  assert(!b.events.some((e) => e[1].startsWith('charge')))
  assert.equal(observe([u, v], 0)[0][0].lane, 0)
  const f = init(0, idle, idle, only(3), only(3))
  const r = to(f.units[0], 0),
    s = to(f.units[2], 1.3)
  separate([r, s])
  assert(Math.abs(s.x - r.x - 1.74) < 1e-5)
})
await test('full battle keeps advance orders clear of permanent friendly queues', () => {
  const b = init(901, plans[8], plans[11])
  const jams = b.units.map(() => 0)
  let worst = 0
  while (!b.result) {
    step(b)
    for (const u of b.units)
      if (u.k === 3 && u.hp) {
        const blocked =
          u.wanted > 1 &&
          actual(u) < 0.5 &&
          u.cmd?.mode === 'attack' &&
          b.units.every((v) => !v.hp || v.team === u.team || Math.hypot(u.x - v.x, u.z - v.z) > 4)
        jams[u.id] = blocked ? jams[u.id] + 1 : 0
        worst = Math.max(worst, jams[u.id])
      }
  }
  assert(worst < hz)
})
await test('same 30 m approach, changing only spacing restores the formed line counter', () => {
  function hit(gap) {
    const b = init(17, attack, idle, only(3), [0, 3, 0, 0, 0])
    to(b.units[0], -30)
    for (const v of b.units.filter((v) => v.k === 1)) to(v, 0, (v.j - 1) * gap)
    advance(b, 100)
    return b.events.find((e) => e[2] === 0 && e[4])
  }
  const a = hit(1.2),
    b = hit(4)
  assert.equal(a[0], b[0])
  assert.equal(a[1], 'checked')
  assert.equal(b[1], 'charge')
  assert(a[4] < b[4] * 0.3)
})
await test('small shield is weaker and narrower, worn with either kit, no rear protection', () => {
  function shot(k, a, kit) {
    const b = init(13, idle, idle, only(k), only(2))
    const [u, , v] = b.units
    to(u, 0)
    to(v, 10)
    u.a = a
    if (kit) Object.assign(u, { kit, defer: 20 })
    b.arrows.push({ id: v.id, sx: v.x, sz: 0, start: -8, end: 1, x: 0, z: 0, power: 21 })
    step(b)
    return b.events[0][4]
  }
  const facing = shot(3, 0)
  assert.equal(facing, shot(3, 0, 1))
  assert(facing > shot(0, 0))
  assert(facing < shot(3, Math.PI / 2))
  assert.equal(shot(3, Math.PI / 2), shot(3, Math.PI))
  assert.equal(shot(3, 1), shot(3, Math.PI))
  assert(shot(0, 1) < shot(0, Math.PI))
  const b = init(0, idle, idle, only(4))
  assert(!shield(b.units[0], 0, 0))
})
await test('three preference thresholds, touch-and-go, movement and transit', () => {
  const trigger = (policy, extra = {}) => {
    const b = init(0, idle, idle, only(3), only(0)),
      [u, , v] = b.units
    to(u, -1.46)
    to(v, 0)
    u.cmd = { mode: 'attack', kitPolicy: policy, ...extra }
    for (b.tick = 1; b.tick <= 20; b.tick++) {
      updateLoadout(b, u, b.units)
      if (changing(u)) return b.tick
    }
    return 0
  }
  assert.deepEqual(
    policies.map((p) => trigger(p)),
    [7, 16, 3],
  )
  assert.equal(trigger('preferSidearm', { mode: 'move' }), 0)
  assert.equal(trigger('auto', { transit: true }), 0)
  const b = init(0, idle, idle, only(3), only(0)),
    [u, , v] = b.units
  to(u, 0)
  to(v, 1.5)
  u.cmd = { mode: 'attack' }
  for (b.tick = 1; b.tick < 60; b.tick++) {
    v.x = b.tick % 7 === 0 ? 5 : 1.5
    updateLoadout(b, u, b.units)
  }
  assert(!u.kit && !u.change)
})
await test('no cooldown reset, attack or instant re-equip during an 18-step handover', () => {
  const b = scene('halt'),
    u = b.units[0]
  advance(b, 65)
  const ready = u.ready
  advance(b, 70)
  assert(changing(u) && u.pending === swapDuration)
  assert.equal(u.run, 0)
  const end = u.change.end
  b.plans[0] = kitPlan(b.plans[0], 'preferPrimary')
  while (b.tick < end) {
    step(b)
    assert.equal(u.ready, ready)
    assert(!(u.wind || u.charge || u.run))
    assert.equal(u.change.end, end)
  }
  assert(u.kit === 1 && u.pending === 0 && !changing(u))
  advance(b, 149)
  const own = b.events.filter((e) => e[2] === 0 && e[4])
  assert(own[1][0] >= ready)
  assert(own.slice(1).every((e) => e[1].startsWith('cut')))
  assert.equal(b.events.filter((e) => e[1] === 'draw-sword').length, 1)
  const side = summary(b).sides[0]
  assert.equal(side.kits.sword, 1)
  assert.equal(side.kits.hits, own.length - 1)
  assert(side.kits.damage > 0)
})
await test('death during a transition cancels that handover once, no delayed ready', () => {
  const b = advance(scene('halt'), 76),
    u = b.units[0]
  assert(changing(u))
  b.arrows.push({ id: 2, sx: 1, sz: 0, start: 70, end: 77, x: u.x, z: u.z, power: 400 })
  advance(b, 140)
  assert.equal(u.dead, 77)
  assert.equal(u.change.cancel, 77)
  assert.equal(u.pending, 0)
  assert(!u.kit && !changing(u))
  assert.deepEqual(
    b.events.filter((e) => e[1] === 'kit-cancel'),
    [[77, 'kit-cancel', 0]],
  )
  assert(!b.events.some((e) => e[2] === 0 && e[1] === 'sword-ready'))
  assert.equal(summary(b).sides[0].kits.lost, 1)
})
await test('time travel during pressure, switch, retreat and return reproduces complete state', () => {
  const b = scene('return'),
    tape = recording(b)
  const snapshots = new Map()
  while (b.tick < 167) {
    stepView(b)
    tape.save(b)
    snapshots.set(b.tick, report(b))
  }
  assert.deepEqual(
    b.events.filter((e) => e[2] === 0 && e[1].includes('ready')).map((e) => e[1]),
    ['sword-ready', 'lance-ready'],
  )
  for (const i of [149, 130, 79, 74, 92, 93, 131, 104, 138, 167, 1, 91, 149]) {
    assert.deepEqual(report(tape.seek(i)), snapshots.get(i))
    assert.deepEqual(report(seekView(tape, i)), snapshots.get(i))
  }
})
await test('public posture and private counters, same-step observation, new command validation', async () => {
  const b = advance(scene('halt'), 74)
  const [self] = observe(b.units, 0),
    [, away] = observe(b.units, 1)
  assert.equal(self[0].wait, 14)
  assert.equal(away[0].switching, 1)
  assert.equal(away[0].buckler, 1)
  for (const k of [
    'wait',
    'kitPolicy',
    'pending',
    'pressure',
    'free',
    'straight',
    'forward',
    'proximity',
    'cmd',
    'change',
    'reason',
  ]) {
    assert(!(k in away[0]))
    assert.throws(() => validate({ name: 'x', rules: [{ ...attack.rules[0], score: 'it.' + k }] }))
  }
  const start = init(7, plan, idle, only(3), only(0))
  to(start.units[0], 0)
  to(start.units[2], 1.77)
  assert.equal(observe(start.units, 0)[0][0].proximity, 0.61)
  step(start)
  assert.equal(start.units[0].cmd.kitPolicy, 'preferSidearm')
  assert.equal((await inspectPlan(plan)).cost, 900)
  assert.throws(() => validate(plan, false))
  assert.throws(() => validate({ name: 'x', rules: [{ ...attack.rules[0], kitPolicy: 'force' }] }))
  const before = JSON.stringify(plans[0])
  const overridden = kitPlan(plans[0], 'preferPrimary')
  validate(overridden)
  assert.equal(JSON.stringify(plans[0]), before)
  assert.equal(kitPlan(plans[0], ''), plans[0])
  assert(overridden.rules.some((r) => r.kitPolicy === 'preferPrimary'))
})
await test('frozen v21 replay versions 2 through 7, complete legacy mirror stamp', async () => {
  for (const v of [2, 3, 4, 5, 6, 7]) {
    const args = [
      17,
      plans[0],
      plans[1],
      presets.standard,
      presets.standard,
      v === 2,
      v < 4,
      v >= 5,
      v >= 6,
      v === 7,
    ]
    const left = old.init(...args),
      right = init(...args, 0)
    for (let i = 0; i < 330 && !left.result; i++) {
      old.step(left)
      step(right)
    }
    const file = archive(right)
    assert.equal(file.version, v)
    assert.deepEqual(report(right), old.report(left))
    assert.deepEqual(report(restore(file).b), old.report(left))
  }
  const specs = {
    ...read('cup-demo.json'),
    format: 'gale-cup/1',
    api: 'gale-plan/2',
    rules: 'gale-m1/17',
    seeds: [17],
    fields: ['standard'],
  }
  const { spec, jobs } = await prepare(specs)
  assert.deepEqual(await pair(spec, jobs[0]), await oldCup.pair(spec, jobs[0]))
  await assert.rejects(prepare({ ...specs, entries: [0, plan] }))
})
await test('v8 standard and hill reports, mirror entries, reject forged state and experiment masks', () => {
  for (const slopes of [false, true]) {
    const counts = presets.mounted
    const play = (a, b) =>
      finish(init(257, a, b, counts, counts, false, false, true, true, slopes, lanceRules))
    const b = play(plan, plans[1]),
      file = archive(b)
    mirror(b, play(plans[1], plan))
    assert.equal(file.version, 8)
    assert.equal(file.ruleset, lanceRules)
    assert.equal(file.slopes, slopes)
    assert.deepEqual(report(restore(file).b), report(b))
    assert(b.events.some((e) => e[1] === 'sword-ready'))
    assert.throws(() => restore({ ...file, ruleset: 1 }))
    assert.throws(() => archive({ ...b, ruleset: 1 }))
    file.units.find((u) => u.k === 3).pending = 33
    assert.throws(() => restore(file))
  }
})
await test('3D mounted poses at 120 Hz, both quality levels, v21 vs v22 side-by-side', async () => {
  const {
    rows,
    comparison: [old, current],
  } = await drill()
  assert.equal(hz, 20)
  assert.equal(old.flat, 0)
  assert.equal(current.flat, current.fastFrames)
  assert(current.flat >= 50 && current.firstFlat.gap >= 30 && current.mean < 5)
  assert(current.contact.tick < old.contact.tick)
  const wheel = rows.find((r) => r.name === 'wheel')
  assert(wheel.firstLow > wheel.tick && wheel.firstReturn > wheel.firstLow)
  for (const r of rows) {
    assert.equal(r.cross, 0)
    assert.equal(r.quality, 0)
    assert.equal(r.bind, 0)
    assert.equal(r.left, 0)
    assert(r.topLocal < 0.065 && r.topAngle < 5.5 && r.topSword < 10, JSON.stringify(r))
    if (r.nearContact !== null)
      assert(r.nearContact < 0.07 && r.nearContact < r.before && r.nearContact < r.after)
  }
})
