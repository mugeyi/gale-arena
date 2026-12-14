import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { init as create, step, finish, report, observe, stats, hz, shield, limit } from './sim.js'
import {
  changing,
  bowInHand,
  profile,
  bowRules as currentRules,
  lanceRules,
  policies,
  bowDuration,
  bowGates,
  enemyGap,
} from './cavalry.js'
import { bowDrill, timeline } from './bow-scenes.js'
import { plans, presets, validate, roles } from './orders.js'
import { summary } from './debrief.js'
import { kitPlan } from './riding-display.js'
// Explicit M4.2 fixtures, run against the current engine.
const init = (...args) => {
  args[10] ??= currentRules
  return create(...args)
}
import { recording, restore, archive } from './replay.js'
import { stepView, seekView } from './view-motion.js'
import { inspectPlan, prepare, mirror, pair, format, api, rules, replayMatch } from './arena.js'
import { effectiveHits } from './returns.js'
import * as frozen from './baseline-v22/sim.js'
import * as previous from './baseline-v22/arena.js'

const read = (n) => JSON.parse(readFileSync(n + '.json'))
const test = async (name, fn) => {
  await fn()
  console.log('PASS', name)
}
const advance = (b, t, fn = step) => {
  while (!b.result && b.tick < t) fn(b)
  return b
}
const one = (k) => [0, 1, 2, 3, 4].map((v) => +(v === k))
const plan = (k, mode = 'attack', extra = {}) => ({
  name: 'local',
  rules: [{ group: roles[k], mode, ...extra }],
})
const idle = plan(5, 'hold', { at: [-52, 0] })
const at = (u, x, z = 0) => Object.assign(u, { x, z })
const actions = (b, id = 0) => b.events.filter((e) => e[2] === id && e[1] !== 'end')
const count = (b, kind, id = 0) => actions(b, id).filter((e) => e[1].startsWith(kind)).length
const contact = (k, mode = 'attack', extra = {}, opponent = idle, target = 0) => {
  const b = init(53, plan(k, mode, extra), opponent, one(k), one(target))
  at(b.units[0], 0)
  at(b.units[2], k === 4 ? 1.47 : 1.25)
  return b
}
const fixtures = []

