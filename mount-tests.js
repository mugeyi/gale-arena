// M4.3 horse/rider boundaries. Test inputs are explicit fixed-step states,
// never mutations of the live renderer or of a computed match result.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { init, step, finish, report, observe, stats, limit, shield } from './sim.js'
import { horseLife, riderLife, down, capHP } from './mounts.js'
import { recipient, arrowPoint, closePoint } from './mount-contact.js'
import { plans, validate, decide, presets, roles } from './orders.js'
import { bowRules, mountRules, currentRules, profile, maxPace, changing, equipped } from './cavalry.js'
import { melee, silhouette, shotPoint } from './conditions.js'
import { travelTime } from './local.js'
import { mountChapters, mountDrill } from './mount-scenes.js'
import { summary } from './debrief.js'
import { prepare, api, format, rules, mirror, pair, replayMatch, standings } from './arena.js'
import { archive, recording, restore } from './replay.js'
import { stepView, seekView } from './view-motion.js'
import * as prior from './baseline-v23/sim.js'
import { archive as priorArchive } from './baseline-v23/replay.js'
const alone = [0, 0, 0, 0, 0],
  one = (k) => alone.map((_, i) => +(i === k))
const order = (...rules) => ({ name: '试验', rules })
const blank = order({ group: '*', mode: 'hold', at: [-52, 0], after: 119.9 })
const advance = (b, t) => {
  while (!b.result && b.tick < t) step(b)
  return b
}
const event = (b, name, id) => b.events.filter((e) => e[1] === name && e[2] === id)
const mount = (b, id) => b.mounts[b.units[id].mount]
const state = (b) =>
  observe(
    b.units.filter((u) => u.hp),
    0,
    b.tight,
    b.tick,
    b.mounts,
  )
