import assert from 'node:assert/strict'
import { init, finish, step, shield, separate, limit, report } from './sim.js'
import { plans, validate } from './orders.js'
import { readFileSync } from 'node:fs'
const empty = [0, 0, 0, 0, 0],
  attack = { name: '进', rules: [{ group: '*', mode: 'attack' }] },
  idle = { name: '停', rules: [{ group: '*', mode: 'move', at: [-16, 0] }] }
function test(title, fn) {
  fn()
  console.log('PASS', title)
}
function duel(red, blue) {
  let b = init(7, attack, attack, empty)
  b.units.forEach((u, i) => {
    u.x = i ? 0.82 : -0.82
    u.hp = i ? blue : red
  })
  return b
}
test('single commander death on tick 6, both sides, subsequent steps inert', () => {
  for (let i of [0, 1]) {
    let b = i ? duel(1, 100) : duel(100, 1)
    for (let j = 0; j < 5; j++) {
      step(b)
      assert.equal(b.result, null)
    }
    step(b)
    assert.deepEqual(b.result, { winner: i, reason: 'commander', tick: 6 })
    let last = report(b)
    step(b)
    assert.deepEqual(report(b), last)
  }
})
test('same-tick draw, last-tick precedence, timeout even with unequal HP', () => {
  assert.deepEqual(finish(duel(1, 1)).result, { winner: -1, reason: 'both', tick: 6 })
  let b = duel(1, 1)
  for (let i = 0; i < 5; i++) step(b)
  b.tick = limit - 1
  step(b)
  assert.equal(b.result.reason, 'both')
  b = init(5, idle, idle, empty)
  b.units[0].hp = 1
  assert.deepEqual(finish(b).result, { winner: -1, reason: 'timeout', tick: limit })
})
test('front vs flank vs rear, collision separation', () => {
  let b = init(1, attack, attack, [1, 0, 0, 0, 0]),
    u = b.units[0],
    v = b.units[2]
  assert(shield(u, u.x + 1, u.z))
  assert(!shield(u, u.x, u.z + 1))
  assert(!shield(u, u.x - 1, u.z))
  v.x = u.x + 0.09
  separate([u, v])
  assert(Math.abs(v.x - u.x - 0.88) < 1e-6)
})
test('delayed flight, moving away avoids impact', () => {
  let b = init(8, attack, idle, [0, 0, 1, 0, 0], empty)
  let u = b.units[0]
  b.units[2].x = 16
  u.x = 1
  while (!b.arrows.length && b.tick < 100) step(b)
  let end = b.arrows[0].end,
    miss = structuredClone(b)
  assert(end > b.tick + 6)
  while (b.tick < end - 1) step(b)
  assert.equal(b.units[2].hp, 146)
  step(b)
  assert.equal(b.units[2].hp, 132)
  miss.units[2].z = 9
  while (miss.tick < end) step(miss)
  assert.equal(miss.units[2].hp, 146)
})
test('reach, facing and turn rate gate attacks', () => {
  let b = duel(100, 100)
  b.units[0].a = Math.PI
  step(b)
  assert.equal(b.units[0].wind, 0)
  assert.equal(b.units[1].wind, 5)
  assert(b.units[0].a > 2.9)
  b = duel(100, 100)
  b.units[1].x = 4
  step(b)
  assert.equal(b.units[0].wind, 0)
})
test('mounted acceleration, charge with run-up only', () => {
  for (let far of [true, false]) {
    let b = init(1, attack, idle, [0, 0, 0, 1, 0], empty),
      u = b.units[0]
    b.units[2].x = 16
    u.x = far ? 1 : 13.6
    u.z = 0
    step(b)
    assert(u.speed < 0.2)
    for (let i = 0; i < 78; i++) step(b)
    const e = b.events.find((e) => e[2] === 0)
    assert.equal(e[1], far ? 'charge-mount' : 'strike')
    assert.deepEqual([e[4], e[7] ?? 0], far ? [0, 63] : [16, 0])
  }
})
test('input validation and command budget', () => {
  assert.throws(() => init(1, idle, idle, [50, 0, 0, 0, 0]))
  assert.throws(() => validate({ name: 'x', rules: Array(33).fill(idle.rules[0]) }))
  assert.throws(() => validate({ name: 'x', rules: [{ group: '*', mode: 'move', at: [0, Infinity] }] }))
  assert.throws(() => validate({ name: 'x', rules: [{ group: '*', mode: 'attack', hp: 999 }] }))
  let e = validate(JSON.parse(readFileSync('example.json', 'utf8'))),
    b = init(23, e, e)
  step(b)
  let first = b.units[0].cmd
  for (let i = 0; i < 9; i++) step(b)
  assert.equal(b.units[0].cmd, first)
  step(b)
  assert.notEqual(b.units[0].cmd, first)
})
test('distinct formations and commander commands after 4s', () => {
  for (let plan of plans) {
    let b = init(17, plan, plans[0])
    for (let j = 0; j < 80; j++) step(b)
    console.log(
      plan.name,
      [0, 14, 26, 36, 43, 49].map((i) => {
        let u = b.units[i]
        return [u.cmd.mode, Math.round(u.x), Math.round(u.z)]
      }),
    )
    let u = b.units[36]
    assert.equal(
      u.cmd.mode,
      [
        'hold',
        'move',
        'attack',
        'attack',
        'hold',
        'hold',
        'hold',
        'hold',
        'hold',
        'attack',
        'attack',
        'attack',
      ][plans.indexOf(plan)],
    )
  }
})
test('repeat full state + events, exact mirror, different seed', () => {
  const run = (seed, i, j) => report(finish(init(seed, plans[i], plans[j])))
  let a = run(17, 0, 1),
    b = run(17, 1, 0)
  assert.deepEqual(a, run(17, 0, 1))
  assert.notDeepEqual(a.events, run(19, 0, 1).events)
  assert.equal(a.tick, b.tick)
  assert.equal(a.result.winner, 1 - b.result.winner)
  a.units.forEach((u, i) => {
    let v = b.units[(i + 50) % 100]
    assert.equal(u.hp, v.hp)
    assert(u.x === -v.x && u.z === -v.z)
  })
})