await test('short crossing vs sustained contact, withdrawal vs blocked kite under the same orders', () => {
  for (const k of [2, 4]) {
    for (const flee of [true, false]) {
      const b = contact(
        k,
        'hold',
        { at: [0, 0], leash: 1 },
        flee ? plan(3, 'move', { at: [-40, 0] }) : idle,
        3,
      )
      const [u, , v] = b.units
      Object.assign(v, { x: k === 2 ? 1.48 : 1.74, a: Math.PI, speed: flee ? 6.35 : 0 })
      u.ready = 70
      let duration = 0
      while (b.tick < 140) {
        step(b)
        if (u.pressure) duration++
        if (b.tick < 70) assert(!u.wind)
      }
      assert.equal(count(b, 'draw-sword'), +!flee)
      if (!flee) assert(count(b, 'cut') > 0)
      fixtures.push({ k, case: flee ? 'passing' : 'pinned', duration, actions: actions(b) })
    }
    if (k === 4) {
      const b = contact(k, 'hold', { at: [0, 0], leash: 1 }, idle, 3)
      Object.assign(b.units[2], { x: 1.76, a: Math.PI })
      b.units[0].ready = 70
      advance(b, 140)
      assert.equal(b.units[0].kit, 1)
      assert.equal(count(b, 'cut'), 0)
      assert.equal(b.units[0].wind, 0)
    }
    for (const stuck of [false, true]) {
      const b = contact(k, 'kite', { range: 12 })
      const [u, , v] = b.units
      if (stuck) {
        at(u, -72, 48)
        at(v, -72 + (k === 4 ? 1.47 : 1.28), 48)
      }
      u.a = Math.PI
      advance(b, 145)
      assert.equal(count(b, 'draw-sword'), +stuck)
      assert.equal(count(b, 'cut') > 0, stuck)
      assert.equal(u.cmd.mode, 'kite')
      if (!stuck) assert(enemyGap(u, b.units) > 6)
      fixtures.push({ k, case: stuck ? 'edge' : 'escape', actions: actions(b) })
    }
  }
})
await test('timing preferences, local targets, no handover during movement, formation transit or an uncommitted march', () => {
  for (const k of [2, 4]) {
    const onset = {}
    for (const kitPolicy of policies) {
      const b = contact(k, 'attack', { kitPolicy })
      const u = b.units[0]
      u.ready = 77
      advance(b, 50)
      const first = actions(b).find((e) => e[1] === 'draw-sword')
      assert.equal(first[0], bowGates(u)[1])
      onset[kitPolicy] = first[0]
      assert.equal(u.ready, 77)
      assert.equal(u.kit, 1)
    }
    assert(onset.preferPrimary > onset.auto && onset.auto > onset.preferSidearm)
    for (const mode of ['move', 'hold']) {
      const b = contact(k, mode, { at: [-15, 0], kitPolicy: 'preferSidearm' })
      const u = b.units[0]
      u.cmd = {
        mode,
        transit: mode === 'hold',
        x: -15,
        z: 0,
        face: 0,
        pace: 2,
        kitPolicy: 'preferSidearm',
      }
      advance(b, 20)
      assert.equal(count(b, 'draw-sword'), 0)
      assert.equal(actions(b).length, 0)
    }
    const b = contact(k, 'attack', { target: 'lord', ignore: 0 })
    advance(b, 51)
    assert.equal(b.units[0].cmd.target, 3)
    assert.equal(actions(b).find((e) => e[1] === 'cut-block')[3], 2)
  }
})
await test('committed action, both handovers, cooldown floor, event order and no sword pursuit of a retreat', () => {
  for (const k of [2, 4])
    for (const mode of ['hold', 'attack']) {
      const b = bowDrill(k, 'auto', currentRules, mode)
      const t = timeline(k),
        u = b.units[0]
      let ready = 0,
        latest = 0,
        pending = false
      while (b.tick < t.again + 10) {
        const begin = b.events.length
        step(b)
        assert(u.ready >= ready)
        ready = u.ready
        const hit = b.events.slice(begin).find((e) => e[2] === 0 && /^(cut|fire)/.test(e[1]))
        if (hit) {
          assert(!pending && !changing(u))
          assert.equal(hit[1] === 'fire', bowInHand(u))
          latest = b.tick
        }
        if (changing(u)) {
          assert(!u.wind && !u.buckler && !bowInHand(u))
          assert.equal(u.pending, u.change.end - b.tick)
          assert.equal(u.change.end - u.change.start, bowDuration(u))
          assert(u.ready > u.change.end)
          assert(b.tick >= latest + 11)
        }
        if (u.buckler) assert(k === 4 && u.kit === 1 && !changing(u))
        pending = changing(u)
      }
      assert.equal(count(b, 'draw-sword'), 1)
      assert.equal(count(b, 'draw-bow'), 1)
      assert.equal(count(b, 'fire'), 2)
      assert(count(b, 'cut') >= 1)
      assert(Math.abs(u.x + 4.8) < 1)
      assert.equal(u.kit, 0)
      assert(!u.buckler)
      assert(bowInHand(u))
      assert.equal(profile(u, stats[k])[2], stats[k][2])
      fixtures.push({ k, case: mode, actions: actions(b) })
    }
})
await test('movement interrupts a new attack without refund, rapid order changes cannot reset a handover', () => {
  for (const k of [2, 4]) {
    const b = bowDrill(k)
    const u = b.units[0]
    advance(b, 10)
    assert(u.wind)
    const ready = u.ready
    b.plans[0] = plan(k, 'move', { at: [-18, 0] })
    step(b)
    assert(!u.wind)
    assert.equal(u.ready, ready)
    advance(b, 20)
    assert(!u.shots)
    const c = contact(k)
    const s = c.units[0]
    s.ready = 45
    while (!changing(s)) {
      assert(c.tick < 20)
      step(c)
    }
    const stamp = structuredClone(s.change)
    while (c.tick < stamp.end) {
      c.plans[0] = plan(k, 'attack', { kitPolicy: policies[c.tick % 3] })
      step(c)
      assert.deepEqual(s.change, stamp)
      assert.equal(s.ready, 45)
    }
    assert.equal(count(c, 'sword-ready'), 1)
  }
})
await test('a real arrow carries its release data after the shooter begins a change or dies', () => {
  for (const k of [2, 4])
    for (const lethal of [true, false]) {
      const b = init(144, plan(k), idle, one(k), [2, 0, 0, 0, 0])
      const [u, , v, q] = b.units
      at(u, 0)
      at(v, k === 2 ? 20.8 : 17.9)
      at(q, 35)
      while (!b.arrows.length) {
        step(b)
        assert(b.tick < 23)
      }
      const arrow = structuredClone(b.arrows[0])
      assert.equal(arrow.power, stats[k][3])
      // Freeze the landing location only in this isolated test, so no accuracy
      // roll can hide a damage change. The actual launched payload stays intact.
      at(v, arrow.x, arrow.z)
      at(q, k === 2 ? 1.24 : 1.48)
      advance(b, arrow.start + 11)
      assert(changing(u))
      assert.deepEqual(b.arrows[0], arrow)
      if (lethal) u.hp = 0
      advance(b, arrow.end)
      const e = actions(b).find((e) => e[1].startsWith('arrow'))
      assert.equal(e[0], arrow.end)
      assert.equal(e[3], v.id)
      assert.equal(e[4], Math.ceil(Math.round(arrow.power * 0.8) * 0.23))
      assert.equal(count(b, 'fire'), 1)
    }
})
await test('shield only when held and facing attack, no new armour on foot, cancelled transitions stay cancelled', () => {
  for (const k of [2, 4]) {
    const t = timeline(k)
    const rows = []
    for (const tick of [t.draw - 1, t.draw, t.armed - 1, t.armed, t.stow - 1, t.stow, t.bow]) {
      const b = advance(bowDrill(k), tick)
      const u = b.units[0]
      const raised = k === 4 && tick >= t.armed && tick < t.stow
      assert.equal(u.buckler, raised)
      assert.equal(shield(u, u.x + 2, u.z), raised)
      assert(!shield(u, u.x - 2, u.z))
      assert(!shield(u, u.x, u.z + 2))
      rows.push([tick, +raised])
    }
    fixtures.push({ k, case: 'shield', rows })
    for (const tick of [t.draw + 2, t.stow + 2]) {
      const b = advance(bowDrill(k), tick)
      const [u, , v] = b.units
      assert(changing(u))
      b.arrows.push({
        id: v.id,
        sx: v.x,
        sz: v.z,
        x: u.x,
        z: u.z,
        start: tick - 2,
        end: tick + 1,
        power: 160,
      })
      advance(b, tick + 45)
      assert.equal(count(b, 'kit-cancel'), 1)
      assert.equal(count(b, 'death'), 1)
      assert.equal(u.dead, tick + 1)
      assert(!changing(u) && !u.pending)
      assert(!actions(b).some((e) => e[0] > u.dead && e[1].endsWith('-ready')))
    }
  }
})