const check = (msg, fn) => {
  fn()
  console.log('PASS', msg)
}
function hit(b, id, horse = false, damage = 500, after = 1) {
  const v = b.units[id],
    d = horse ? 0.57 : 0
  const owner =
    b.units.find((u) => u.team !== v.team && u.k === 2) ?? b.units.find((u) => u.team !== v.team)
  const x = v.x + v.sign * d * Math.cos(v.a),
    z = v.z + v.sign * d * Math.sin(v.a)
  b.arrows.push({
    id: owner.id,
    start: b.tick - 8,
    end: b.tick + after,
    power: damage,
    riding: false,
    sx: v.x + v.sign * 10 * Math.cos(v.a),
    sz: v.z + v.sign * 10 * Math.sin(v.a),
    x,
    z,
  })
}
check(
  'rosters count people only, dynamic mirrored binding, unchanged infantry and separate horse records',
  () => {
    assert.equal(currentRules, mountRules)
    for (const counts of [alone, ...Object.values(presets), [0, 0, 0, 49, 0]]) {
      const b = init(17, blank, blank, counts)
      assert.equal(b.units.length, 2 * (1 + counts.reduce((x, y) => x + y)))
      assert.equal(b.mounts.length, 2 * (counts[3] + counts[4] + 1))
      for (const u of b.units) {
        assert.equal(u.hp, capHP(u, stats))
        if (u.k < 3) {
          assert.equal(u.mount, undefined)
          assert.equal(u.hp, stats[u.k][0])
          continue
        }
        const m = mount(b, u.id)
        assert.equal(m.team, u.team)
        assert.equal(m.owner, u.id)
        assert.equal(m.hp, horseLife)
        assert.equal(u.hp, riderLife[u.k - 3])
        assert(u.mounted)
      }
    }
  },
)
check(
  'the same mounted silhouette routes one contact, invariant under team flip and local rotation',
  () => {
    for (const a of [0, 0.6, -2.5, Math.PI])
      for (const sign of [-1, 1]) {
        const v = { a, x: 6 * sign, z: 4 * sign, sign, mounted: true }
        const at = (f, l) => ({
          x: v.x + sign * (Math.cos(a) * f - Math.sin(a) * l),
          z: v.z + sign * (Math.cos(a) * l + Math.sin(a) * f),
          sx: v.x + 10,
          sz: v.z,
        })
        for (const [f, l, to] of [
          [0, 0, 'rider'],
          [0, 0.55, 'rider'],
          [0.57, 0, 'mount'],
          [-0.61, 0, 'mount'],
        ]) {
          const p = at(f, l)
          assert(Math.hypot(p.x - v.x, p.z - v.z) < silhouette(v, p))
          assert.equal(recipient(arrowPoint(v, p)), to)
        }
        const attacker = { ...at(1.98, 0), a, sign: -sign, mounted: false }
        assert.equal(recipient(closePoint(attacker, v, 2.1)), 'mount')
        assert.equal(recipient(closePoint({ ...attacker, ...at(0.95, 0) }, v, 2.1)), 'rider')
      }
  },
)
check(
  'simultaneous contact routing and commander precedence, both orientations, timeout boundary and inert terminal state',
  () => {
    for (const t of [1, limit])
      for (const a of [0, 1, 2, 3])
        for (const c of [0, 1, 2, 3]) {
          // bit 1 = horse down; bit 2 = person down. Repeat both arrival orders.
          const fight = (reverse) => {
            const b = init(73, blank, blank, alone)
            b.tick = t - 1
            for (const [id, outcome] of [a, c].entries()) {
              if (outcome & 1) {
                hit(b, id, true, 30)
                hit(b, id, true, 50)
              }
              hit(b, id, false, outcome & 2 ? 500 : 20)
            }
            if (reverse) b.arrows.reverse()
            step(b)
            const count = +(a >= 2) + (c >= 2)
            const result =
              count === 2
                ? { winner: -1, reason: 'both', tick: t }
                : count
                  ? { winner: +(a >= 2), reason: 'commander', tick: t }
                  : t === limit
                    ? { winner: -1, reason: 'timeout', tick: t }
                    : null
            assert.deepEqual(b.result, result)
            for (const [id, x] of [a, c].entries()) {
              const u = b.units[id],
                m = mount(b, id)
              assert.equal(u.hp, x & 2 ? 0 : riderLife[2] - 14)
              assert.equal(m.hp, x & 1 ? 0 : horseLife)
              assert.equal(m.loose, x === 2 ? t : 0)
              assert.equal(m.dead, x & 1 ? t : 0)
              assert.equal(u.fall, x === 1 ? t : 0)
              assert.equal(u.dead, x & 2 ? t : 0)
              assert.equal(u.mounted, !x)
              assert.equal(event(b, 'unseated', id).length, +(x === 1))
              assert.equal(event(b, 'mount-down', id).length, +(x & 1))
            }
            if (result) {
              const final = report(b)
              step(b)
              step(b)
              assert.deepEqual(report(b), final)
            }
            return [b.result, b.units, b.mounts, b.events.map((e) => JSON.stringify(e)).sort()]
          }
          assert.deepEqual(fight(false), fight(true))
        }
  },
)
check(
  'unseating preserves identity, wounds and cooldown. No guard or attack during recovery, no second loss',
  () => {
    for (const k of [3, 4, 5]) {
      const b = init(13, blank, blank, one(k), one(2)),
        u = b.units[0]
      const hp = (u.hp -= 19)
      u.ready = 108
      if (k === 4) {
        u.kit = 1
        u.buckler = true
      }
      u.run = 14
      u.charge = true
      u.wind = 4
      u.aim = b.units.length - 1
      hit(b, 0, true)
      step(b)
      assert.deepEqual(
        [u.hp, u.k, u.id, u.j, u.fall, u.up, u.speed, u.run, u.wind, u.mounted, u.charge, u.ready],
        [hp, k, 0, 0, 1, 0, 0, 0, 0, false, false, 108],
      )
      assert.equal(u.r, 0.44)
      assert.equal(mount(b, 0).hp, 0)
      assert(!shield(u, u.x + 2, u.z))
      const side = summary(b).sides[1]
      assert.equal(side.mounts.horseDamage, horseLife)
      assert.equal(side.damage, 0)
      assert.equal(side.ranged[0].hits, 1)
      hit(b, 0, false, 10)
      step(b)
      assert(u.hp < hp)
      assert.equal(b.events.at(-1)[1], 'arrow')
      advance(b, u.stand - 1)
      assert(down(u) && !u.up && !u.wind && !u.buckler)
      step(b)
      assert.equal(u.up, u.stand)
      if (k === 4) assert.equal(u.look, u.a)
      assert.equal(u.ready, 108)
      assert(!down(u))
      assert.equal(shield(u, u.x + 2, u.z), k !== 5)
      assert.equal(u.mounted, false)
      assert(!u.fast && maxPace(u, stats[k][1]) <= 2.53)
      if (k === 3) {
        assert.equal(profile(u, stats[k])[2], 2.51)
        assert.deepEqual(melee({ ...u, charge: true, speed: 8, vx: 8 }, { ...u, x: u.x + 2.4 }, 2.4), [
          'strike',
          22,
        ])
      }
      if (k === 5) assert.equal(profile(u, stats[k])[2], 1.75)
      hit(b, 0, false)
      step(b)
      assert.equal(event(b, 'mount-loose', 0).length, 0)
      assert.equal(event(b, 'mount-down', 0).length, 1)
      assert.equal(event(b, 'on-foot', 0).length, 1)
      assert.equal(b.result?.winner, k === 5 ? 1 : undefined)
    }
  },
)
check('recovery can be interrupted by damage. A downed commander still loses that step', () => {
  for (const k of [3, 4, 5]) {
    const b = init(17, blank, blank, one(k), one(2))
    hit(b, 0, true)
    step(b)
    advance(b, 12)
    hit(b, 0, false)
    step(b)
    assert.equal(b.units[0].dead, 13)
    assert.equal(b.result?.tick, k === 5 ? 13 : undefined)
    advance(b, 60)
    assert.equal(b.units[0].up, 0)
    assert.equal(summary(b).sides[0].mounts.interrupted, 1)
    assert(!event(b, 'on-foot', 0).length)
  }
})