import { recording } from './replay.js'
import { observe } from './sim.js'
test('replay checkpoints, isolated seeks and resume', () => {
  const b = init(17, plans[3], plans[1]),
    tape = recording(b)
  while (!b.result) {
    step(b)
    tape.save(b)
  }
  let last = report(b)
  for (let t of [0, 19, 20, 231, b.tick - 1, b.tick]) {
    let copy = tape.seek(t)
    assert.equal(copy.tick, t)
    assert.deepEqual(report(finish(copy)), last)
  }
  assert.deepEqual(report(b), last)
})
test('metered program, no enemy command access, separate memory', () => {
  const program = (e) => ({ name: 'memory', program: [['m0', e]], rules: attack.rules })
  for (const bad of [
    'it.hp',
    'enemy.cmd',
    'constructor',
    ['eval', 0],
    ['sum', 'enemies', ['sum', 'allies', 1]],
  ])
    assert.throws(() => validate(program(bad)))
  assert.throws(
    () =>
      validate({ name: 'budget', rules: Array(27).fill({ group: '*', mode: 'attack', score: 'it.hp' }) }),
    /65536/,
  )
  const p = program(['+', 'm0', 1])
  const b = init(1, p, idle)
  for (let i = 0; i < 11; i++) step(b)
  assert.equal(b.memory[0][0], 2)
  assert.equal(b.memory[1][0], 0)
  assert(!('cmd' in observe(b.units, 1)[1][0]))
  assert.deepEqual(plans[3], JSON.parse(readFileSync('adaptive.json')))
})
test('adaptive regroup, feedback and target scoring', () => {
  const p = {
    name: '编组',
    rules: [
      { group: 'guard', mode: 'move', at: [-4, 0], if: ['=', 'prev', -1] },
      { group: 'guard', mode: 'attack', if: ['>', 'squad.size', 10], score: ['-', 0, 'it.role'] },
      ...attack.rules,
    ],
  }
  let b = init(2, p, idle)
  step(b)
  assert.equal(b.units[0].cmd.group, 0)
  for (let i = 0; i < 10; i++) step(b)
  assert.equal(b.units[0].cmd.group, 1)
  assert.equal(b.units[0].cmd.target, 99)
  assert(b.groups[0][0].cohesion > 0)
})

import { summary } from './debrief.js'
import { restore, archive } from './replay.js'
import { armJoint } from './rig.js'
test('debrief damage conservation, deadlines and mirrored losses', () => {
  for (const b of [finish(init(17)), finish(duel(146, 146)), finish(init(1, idle, idle, empty))]) {
    const { sides, moments } = summary(b)
    for (const [i, s] of sides.entries()) {
      assert.equal(
        s.damage,
        b.units
          .filter((u) => u.team !== i)
          .reduce((v, u) => v + (u.capacity ?? unitStats[u.k][0]) - u.hp, 0),
      )
      assert.equal(
        s.damage,
        s.byRole.reduce((a, n) => a + n),
      )
    }
    assert(moments.every((m) => m.tick <= b.tick && b.units[m.unit]))
  }
})
test('v2 built-in plan archives reconstruct old tick and events', () => {
  const old = JSON.parse(readFileSync('baseline-v2/plans.json'))
  const b = finish(init(17, old[0], old[1], undefined, undefined, true))
  assert.equal(b.tick, 801)
  assert.equal(b.events.length, 900)
  assert.deepEqual(report(restore(archive(b)).b), report(b))
})
test('elbow geometry stays symmetric and finite', () => {
  for (let side of [-1, 1]) {
    const shoulder = [0, 0.41, side * 0.245],
      hand = [0.32, 0.092, side * 0.285]
    let mid = armJoint(shoulder, hand, side, 0)
    assert(mid.every(Number.isFinite))
    for (let end of [shoulder, hand])
      assert(Math.abs(Math.hypot(...mid.map((v, i) => v - end[i])) - 0.302) < 1e-6)
  }
})

