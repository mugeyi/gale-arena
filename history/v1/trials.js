import assert from 'node:assert/strict'
import * as old from './classic.js'
import * as current from './sim.js'
import { writeFileSync } from 'node:fs'
const none = { name: 'wait', rules: [{ group: 'bow', mode: 'hold', at: [0, 0] }] }
const count = (k, n = 1) => [0, 1, 2, 3, 4].map((i) => (i === k ? n : 0))
const speed = (u) => Math.hypot(u.vx, u.vz)
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length
const run = (engine) => {
  const { step, init } = engine
  const tick = step
  const plan = (...rules) => ({ name: 'fixture', rules })
  function fixture(k, v, n = 1) {
    const b = init(1, none, none, count(k), count(v, n))

    for (const u of b.units) {
      u.x = u.k === 5 ? -60 * u.sign : 0
      u.z = 0
    }
    return b
  }
  function motion(k, turn = false, crowd = false) {
    const b = fixture(k, 0, crowd ? 25 : 1),
      u = b.units[0]
    b.units
      .filter((v) => v.k === 0 && v.team)
      .forEach((v, i) => {
        v.x = crowd ? 1.2 + Math.floor(i / 5) * 0.92 : 55
        v.z = crowd ? (2 - (i % 5)) * 0.92 : 0
      })
    b.plans[0] = plan({ group: k === 3 ? 'lance' : 'guard', mode: 'move', at: [60, 0] })
    if (crowd) b.plans[1] = plan({ group: 'guard', mode: 'move', at: [-1.2, 0], cols: 5, gap: 0.92 })
    const samples = [],
      desired = []
    for (let i = 0; i < 80; i++) {
      if (i === 50 && turn) b.plans[0] = plan({ group: 'lance', mode: 'move', at: [u.x, 40] })
      tick(b)
      samples.push(speed(u))
      desired.push(u.speed)
    }
    return {
      first: avg(samples.slice(0, 20)),
      second: avg(samples.slice(20, 40)),
      cruise: avg(samples.slice(40, 50)),
      last: avg(samples.slice(50, 70)),
      drive: avg(desired.slice(50, 70)),
      min: Math.min(...samples.slice(50, 70)),
    }
  }
  function charge(d, spread = 0, angle = 0) {
    const b = fixture(3, 1, spread ? 3 : 1),
      u = b.units[0]
    u.x = -d
    b.units
      .filter((v) => v.k === 1)
      .forEach((v, i) => {
        v.z = [0, spread, -spread][i]
        v.a = angle
      })
    b.plans[0] = plan({ group: 'lance', mode: 'attack' })

    let entry, contact, hit
    for (let i = 0; i < 100; i++) {
      tick(b)
      if (u.wind && !entry) entry = speed(u)
      const e = b.events.find((e) => e[2] === 0 && e[4])
      if (e) {
        hit = e
        contact = speed(u)
        break
      }
    }
    return { entry, contact, kind: hit?.[1], damage: hit?.[4], remaining: u.run }
  }
  function missile(d, axis = 'still', role = 3, angle = 0, shooter = 2, riding = false, pace = 6.35) {
    const scores = []
    for (let seed = 1; seed <= 512; seed++) {
      const b = fixture(shooter, role)
      b.seed = seed
      b.tick = 1
      const u = b.units[0],
        v = b.units[2]
      const x = axis === 'in' ? -pace : 0,
        z = axis === 'across' ? pace : 0
      Object.assign(u, {
        wind: 1,
        aim: 2,
        ready: 50,
        cmd: { mode: riding ? 'kite' : 'attack', target: 2, range: d },
        speed: riding ? 5.3 : 0,
      })
      if (riding) Object.assign(u, { a: Math.PI / 2, look: 0 })
      Object.assign(v, { x: d - x / 20, z: -z / 20, speed: Math.hypot(x, z), a: z ? -Math.PI / 2 : angle })
      if (x || z) {
        const rule = { group: 'lance', mode: 'move', at: z ? [-d, -40] : [40, 0] }
        b.plans[1] = plan(rule)
        v.cmd = { ...rule, x: -rule.at[0], z: -rule.at[1], pace, face: 0, target: 0 }
      }
      step(b)
      if (x || z)
        assert(Math.abs(speed(v) - pace) < 1e-5 && Math.abs(v.x - d) < 1e-5 && Math.abs(v.z) < 1e-5)
      const end = b.arrows[0]?.end
      if (!end && engine === old && riding) return null
      if (!end) throw Error('no release')
      while (b.tick < end) step(b)
      scores.push(b.events.find((e) => e[2] === 0 && e[4])?.[4] ?? 0)
    }
    return { hits: scores.filter(Boolean).length, damage: Math.max(...scores) }
  }
  function stab(d) {
    const b = fixture(1, 0)
    b.units[2].x = d
    b.units[2].a = Math.PI
    b.plans[0] = plan({ group: 'pike', mode: 'attack' })
    for (let i = 0; i < 12; i++) step(b)
    return b.events.find((e) => e[4])?.[4]
  }
  function contest(d) {
    const b = fixture(1, 0)
    b.units[2].x = d
    b.plans = [plan({ group: 'pike', mode: 'attack' }), plan({ group: 'guard', mode: 'attack' })]
    while (b.tick < 350 && b.units[0].hp && b.units[2].hp) step(b)
    return [b.units[0].hp, b.units[2].hp]
  }
  function clash(gap) {
    const b = init(
      1,
      plan({ group: 'lance', mode: 'attack' }),
      plan({ group: 'pike', mode: 'hold', at: [0, 0], gap, leash: 0 }),
      count(3, 3),
      count(1, 3),
    )
    for (const u of b.units)
      if (u.k !== 5) {
        u.x = u.team ? 0 : -24
        u.z = (u.j - 1) * (u.team ? gap : 1.6) * u.sign
      }
    while (b.tick < 300 && b.units.some((u) => u.k === 1 && u.hp) && b.units.some((u) => u.k === 3 && u.hp))
      step(b)
    return [3, 1].map((k) => b.units.filter((u) => u.k === k).reduce((n, u) => n + u.hp, 0))
  }
  const shots = {
    near: missile(8),
    far: missile(20),
    head6: missile(18, 'in', 3, 0, 2, false, 6),
    cross6: missile(18, 'across', 3, 0, 2, false, 6),
    head: missile(18, 'in'),
    cross: missile(18, 'across'),
    narrow: missile(18),
    broad: missile(18, 'still', 3, Math.PI / 2),
    front: missile(12, 'still', 0),
    rear: missile(12, 'still', 0, Math.PI),
    flank: missile(12, 'still', 0, Math.PI / 2),
    ground: missile(15),
    mounted: missile(15, 'still', 3, 0, 4),
    moving: missile(15, 'still', 3, 0, 4, true),
  }
  const stats = {}
  const b = init(17)
  while (b.tick < 600 && !b.result) {
    step(b)
    for (const u of b.units.filter((u) => u.hp && u.k === 3)) {
      const key = (u.team ? 'blue' : 'red') + (u.contact ? 'Contact' : u.cmd.mode)
      const a = (stats[key] ??= { n: 0, move: 0, drive: 0, fast: 0 })
      a.n++
      a.move += speed(u)
      a.drive += u.speed
      a.fast += +(speed(u) >= 4.8)
    }
  }
  for (const a of Object.values(stats)) {
    a.move /= a.n
    a.drive /= a.n
    a.fast /= a.n
  }
  return {
    clashes: [clash(1.2), clash(4)],
    shots,
    stab: [stab(2.5), stab(0.95)],
    contest: [contest(2.5), contest(0.95)],
    open: motion(3),
    foot: motion(0),
    turn: motion(3, true),
    crowd: motion(3, false, true),
    rush: charge(24),
    close: charge(2),
    formed: charge(24, 1.2),
    loose: charge(24, 4),
    side: charge(24, 1.2, Math.PI / 2),
    stats,
  }
}
const result = { v5: run(old), v6: run(current) }
const { v6: a } = result
assert(a.open.cruise > 2 * a.foot.cruise && a.turn.min < a.open.cruise && a.crowd.second < a.open.second)
assert(
  a.rush.damage > a.close.damage && a.formed.damage < a.loose.damage && a.side.damage > a.formed.damage,
)
assert(a.clashes[0][0] === 0 && a.clashes[0][1] > 0 && a.clashes[1][0] > 0 && a.clashes[1][1] === 0)
assert(a.stab[0] > a.stab[1])
const h = a.shots
assert(h.near.hits > h.far.hits && h.head.hits > h.cross.hits && h.broad.hits > h.narrow.hits)
assert(h.front.damage < h.flank.damage && h.front.damage < h.rear.damage)
assert(h.ground.damage > h.mounted.damage && h.mounted.hits > h.moving.hits)
console.log(JSON.stringify(result, (_, v) => (typeof v === 'number' ? +v.toFixed(3) : v), 2))
writeFileSync('trials.json', JSON.stringify(result, null, 2))