check(
  'loss interrupts both directions of each mounted swap, with no free shield or reset of the previous recovery',
  () => {
    for (const k of [3, 4])
      for (const kit of [0, 1])
        for (const offset of [1, 7, 16]) {
          const b = init(11, blank, blank, one(k), one(2)),
            u = b.units[0]
          b.tick = offset
          u.kit = kit
          u.buckler = k === 3
          u.pending = 18 - offset
          u.change = { start: 0, to: 1 - kit, end: 18, reason: 'pressure' }
          u.ready = 85
          assert(changing(u))
          hit(b, 0, true)
          step(b)
          assert.equal(u.kit, kit)
          assert.equal(u.pending, 0)
          assert(!changing(u) && !u.buckler)
          assert.equal(u.change.cancel, u.fall)
          advance(b, u.stand)
          assert.equal(event(b, 'kit-cancel', 0).length, 1)
          assert.equal(u.kit, kit)
          assert.equal(u.buckler, k === 3 || !!kit)
          assert.equal(u.ready, 85)
          assert(!b.events.some((e) => e[1].endsWith('-ready')))
        }
  },
)
check(
  'released shot keeps its origin, power, flight and landing after loss or death. Movement can still evade it',
  () => {
    const a = order({ group: 'rider', mode: 'attack' })
    for (const riderDies of [true, false])
      for (const dodge of [true, false]) {
        const b = init(17, a, blank, one(4), one(2))
        Object.assign(b.units[0], { x: 0, z: 0 })
        const v = b.units[2]
        Object.assign(v, { x: 12, z: 0 })
        advance(b, 14)
        assert.equal(b.arrows.length, 1)
        const shot = { ...b.arrows[0] }
        assert.deepEqual([shot.start, shot.end, shot.riding, shot.power], [13, 23, true, 17])
        hit(b, 0, !riderDies)
        step(b)
        assert.equal(!!b.units[0].dead, riderDies)
        if (dodge) v.z += 4
        advance(b, 22)
        assert.deepEqual(b.arrows[0], shot)
        assert.equal(v.hp, stats[2][0])
        step(b)
        assert.equal(v.hp, stats[2][0] - (dodge ? 0 : 17))
        assert.equal(b.arrows.length, 0)
        assert.equal(summary(b).sides[0].mounts.footFire, 0)
      }
  },
)
check(
  'fully healthy staged encounters naturally rejoin with lance, sword, short bow or captain; rider dies first in the loose-horse clip',
  () => {
    for (const c of mountChapters()) {
      const b = mountDrill(c.name),
        u = b.units[0],
        m = mount(b, 0)
      const initialHp = u.hp
      assert.equal(m.hp, horseLife)
      advance(b, c.exit - 1)
      assert(u.hp && u.mounted && m.hp && !m.exit)
      const hp = u.hp,
        kit = u.kit
      step(b)
      assert.equal(m.exit, c.exit)
      assert.equal(u.mounted, false)
      if (c.loose) {
        assert(!u.hp && m.hp && !m.dead && m.loose === c.exit)
        const left = m.hp
        advance(b, c.exit + 65)
        assert.equal(m.hp, left)
        assert(!u.fall && !u.up)
        assert(!state(b)[0].some((v) => v.id === u.id))
        continue
      }
      assert.equal(u.hp, hp)
      assert(u.hp <= initialHp && u.kit === kit)
      assert.equal(u.stand, c.up)
      advance(b, c.up)
      assert.equal(u.kit, kit)
      advance(b, c.tick)
      const e = b.events.find((e) => e[0] === c.tick && e[2] === 0 && (e[4] || e[7] || e[1] === 'fire'))
      const expected = {
        unseat: 'strike',
        sidearm: 'cut-block',
        commander: 'strike-block',
        groundbow: 'fire',
      }[c.name]
      assert.equal(e[1], expected)
      assert.equal(summary(b).sides[0].mounts.firstAction.tick, c.tick)
      if (c.k === 4) {
        const a = b.arrows.find((a) => a.id === 0)
        assert.deepEqual([a.power, a.riding], [17, false])
        assert.equal(profile(u, stats[4])[2], 18)
        assert(!equipped(u) && !u.buckler)
        const aim = (v) => shotPoint(v, b.units[2], 0.6, 0.5, 0.8)
        assert.deepEqual(aim(u), aim({ ...u, k: 2 }))
        assert.notDeepEqual(aim(u), aim({ ...u, mounted: true }))
        assert.equal(event(b, 'bow-ready', 0).length, 1)
      }
    }
  },
)
check(
  'one shared quota, independent march speeds, trailing ranks and rule feedback survive mounted/foot splits',
  () => {
    const first = { group: 'lance', mode: 'move', at: [20, 0], quota: 4, shape: 'wedge', cols: 3 }
    const p = order(first, { group: 'lance', mode: 'attack' })
    const b = init(17, p, blank, [0, 0, 0, 5, 0], one(2))
    hit(b, 0, true)
    advance(b, 11)
    const g = b.groups[0],
      r = g.find((g) => g.id === 0),
      f = g.find((g) => g.detached)
    assert.deepEqual([r.ids, f.ids, f.rule, f.id, r.quota, r.candidates], [[1, 2, 3], [0], 0, 32, 4, 5])
    assert.deepEqual(g.find((g) => g.id === 1).ids, [4])
    assert.equal(b.units[0].cmd.group, 0)
    assert.equal(b.units[0].cmd.column, 32)
    assert.equal(b.units[0].cmd.pace, 2.32)
    assert(r.ids.every((i) => b.units[i].cmd.x > b.units[0].cmd.x + 2 && b.units[i].cmd.pace > 2.32))
    const [own, foes] = state(b)
    assert.equal(own[0].recover, b.units[0].stand - b.tick)
    assert.equal(own[0].top, 2.32)
    assert.equal(own[0].reach, 0)
    const eta = (v) => travelTime(v, 20, 0, 0)
    assert(Math.abs(eta(own[0]) - eta({ ...own[0], recover: 0 }) - own[0].recover / 20) < 1e-9)
    assert(eta(own[1]) < eta(own[0]))
    const split = validate(
      order(
        {
          group: 'lance',
          mobility: 'unhorsed',
          mode: 'attack',
          if: ['and', ['=', 'prev', 0], ['=', 'squad.size', 1]],
        },
        { group: 'lance', mobility: 'mounted', mode: 'attack', if: ['=', 'squad.size', 3] },
        { group: '*', mobility: 'foot', mode: 'hold', at: [0, 0] },
      ),
    )
    const cs = decide(split, own, foes, 0.5, Array(16).fill(0))
    assert.deepEqual(
      cs.map((c) => [c.id, c.group]),
      [
        [0, 0],
        [1, 1],
        [2, 1],
        [3, 1],
      ],
    )
    assert.equal(b.decisions.length, 2)
    const u = b.units[0]
    advance(b, u.stand - 1)
    assert(!u.wind && !u.run && u.speed === 0)
    advance(b, 120)
    assert(!u.mounted && !u.run && !u.straight && !u.charge && u.speed <= 2.32)
    assert(b.decisions.every((d, i) => d.tick === 10 * i))
  },
)
check('own mount telemetry, public posture, privacy, frozen API and ability filters', () => {
  const b = init(13, blank, blank, [1, 0, 0, 1, 1], [1, 0, 0, 1, 1])
  hit(b, 1, true)
  hit(b, 2, true, 22)
  hit(b, 5, true)
  step(b)
  const [own, foes] = state(b)
  assert.deepEqual(
    own.map((u) => [u.mounted, u.unhorsed, u.rising, u.horse]),
    [
      [0, 0, 0, 0],
      [0, 1, 1, 0],
      [1, 0, 0, horseLife - 22],
      [1, 0, 0, horseLife],
    ],
  )
  assert(foes[1].unhorsed && foes[1].rising)
  for (const v of foes)
    for (const k of ['horse', 'recover', 'top', 'cmd', 'mount', 'fall', 'stand', 'pressure', 'memory'])
      assert(!(k in v))
  const plan = (r) => order({ group: '*', mode: 'attack', ...r })
  for (const s of [
    'it.horse',
    'it.recover',
    'it.top',
    'it.cmd',
    'it.stand',
    'it.mount',
    'it.fall',
    'it.hpMax',
    'it.kitPolicy',
    'it.ready',
    'it.goal',
  ])
    assert.throws(() => validate(plan({ score: s })))
  for (const d of [
    'me.top',
    'me.horse',
    'me.recover',
    'me.rising',
    'me.unhorsed',
    'it.rising',
    'it.unhorsed',
  ]) {
    const p = plan(d.startsWith('it') ? { score: d } : { if: d })
    validate(p)
    assert.throws(() => validate(p, true, true, false))
  }
  assert.throws(() => validate(plan({ mobility: 'dead' })))
  for (const [mobility, expected] of [
    ['mounted', [2, 3]],
    ['foot', [0, 1]],
    ['unhorsed', [1]],
  ]) {
    const p = validate(plan({ mobility }))
    assert.deepEqual(
      decide(p, own, foes, 0.05, Array(16).fill(0)).map((c) => c.id),
      expected,
    )
    assert.throws(() => validate(p, true, true, false))
  }
  own[2].horse = 900
  assert.equal(mount(b, 2).hp, horseLife - 22)
})