import { stats as unitStats } from './sim.js'

test('wide field deployment, single-role extremes, no initial range or overlap', () => {
  for (const counts of [undefined, ...empty.map((_, k) => empty.map((_, i) => (i === k ? 49 : 0)))]) {
    const b = init(17, plans[0], plans[1], counts)
    for (const u of b.units) {
      assert(Math.abs(u.x) <= 72 && Math.abs(u.z) <= 48)
      for (const v of b.units)
        if (u !== v) {
          const d = Math.hypot(u.x - v.x, u.z - v.z)
          assert(d >= u.r + v.r)
          if (u.team !== v.team) assert(d > unitStats[u.k][2])
        }
    }
  }
})
test('field limits apply to orders and collision movement on both sides', () => {
  const plan = { name: 'outer', rules: [{ group: '*', mode: 'move', at: [72, 48] }] }
  const b = init(1, plan, plan, empty)
  step(b)
  for (const u of b.units) {
    assert.equal(u.cmd.x, 72 * u.sign)
    assert.equal(u.cmd.z, 48 * u.sign)
    u.x = u.sign * 90
    u.z = u.sign * 62
  }
  separate(b.units)
  for (const u of b.units) {
    assert.equal(u.x, u.cmd.x)
    assert.equal(u.z, u.cmd.z)
  }
})
test('blocked forward motion and turning reset actual charge distance', () => {
  const plan = { name: 'stop', rules: [{ group: 'lance', mode: 'move', at: [72, 0] }] }
  const b = init(1, plan, idle, [0, 0, 0, 1, 0], empty),
    u = b.units[0]
  Object.assign(u, { x: 71.99, z: 0, speed: 6, run: 9 })
  step(b)
  assert.equal(u.x, 72)
  assert.equal(u.run, 0)
  Object.assign(u, { x: 0, z: 0, a: Math.PI / 2, speed: 6, run: 9 })
  step(b)
  assert.equal(u.run, 0)
})
test('opening movement precedes firing and confirmed charges record their runs', () => {
  const b = init(17)
  for (let i = 0; i < 150; i++) step(b)
  assert.equal(b.events.length, 0)
  while (b.tick < 350) step(b)
  const charges = b.events.filter((e) => e[1].startsWith('charge'))
  assert(charges.length > 0 && charges.every((e) => e[5] >= 8))
  const file = archive(b)
  assert.equal(file.version, 10)
  assert.deepEqual(report(restore(file).b), report(b))
})

import { decide } from './orders.js'
import { wingChanges } from './replay.js'
test('ironwall uses ordinary commands and follows a displaced shield line', () => {
  const old = JSON.parse(readFileSync('baseline-v4/plans.json'))
  assert.deepEqual(plans.slice(1, 4), old.slice(1))
  assert.deepEqual(plans[0], JSON.parse(readFileSync('ironwall.json')))
  const [own, enemies] = observe(init().units, 0)
  const command = () => decide(plans[0], own, enemies, 4, Array(16).fill(0))
  const a = command()
  for (const u of own) if (u.role === 0) u.x += 6
  const b = command()
  for (const id of [14, 26, 36, 43, 49])
    assert.equal(b.find((c) => c.id === id).x - a.find((c) => c.id === id).x, 6)
  const noGuards = own.filter((u) => u.role !== 0)
  const lord = decide(plans[0], noGuards, enemies, 8, Array(16).fill(0)).find((c) => c.id === 49)
  assert.equal(lord.x, own[49].x)
})
test('wing release, recall and regroup with separate thresholds', () => {
  const [own, enemies] = observe(init().units, 0),
    mem = Array(16).fill(0)
  function order(x) {
    own[36].x = x
    const c = decide(plans[0], own, enemies, 12, mem).find((c) => c.id === 36)
    own[36].cmd = { ...c }
    return c.mode
  }
  assert.equal(order(-44), 'hold')
  for (const v of enemies.slice(0, 5)) Object.assign(v, { x: -31, z: 0 })
  assert.equal(order(-44), 'attack')
  assert.equal(order(-29), 'move')
  assert.equal(order(-35), 'move')
  assert.equal(order(-43), 'attack')
})
test('five-second escort persists after threat leaves and then disbands', () => {
  const [own, enemies] = observe(init().units, 0),
    mem = Array(16).fill(0)
  const x = (t) => decide(plans[0], own, enemies, t, mem).find((c) => c.id === 14).x
  enemies[0].x = -48
  assert.equal(x(4), -50)
  enemies[0].x = 40
  assert.equal(x(8.5), -50)
  assert.equal(x(9), -38)
})
test('review marks use the first snapshot containing the changed command', () => {
  const b = init(17),
    tape = recording(b)
  while (b.tick < 400) {
    step(b)
    tape.save(b)
  }
  const mark = wingChanges(b.units, tape.decisions).find((e) => e[1] === '红方枪骑守阵转接敌')
  assert(mark)
  const modes = (t) =>
    tape
      .seek(t)
      .units.slice(36, 43)
      .map((u) => u.cmd.mode)
  assert(modes(mark[0] - 1).includes('hold'))
  assert(modes(mark[0]).includes('attack'))
})