await test('public reach and held equipment only, private readiness and escape pressure, scoped mixed order', async () => {
  const p = {
    name: 'mixed',
    rules: [{ group: '*', mode: 'attack', quota: 12, kitPolicy: 'preferPrimary' }],
  }
  const prefs = { bow: 'auto', lance: 'preferPrimary', rider: 'preferSidearm' }
  const q = kitPlan(p, prefs)
  assert.equal(q.rules.length, 1)
  assert.deepEqual(q.rules[0].kitByRole, { bow: 'auto', rider: 'preferSidearm' })
  assert.equal((await inspectPlan(q)).cost, (await inspectPlan(p)).cost)
  assert(!p.rules[0].kitByRole)
  for (const bad of [{}, null, [], { lord: 'auto' }, { bow: 'instant' }, { rider: 1 }]) {
    assert.throws(() => validate(plan(2, 'attack', { kitByRole: bad })))
  }
  assert.throws(() => validate(plan(2, 'attack', { kitByRole: { rider: 'auto' } })))
  assert.throws(() => validate(q, true, false))
  assert.throws(() => validate(plan(2, 'attack', { if: 'me.pinned' }), true, false))
  for (const field of [
    'pressure',
    'free',
    'pinned',
    'proximity',
    'wait',
    'lock',
    'ready',
    'turnBack',
    'cmd',
    'reason',
    'target',
    'change',
    'kitPolicy',
    'kitByRole',
  ]) {
    assert.throws(() => validate(plan(4, 'attack', { score: 'it.' + field })))
  }
  validate(
    plan(2, 'attack', {
      if: ['and', ['<', 'me.lock', 4], ['>', 'me.pinned', 'me.ready']],
      score: ['+', 'it.reach', 'me.reach'],
    }),
  )
  const b = init(19, q, q, [0, 0, 3, 2, 3])
  step(b)
  for (const u of b.units.filter((u) => u.secondary)) {
    assert.equal(u.cmd.kitPolicy, prefs[roles[u.k]])
    assert.equal(u.cmd.group, 0)
  }
  for (const k of [2, 4]) {
    const b = bowDrill(k),
      a = timeline(k)
    for (const t of [a.draw - 1, a.draw + 3, a.armed, a.stow, a.bow]) {
      advance(b, t)
      const live = b.units.filter((u) => u.hp)
      const self = observe(live, 0, true, t)[0][0]
      const visible = observe(live, 1, true, t)[1][0]
      const u = b.units[0]
      assert.equal(visible.reach, changing(u) ? 0 : profile(u, stats[k])[2])
      assert.equal(visible.kit, u.kit)
      assert.equal(visible.buckler, +u.buckler)
      assert.equal(visible.switching, +changing(u))
      assert.equal(self.ready, Math.max(0, u.ready - t))
      assert.equal(self.wait, u.pending)
      assert.equal(self.pinned, u.pinned)
      for (const name of [
        'ready',
        'lock',
        'proximity',
        'pressure',
        'free',
        'pinned',
        'wait',
        'turnBack',
        'cmd',
        'change',
        'kitPolicy',
        'reason',
      ])
        assert(!(name in visible))
    }
  }
})
await test('debrief follows shield state per hit and attributes effective damage to arrow or blade only once', () => {
  for (const k of [2, 4]) {
    const t = timeline(k)
    const b = advance(bowDrill(k), t.again + 15)
    const [s] = summary(b).sides
    const counters = s.bows[roles[k]]
    const hits = effectiveHits(b).filter((h) => h.id === 0)
    const sum = (kind) => hits.filter((h) => h.kind.startsWith(kind)).reduce((n, h) => n + h.amount, 0)
    assert.equal(s.ranged.find((r) => r.k === k).damage, sum('arrow'))
    assert.equal(counters.damage, sum('cut'))
    assert.equal(s.byRole[k], sum('arrow') + sum('cut'))
    assert.equal(s.kits.hits, 0)
    assert.deepEqual([counters.sword, counters.bow, counters.resumed, counters.hits], [1, 1, 1, 2])
    assert.equal(counters.firstShot.tick, t.again)
    if (k === 4) {
      assert(!b.units[0].buckler)
      assert.equal(counters.blocks, 1)
      assert.equal(counters.stowed, 1)
    }
    const trail = bowDrill(k)
    const a = trail.units[0]
    for (const tick of [t.draw, t.armed, t.stow, t.bow]) {
      advance(trail, tick - 1)
      trail.arrows.push({
        id: 2,
        start: tick - 4,
        end: tick,
        sx: a.x + 3,
        sz: a.z,
        x: a.x,
        z: a.z,
        power: 3,
      })
      step(trail)
    }
    if (k === 4) {
      const w = summary(trail).sides[0].bows.rider
      assert.deepEqual([w.blocks, w.changing, w.stowed], [2, 2, 2])
    } else {
      assert(!trail.events.some((e) => e[3] === 0 && e[1].endsWith('block')))
      assert(trail.events.filter((e) => e[3] === 0 && e[1] === 'arrow').every((e) => e[4] === 3))
    }
  }
})
await test('intermediate view checkpoints survive rewinds, archive repeats both orientations, reject masks and private-state tampering', () => {
  for (const k of [2, 4]) {
    const b = bowDrill(k)
    const tape = recording(b),
      dict = new Map()
    for (let i = 1; i <= 212; i++) {
      stepView(b)
      tape.save(b)
      dict.set(i, report(b))
    }
    for (const tick of [180, 47, 191, 37, 58, 34, 155, 40, 172, 192, 161, 211, 43]) {
      assert.deepEqual(report(seekView(tape, tick)), dict.get(tick))
      assert.deepEqual(report(tape.seek(tick)), dict.get(tick))
    }
  }
  const q = kitPlan(plans[1], { rider: 'preferSidearm', bow: 'preferPrimary' })
  const play = (a, c) =>
    finish(init(53, a, c, presets.mounted, presets.mounted, false, false, true, true, true))
  const b = play(q, plans[0])
  mirror(b, play(plans[0], q))
  const file = archive(b)
  assert.equal(file.version, 9)
  assert.equal(file.ruleset, currentRules)
  assert.deepEqual(report(restore(file).b), report(b))
  assert.throws(() => restore({ ...file, version: 8 }))
  assert.throws(() => archive({ ...b, ruleset: 15 }))
  file.units.find((u) => u.k === 4).pinned++
  assert.throws(() => restore(file))
})
await test('same-step commander death is final during transfer, simultaneous deaths and timeout draw', () => {
  for (const k of [2, 4])
    for (const fallen of [[0], [1], [0, 1], []]) {
      const b = advance(bowDrill(k), timeline(k).draw + 1)
      assert(changing(b.units[0]))
      for (const side of fallen) {
        const lord = b.units.find((u) => u.team === side && u.k === 5)
        b.arrows.push({
          id: side ? 0 : 2,
          x: lord.x,
          z: lord.z,
          sx: 0,
          sz: 0,
          power: 500,
          start: b.tick - 8,
          end: b.tick + 1,
        })
      }
      if (!fallen.length) b.tick = limit - 1
      const tick = b.tick + 1
      step(b)
      assert.deepEqual(b.result, {
        winner: fallen.length === 1 ? 1 - fallen[0] : -1,
        reason: ['timeout', 'commander', 'both'][fallen.length],
        tick,
      })
      const state = report(b)
      step(b)
      assert.deepEqual(report(b), state)
    }
})
await test('v8 production archives, order of events and matching v22 tournament rows retain the frozen rule book', async () => {
  for (const file of ['replay-17', 'second-run']) {
    const a = read('ride-v22/' + file),
      b = restore(a).b
    const c = frozen.finish(
      frozen.init(a.seed, ...a.plans, ...a.counts, false, false, true, true, a.slopes),
    )
    assert.equal(b.ruleset, lanceRules)
    assert.deepEqual(archive(b), a)
    assert.deepEqual(report(b), frozen.report(c))
  }
  for (const file of ['tournament', 'initiative-cup']) {
    const a = read('ride-v22/' + file)
    const { spec, jobs } = await prepare(a.spec)
    assert.deepEqual(await pair(spec, jobs[0]), a.rows[0])
    assert.deepEqual((await previous.prepare(spec)).players, a.players)
    await assert.rejects(prepare({ ...spec, api }))
    await assert.rejects(prepare({ ...spec, entries: [0, plan(4, 'attack', { score: 'it.reach' })] }))
  }
  const { spec, jobs } = await prepare({
    format,
    api,
    rules,
    entries: [0, 1],
    seeds: [17],
    fields: ['standard'],
    slopes: false,
  })
  const row = await pair(spec, jobs[0])
  const c = await replayMatch({ spec, rows: [row] }, 0)
  assert.equal(c.version, 10)
  for (const [i, s] of summary(restore(c).b).sides.entries()) assert.deepEqual(s.bows, row.sides[i].bows)
})
if (process.argv.includes('--save')) {
  const { writeFileSync } = await import('node:fs')
  writeFileSync('bows-v23/fixtures.json', JSON.stringify(fixtures, null, 2) + '\n')
}