import { adapt } from './mount-plans.js'
const read = (f) => JSON.parse(readFileSync(f + '.json'))
check(
  'hundred-person replay, seeks during separation, repeated starts, reordered teams and tamper checks',
  () => {
    const b = init(17),
      tape = recording(b)
    const samples = new Map()
    while (!b.result) {
      stepView(b)
      tape.save(b)
      if (
        (b.events.some((e) => e[0] === b.tick && ['unseated', 'on-foot', 'mount-loose'].includes(e[1])) &&
          samples.size < 8) ||
        [278, 280, 286, 305, 329].includes(b.tick)
      )
        samples.set(b.tick, report(b))
    }
    assert.equal(b.mounts.length, 28)
    assert.deepEqual(report(b), report(finish(init(17))))
    const footArchers = b.units.filter((u) => u.k === 4 && u.up)
    assert(footArchers.length)
    for (const u of footArchers) assert.deepEqual([u.look, u.oldLook], [u.a, u.a])
    const a = finish(init(17, plans[1], plans[0]))
    mirror(b, a)
    const file = archive(b)
    assert.equal(file.version, 10)
    const rebuilt = restore(file)
    assert.deepEqual(report(rebuilt.b), report(b))
    assert(samples.size >= 8)
    for (const [tick, ref] of [...samples].reverse()) {
      assert.deepEqual(report(tape.seek(tick)), ref)
      assert.deepEqual(report(seekView(rebuilt.tape, tick)), ref)
    }
    const m = a.mounts.find((m) => m.dead)
    m.hp++
    assert.throws(() => mirror(b, a), /坐骑/)
    m.hp--
    m.owner++
    assert.throws(() => mirror(b, a), /人马/)
    m.owner--
    mirror(b, a)
    assert.throws(() => restore({ ...file, version: 9 }))
    const changed = structuredClone(file)
    changed.mounts.find((m) => m.exit).side *= -1
    assert.throws(() => restore(changed), /mounts/)
    changed.mounts = file.mounts
    changed.units.find((u) => u.fall).up++
    assert.throws(() => restore(changed), /units/)
    for (const [left, right] of [
      [one(3), one(2)],
      [presets.mounted, one(4)],
    ]) {
      const p = order({ group: '*', mode: 'attack' })
      const sample = (l, r) => finish(init(142, p, p, l, r))
      mirror(sample(left, right), sample(right, left))
    }
  },
)
check(
  'v9 evidence reruns on the current simulator with the old rules and no new observation fields',
  () => {
    const f = read('bows-v23/replay-17')
    const b = restore(f).b
    assert.equal(b.ruleset, bowRules)
    assert(!b.mounts)
    assert.deepEqual(archive(b), f)
    assert.deepEqual(
      archive(b),
      priorArchive(
        prior.finish(prior.init(f.seed, ...f.plans, ...f.counts, false, false, true, true, f.slopes)),
      ),
    )
    assert.throws(() => restore({ ...f, mounts: [] }))
  },
)
{
  const entries = ['attack', 'hold'].map((mode) => adapt(plans[0], mode))
  const cfg = { format, api, rules, entries, seeds: [17], fields: ['standard'], slopes: false }
  const { spec, jobs, players } = await prepare(cfg)
  const r = await pair(spec, jobs[0]),
    rows = [r],
    cup = { spec, rows }
  const t = standings(players, rows)
  for (const [team, s] of r.sides.entries()) {
    const m = s.mounts
    assert.equal(m.total, m.lost + m.loose + m.riding)
    assert.equal(m.lost, m.fallen + m.joint)
    assert.equal(m.fallen, m.recovered + m.interrupted + m.stillDown)
    assert.equal(t.find((k) => k.name === entries[team].name).mounts.fallen, m.fallen)
    const b = restore(await replayMatch(cup, 0, !!team)).b
    const original = structuredClone(m)
    if (team) for (const v of Object.values(original)) if (v?.tick) v.id -= 50
    assert.deepEqual(summary(b).sides[0].mounts, original)
  }
  const legacy = read('bows-v23/kit-sample')
  const first = await prepare(legacy.spec)
  assert.deepEqual(await pair(first.spec, first.jobs[0]), legacy.rows[0])
  assert.equal((await replayMatch(legacy, 0)).version, 9)
  await assert.rejects(prepare({ ...legacy.spec, entries }), /mobility/)
  console.log('PASS paired tournaments, horse totals, v10 replays, v9 paired rows and old API isolation')
}