import { armor, melee, formed } from './conditions.js'
test('same charge eligibility: direction, contact speed, lost momentum', () => {
  const u = { k: 3, sign: 1, x: 0, z: 0, a: 0, charge: true, speed: 6.35, vx: 6.35, vz: 0 }
  const v = { x: 2, z: 0 }
  const damage = () => melee(u, v, 2)[1]
  assert.equal(damage(), 63)
  u.a = 0.6
  assert(damage() < 63 && damage() > 23)
  u.a = 0
  u.vx = 4
  assert(damage() > 23 && damage() < 40)
  u.vx = 0
  assert.equal(damage(), 23)
  assert.equal(melee(u, v, 2)[0], 'strike')
})
test('charge cannot repeat while stationary and ordinary contact does not restore the run', () => {
  const b = init(
    1,
    attack,
    { name: '旁观', rules: [{ group: 'bow', mode: 'attack' }] },
    [0, 0, 0, 1, 0],
    empty,
  )
  Object.assign(b.units[0], { x: 0, z: 0 })
  b.units[2].x = 24
  for (let i = 0; i < 190; i++) step(b)
  const hits = b.events.filter((e) => e[2] === 0 && (e[4] || e[7]))
  assert.equal(hits[0][1], 'charge-mount')
  assert(hits.length >= 3 && hits.slice(1).every((e) => /^(strike|cut)(-mount)?$/.test(e[1])))
})
test('formation is inferred from poses, not hidden commands', () => {
  const b = init(1, plans[0], plans[1], [0, 3, 0, 0, 0])
  const [u, v, w] = b.units
  assert(formed(u, b.units))
  v.a = 1
  assert(!formed(u, b.units))
  v.a = 0
  w.vx = 2
  assert(!formed(u, b.units))
  u.speed = 6
  const [own, foes] = observe(b.units, 1)
  assert.equal(foes[0].speed, 0)
  assert(!('run' in foes[0]) && !('lane' in foes[0]))
  assert('lane' in own[0] && 'run' in own[0])
  assert.equal(Math.abs(foes[0].face), 180)
  assert.throws(() => validate({ name: 'bad', rules: [{ group: '*', mode: 'attack', score: 'it.run' }] }))
  const p = validate(JSON.parse(readFileSync('formation.json')))
  assert.equal(decide(p, ...observe(init().units, 0), 0, Array(16).fill(0)).length, 50)
})
test('commander has the highest armor and can fight', () => {
  assert(armor[5] > Math.max(...armor.slice(0, 5)))
  let b = duel(146, 146)
  for (let i = 0; i < 6; i++) step(b)
  assert.deepEqual(
    b.units.map((u) => u.hp),
    [125, 125],
  )
})
test('v5 reports remain verifiable', () => {
  const b = finish(init(17, plans[0], plans[1], undefined, undefined, false, true))
  assert.equal(archive(b).version, 3)
  assert.equal(b.tick, 1626)
  assert.deepEqual(report(restore(archive(b)).b), report(b))
})

import { formations } from './orders.js'
test('four presets stay complete, old plans frozen, reserve JSON portable', () => {
  for (const counts of Object.values(formations)) {
    assert.equal(
      counts.reduce((a, x) => a + x, 1),
      50,
    )
    assert(counts.every((n) => n > 0))
  }
  assert.deepEqual(plans.slice(0, 4), JSON.parse(readFileSync('baseline-v6/plans.json')))
  assert.deepEqual(validate(JSON.parse(readFileSync('reserve.json'))), plans[4])
})
test('reserve release and cooldown depend on observations', () => {
  const b = init(41, plans[4], plans[1]),
    memory = Array(16).fill(0)
  const [allies, enemies] = observe(b.units, 0)
  const act = (t) => decide(plans[4], allies, enemies, t, memory).find((c) => c.id === 36).mode
  assert.equal(act(10), 'hold')
  for (const v of enemies.filter((v) => v.role === 3)) v.x = 3
  assert.equal(act(11), 'attack')
  assert.equal(act(15), 'attack')
  for (const u of allies) u.actual = 5
  assert.equal(act(16), 'attack')
  for (const u of allies) u.actual = 0
  allies[36].x = -4
  assert.equal(act(17), 'move')
  const probe = enemies.find((e) => e.role === 3)
  Object.assign(probe, { x: -3, z: allies[36].z })
  assert.equal(act(18), 'attack')
  probe.x = 3
  assert.equal(act(20.5), 'move')
  assert.equal(act(21), 'attack')
  assert.equal(act(30), 'attack')
  assert.equal(act(30.5), 'move')
})
test('v21 rider reaccelerates after recall on both sides', () => {
  for (const team of [0, 1]) {
    const b = init(
      41,
      plans[team ? 2 : 4],
      plans[team ? 4 : 2],
      formations.mounted,
      undefined,
      false,
      false,
      true,
      true,
      false,
      0,
    )
    while (b.tick < 800) step(b)
    const rider = team * 50 + 38
    const charges = b.events.filter((e) => e[1].startsWith('charge') && e[2] === rider)
    assert.equal(charges.length, 2)
    assert(charges.every((e) => e[5] >= 8))
    assert(
      b.decisions.some(
        (d) =>
          d.tick > charges[0][0] &&
          d.tick < charges[1][0] &&
          d.groups.some((g) => g.ids.includes(rider) && g.mode === 'move'),
      ),
    )
  }
})

import { survey } from './local.js'
import { verifyProgram } from './program.js'
test('local observations are bounded, metered and private', () => {
  assert.deepEqual(plans.slice(0, 5), JSON.parse(readFileSync('baseline-v7/plans.json')))
  assert.deepEqual(validate(JSON.parse(readFileSync('response.json'))), plans[5])
  assert.equal(verifyProgram({ rules: [{ if: ['+', 'me.support', 'me.friends'] }] }), 5150)
  assert.throws(() =>
    validate({ name: 'bad', rules: [{ group: '*', mode: 'attack', score: 'it.friends' }] }),
  )
  const a = [
    { id: 0, x: 0, z: 0, role: 0 },
    { id: 1, x: 0, z: 7, role: 1 },
  ]
  const b = [
    { x: 7.01, z: 0 },
    { x: 7, z: 0 },
  ]
  assert.deepEqual(survey(a, b).byId.get(0), { friends: 1, hostiles: 1, foot: 1, support: 7 })
})
test('same army with different local pressure releases nearby reserves and remembers the position', () => {
  const [own, foes] = observe(init().units, 0),
    memory = Array(16).fill(0)
  Object.assign(own[26], { x: -5, z: 0 })
  Object.assign(own[19], { x: -15, z: 0 })
  Object.assign(own[43], { x: -16, z: 2 })
  const act = (t) => new Map(decide(plans[5], own, foes, t, memory).map((c) => [c.id, c]))
  assert.notEqual(act(11).get(19).group, 5)
  for (const e of foes.slice(0, 3)) Object.assign(e, { x: -2, z: 0 })
  const commands = act(12)
  assert.equal(commands.get(19).group, 5)
  assert.equal(commands.get(43).group, 6)
  assert.equal(commands.get(26).group, 7)
  assert.notEqual(commands.get(20).group, 5)
  for (const e of foes.slice(0, 3)) e.x = 40
  assert.equal(act(15.5).get(19).group, 5)
  assert.notEqual(act(16).get(19).group, 5)
})

import { travelTime } from './local.js'
test('eta accounts for turning, speed, range, budget and field isolation', () => {
  const u = { role: 1, top: 2.6, vx: 0, vz: 0, x: 0, z: 0, speed: 0, face: 0 }
  const straight = travelTime(u, 8, 0, 3)
  assert.equal(travelTime(u, 2, 0, 3), 0)
  assert(travelTime(u, -8, 0, 3) > straight)
  assert(travelTime({ ...u, vx: 2.6, speed: 2.6 }, 8, 0, 3) < straight)
  assert.equal(verifyProgram({ rules: [{ if: ['eta', 0, 0, 3] }] }), 700)
  assert.throws(() => verifyProgram({ program: [['m0', ['eta', 0, 0, 3]]], rules: [] }))
  assert.throws(() => verifyProgram({ rules: [{ score: 'it.wind' }] }))
  assert.deepEqual(plans.slice(0, 6), JSON.parse(readFileSync('baseline-v8/plans.json')))
  assert.deepEqual(validate(JSON.parse(readFileSync('relief.json'))), plans[6])
})
test('relief gates new departures, keeps a commitment, then releases it', () => {
  const [own, foes] = observe(init().units, 0),
    memo = Array(16).fill(0)
  const u = own[19]
  Object.assign(u, { x: -10, z: 0 })
  memo[12] = 15
  memo[13] = -5
  const act = (t) => decide(plans[6], own, foes, t, memo).find((c) => c.id === 19)
  assert.equal(act(11).group, 5)
  u.wind = 2
  assert.notEqual(act(11).group, 5)
  u.wind = 0
  assert.notEqual(act(14.5).group, 5)
  Object.assign(foes[0], { x: -10, z: 5 })
  assert.notEqual(act(11).group, 5)
  u.cmd = { ...act(11), group: 5 }
  assert.equal(act(14.5).group, 5)
  assert.notEqual(act(15).group, 5)
})
test('v4 relief replay preserves v9 movement and all events', () => {
  const file = JSON.parse(readFileSync('relief-17.json', 'utf8'))
  assert.equal(file.version, 4)
  assert.equal(restore(file).b.routing, false)
})
test('relocation is private and ends at the new slot', () => {
  const rule = { group: 'pike', mode: 'hold', at: [-30, 0] }
  const plan = { name: '调动', rules: [{ ...rule, until: 0.5, at: [-40, 0] }, rule] }
  const b = init(1, plan, idle, [0, 1, 0, 0, 0], empty)
  for (let i = 0; i < 12; i++) step(b)
  const [allies, foes] = observe(b.units, 0)
  assert.equal(allies[0].transit, 1)
  assert(!('transit' in observe(b.units, 1)[1][0]))
  const probe = validate({ name: '测试', rules: [{ ...rule, if: 'me.transit' }] })
  assert.equal(decide(probe, allies, foes, 1, Array(16).fill(0)).length, 1)
  assert.throws(() => validate({ name: '越权', rules: [{ ...rule, score: 'it.transit' }] }))
  for (let i = 0; i < 100; i++) step(b)
  assert.equal(observe(b.units, 0)[0][0].transit, 0)
})
import { rideCycles } from './replay.js'
test('rally locks its flank, respects wind and lord danger, and releases on deadline', () => {
  const p = plans[7]
  assert.deepEqual(validate(JSON.parse(readFileSync('regroup.json'))), p)
  validate(JSON.parse(readFileSync('partial.json')))
  const b = init(1, p, plans[1])
  const [own, foes] = observe(b.units, 0),
    mem = Array(16).fill(0)
  const u = own[36],
    v = foes[0]
  const act = (t) => decide(p, own, foes, t, mem).find((c) => c.id === 36)
  Object.assign(u, { x: 0, z: 10 })
  Object.assign(v, { x: 1, z: 10 })
  for (const horse of foes.filter((a) => a.role === 3)) horse.x = 4
  act(11)
  u.wind = 3
  assert.notEqual(act(16).mode, 'move')
  u.wind = 0
  Object.assign(foes[1], { x: -51, z: 0 })
  assert.notEqual(act(16.5).mode, 'move')
  foes[1].x = 40
  u.cmd = act(17)
  assert.equal(u.cmd.mode, 'move')
  assert.equal(mem[15], 20)
  for (const a of own.filter((a) => a.role === 3)) a.z = -10
  v.z = -10
  assert.equal(act(20).mode, 'move')
  assert.equal(mem[15], 20)
  assert.equal(act(23).mode, 'attack')
})
test('same rider cycle jumps use post-order snapshots and exact impact ticks', () => {
  const b = finish(init(4, plans[7], plans[1], undefined, undefined, false, false, true, true, false, 0))
  const cycle = rideCycles(b.units, b.decisions, b.events)[0]
  assert.equal(cycle.id, 37)
  assert.deepEqual(
    cycle.steps.map((x) => x[0]),
    [241, 271, 351, 650],
  )
  assert.deepEqual(rideCycles(b.units, [], b.events), [])
  assert.deepEqual(rideCycles(b.units, b.decisions, []), [])
})
test('old plans unchanged and rotation JSON portable', () => {
  assert.deepEqual(plans.slice(0, 8), JSON.parse(readFileSync('baseline-v11/plans.json')))
  assert.deepEqual(validate(JSON.parse(readFileSync('rotation.json'))), plans[8])
})
test('quota uses a global expression and only candidate observations in priority', () => {
  const rule = { group: 'lance', mode: 'attack', quota: 2, priority: 'me.foot' }
  assert.equal(verifyProgram({ rules: [rule] }), 5051)
  for (const change of [{ quota: 'me.hp' }, { priority: 'it.foot' }, { priority: 'me.private' }]) {
    assert.throws(() => validate({ name: '隔离', rules: [{ ...rule, ...change }] }))
  }
  assert.throws(() => verifyProgram({ rules: [{ priority: 1 }] }))
  assert.throws(() =>
    verifyProgram({ rules: Array(28).fill({ ...rule, priority: ['sum', 'allies', 'it.hp'] }) }),
  )
})
test('quota preserves prior assignments, falls through and ties by roster on either side', () => {
  const b = init(7)
  for (const team of [0, 1]) {
    const [own, foes] = observe(b.units, team)
    const cavalry = own.filter((u) => u.role === 3)
    cavalry[0].hp = 1
    cavalry[4].hp = 3
    const rule = {
      group: 'lance',
      mode: 'move',
      at: [-15, 5],
      quota: ['*', 'own', 0.055],
      priority: ['-', 0, 'me.hp'],
    }
    const p = validate({
      name: '名额',
      rules: [
        { group: 'lance', slice: [0, 1], mode: 'attack' },
        rule,
        { group: 'lance', mode: 'attack' },
      ],
    })
    const run = () => decide(p, own, foes, 0, Array(16).fill(0))
    const commands = run(),
      selected = commands.filter((c) => c.group === 1)
    assert.deepEqual(selected.map((c) => c.id).sort(), [cavalry[1].id, cavalry[4].id])
    assert(selected.every((c) => c.quota === 2 && c.candidates === 6))
    assert.equal(commands.filter((c) => c.group === 2).length, 4)
    rule.quota = -1
    assert(run().every((c) => c.mode === 'attack'))
  }
})
test('v5 opening state selects two of three and resumes on lord danger', () => {
  const b = init(4, plans[8], plans[2], undefined, undefined, false, false, true, false)
  while (b.tick < 610) step(b)
  const [own, foes] = observe(
    b.units.filter((u) => u.hp),
    0,
  )
  const command = () =>
    decide(plans[8], own, foes, 30.5, b.memory[0].slice()).filter((c) => c.group === 4)
  assert.deepEqual(
    command().map((c) => c.id),
    [37, 39],
  )
  const lord = own.find((u) => u.role === 5)
  Object.assign(foes[0], { x: lord.x + 8, z: lord.z })
  assert.equal(command().length, 0)
  step(b)
  const g = b.groups[0].find((g) => g.id === 4)
  assert.equal(g.candidates, 3)
  assert.equal(g.quota, 2)
})
import { effectiveHits, returns as riderReturns } from './returns.js'
test('return windows exclude overkill and stop at the next withdrawal or timeout', () => {
  const b = {
    tick: 400,
    units: [
      { id: 0, k: 3, team: 0 },
      { id: 1, k: 2, team: 1 },
      { id: 2, k: 3, team: 0 },
    ],
    decisions: ['attack', 'move', 'attack', 'move', 'attack'].map((mode, i) => ({
      tick: i * 10,
      groups: [{ mode, ids: [0] }],
    })),
    events: [
      [21, 'strike', 2, 1, 60],
      [21, 'charge', 0, 1, 50],
      [21, 'charge', 0, 1, 40],
      [35, 'strike', 0, 2, 9],
      [330, 'strike', 0, 2, 13],
      [340, 'strike', 0, 2, 14],
    ],
  }
  const hits = effectiveHits(b)
  assert.equal(hits[1].amount, 7)
  const [a, c] = riderReturns(b)
  assert.deepEqual([a.start, a.back, a.end, a.first, a.damage, a.charges], [11, 21, 30, 21, 7, 1])
  assert.deepEqual([c.start, c.back, c.end, c.first, c.damage, c.charges], [31, 41, 330, 330, 13, 0])
  b.units[0].dead = 38
  const interrupted = riderReturns(b)[1]
  assert.deepEqual([interrupted.first, interrupted.back, interrupted.end], [null, null, 38])
})
test('short return report reproduces per rider damage and mirrored timing', () => {
  const early = validate(JSON.parse(readFileSync('early.json')))
  const archive = JSON.parse(readFileSync('return-4.json'))
  const red = restore(archive).b
  const blue = finish(init(4, plans[2], early, undefined, undefined, false, false, true, false))
  const view = (b) => riderReturns(b).map((r) => [r.start, r.first, r.damage, r.charges])
  assert.deepEqual(view(red), [
    [581, 707, 53, 0],
    [591, 665, 68, 0],
  ])
  assert.deepEqual(view(red), view(blue))
  assert.deepEqual(
    summary(red).sides.map((s) => s.damage),
    [4215, 3897],
  )
})
import { compression } from './conditions.js'
test('mounted compression needs short distance and low aligned speed together', () => {
  assert.equal(compression(1.2, 0), 9)
  assert.equal(compression(1.68, 0), 4)
  assert.equal(compression(2, 0), 0)
  assert.equal(compression(1.2, 3.5), 0)
  const u = { k: 3, sign: 1, x: 0, z: 0, a: 0, speed: 6.35, vx: 0, vz: 6.35, charge: true }
  const v = { x: 1.2, z: 0, sign: -1, a: 0 }
  assert.deepEqual(melee(u, v, 1.2), ['strike', 14, 9])
  assert.deepEqual(melee(u, v, 1.2, false), ['strike', 23])
  u.vx = 6.35
  u.vz = 0
  assert.deepEqual(melee(u, v, 1.2), ['charge', 63])
  v.braced = true
  assert.deepEqual(melee(u, v, 1.2), ['checked', 12])
})
test('only own mounted unit sees estimated compression and can respond', () => {
  const b = init(1, attack, attack, [0, 0, 0, 1, 0], empty)
  const u = b.units[0]
  Object.assign(b.units[2], { x: u.x + 1.2, z: u.z })
  const [own, foes] = observe(b.units, 0)
  assert.equal(own[0].penalty, 9)
  assert.equal(own[1].penalty, 0)
  assert(!('penalty' in observe(b.units, 1)[1][0]))
  assert.equal(observe(b.units, 0, false)[0][0].penalty, 0)
  const rule = { group: 'lance', mode: 'move', at: [-50, 0], if: ['>', 'me.penalty', 5] }
  const p = validate({ name: '退开', rules: [rule] })
  assert.equal(decide(p, own, foes, 0, b.memory[0])[0].id, 0)
  assert.throws(() => validate({ name: '越权', rules: [{ ...rule, score: 'it.penalty' }] }))
})
test('v6 penalty records are reproducible and v5 replay keeps old outcomes', () => {
  const read = (f) => JSON.parse(readFileSync(f))
  const old = restore(read('rotation-4.json')).b
  const b = restore(read('contact-4.json')).b
  assert.equal(old.tight, false)
  assert.equal(old.tick, 1922)
  assert.equal(b.tight, true)
  assert.equal(b.tick, 1304)
  assert.deepEqual(
    b.events.find((e) => e[6]),
    [231, 'strike', 87, 44, 16, null, 6],
  )
  assert.equal(
    summary(b).sides.reduce((s, x) => s + x.tight, 0),
    33,
  )
})
test('anchored plan only changes archer spacing rules and the original nine are intact', () => {
  assert.deepEqual(plans.slice(0, 9), JSON.parse(readFileSync('baseline-v14/plans.json')))
  const p = validate(JSON.parse(readFileSync('anchored.json')))
  assert.deepEqual(p, plans[9])
  p.rules.splice(6, 1)
  assert.deepEqual(p.rules, plans[2].rules)
})
test('individual fallback respects infantry radius and leader threat for both sides', () => {
  const b = init(3, plans[9], plans[9], [1, 0, 2, 0, 0])
  for (const team of [0, 1]) {
    const [own, foes] = observe(b.units, team)
    const [guard, a, bow, lord] = own
    const act = () =>
      decide(plans[9], own, foes, 20, Array(16).fill(0))
        .filter((c) => c.id === a.id || c.id === bow.id)
        .map((c) => c.range)
    Object.assign(guard, { x: -10, z: 0 })
    Object.assign(a, { x: -17, z: 0 })
    Object.assign(bow, { x: -17.01, z: 0 })
    assert.deepEqual(act(), [8, 14])
    guard.x = -9
    assert.deepEqual(act(), [14, 14])
    Object.assign(foes[0], { x: lord.x + 13.9, z: lord.z })
    assert.deepEqual(act(), [8, 8])
  }
})
test('ranged summary separates in-flight arrows, blocked hits, and excessive damage', () => {
  const b = init(5, plans[9], plans[2], [0, 0, 1, 0, 1], [1, 0, 0, 0, 0])
  b.events = [
    [1, 'fire', 0, 3],
    [2, 'fire', 1, 3],
    [3, 'arrow-block', 0, 3, 4],
    [4, 'arrow', 1, 3, 120],
    [5, 'fire', 0, 4],
  ]
  b.arrows = [{ id: 0 }]
  const s = summary(b).sides[0]
  assert.deepEqual(
    s.ranged.map((r) => [r.fired, r.hits, r.pending, r.first.tick]),
    [
      [2, 1, 1, 1],
      [1, 1, 0, 2],
    ],
  )
  assert.deepEqual([s.byRole[2], s.byRole[4]], [4, 106])
})
test('archer split is reproducible and the replay stores both groups', () => {
  const b = restore(JSON.parse(readFileSync('wing-8.json'))).b
  const split = b.decisions.find((d) => [6, 7].every((i) => d.groups.some((g) => !g.team && g.id === i)))
  assert.equal(split.tick + 1, 441)
  assert.deepEqual(split.groups.find((g) => !g.team && g.id === 7).ids, [26, 32])
  assert.deepEqual(split.groups.find((g) => !g.team && g.id === 6).ids, [27, 28, 29, 30, 31, 33, 34, 35])
  for (const s of summary(b).sides) for (const r of s.ranged) assert(r.hits + r.pending <= r.fired)
})
import { shieldLine } from './local.js'
test('visible shield row separates gaps, limits depth and counts only mounted units ahead', () => {
  const line = Array.from({ length: 8 }, (_, i) => ({ role: 0, x: 18, z: i - 4, cmd: { group: i } }))
  const foes = [...line, { role: 3, x: 11, z: 0 }, { role: 4, x: 12, z: 0 }, { role: 1, x: 7, z: 0 }]
  const expected = { size: 8, x: 18, z: -0.5, width: 7, ahead: 1 }
  assert.deepEqual(shieldLine(foes), expected)
  assert.deepEqual(shieldLine(foes.toReversed().map(({ cmd, ...v }) => v)), expected)
  line[4].x = 21
  assert.equal(shieldLine(foes).size, 4)
  for (const v of line.slice(4)) {
    v.x = 18
    v.z += 4
  }
  assert.equal(shieldLine(foes).size, 4)
  assert.equal(shieldLine([]).size, 0)
  assert.equal(verifyProgram({ rules: [{ if: ['+', 'wall.size', 'wall.ahead'] }] }), 3150)
  assert.throws(() => verifyProgram({ rules: [{ if: 'wall.cmd' }] }))
})
test('paired formation checks advance before committing, is mirrored and expires at 38s', () => {
  assert.deepEqual(JSON.parse(readFileSync('baseline-v15/plans.json')), plans.slice(0, 10))
  assert.deepEqual(validate(JSON.parse(readFileSync('paired.json'))), plans[10])
  for (const side of [0, 1]) {
    const [own, foes] = observe(init().units, side),
      memory = Array(16).fill(0)
    const pick = (t) => decide(plans[10], own, foes, t, memory).find((c) => c.id === own[14].id)
    for (const v of foes) if (v.role === 0) v.x = 25
    const mounted = foes.filter((v) => v.role === 3)
    for (const v of mounted) v.x = 15
    assert.notEqual(pick(6).group, 2)
    for (const v of mounted) v.x = 23
    assert.equal(pick(6.5).group, 2)
    for (const v of mounted) v.x = 8
    assert.equal(pick(25).group, 2)
    assert.notEqual(pick(38).group, 2)
  }
})
