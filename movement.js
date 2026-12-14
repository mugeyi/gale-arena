import { init, step, hz } from './sim.js'
import { plans } from './orders.js'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const round = (x) => +x.toFixed(3)
function scene(routing, mounted, blocker) {
  const role = mounted ? 'lance' : 'pike'
  const red = {
    name: '调动',
    rules: [
      { group: role, mode: mounted ? 'attack' : 'hold', at: [-7, 0], until: 0.5 },
      { group: role, mode: mounted ? 'move' : 'hold', at: [9, 0] },
    ],
  }
  const blue = { name: '静止', rules: [{ group: 'bow', mode: 'move', at: [0, 0] }] }
  const b = init(
    17,
    red,
    blue,
    [+blocker, +!mounted, 0, +mounted, 0],
    [1, 0, 0, 0, 0],
    false,
    false,
    routing,
  )
  const u = b.units[+blocker],
    enemy = b.units.at(-2),
    friend = b.units[0]
  Object.assign(u, { x: -7, z: 0, a: mounted ? Math.PI : 0 })
  Object.assign(enemy, mounted ? { x: -8.6, z: 0 } : { x: 0, z: 1.7 })
  if (blocker) Object.assign(friend, { x: mounted ? 0 : -4, z: 0 })
  let arrived = null,
    clear = null,
    min = Infinity,
    shift = 0,
    hits = 0
  for (let t = 0; t < 210; t++) {
    step(b)
    if (t < 10) continue
    const time = (b.tick - 10) / hz
    if (blocker) {
      min = Math.min(min, dist(u, friend) - u.r - friend.r)
      shift = Math.max(shift, Math.hypot(friend.x - (mounted ? 0 : -4), friend.z))
    }
    if (dist(u, enemy) > 12 && clear === null) clear = time
    if (dist(u, { x: 9, z: 0 }) < 1.35 && arrived === null) arrived = time
    if (u.wind) hits++
  }
  return {
    routing,
    role,
    blocker,
    arrived,
    clear,
    shift: round(shift),
    gap: blocker ? round(min) : null,
    windTicks: hits,
  }
}
const cases = [false, true].flatMap((m) =>
  [false, true].flatMap((block) => [false, true].map((r) => scene(r, m, block))),
)
console.table(cases)
assert.equal(cases[4].arrived, cases[5].arrived)
for (const c of cases.filter((c) => c.routing && c.blocker)) {
  assert(c.arrived > 0 && c.shift === 0 && c.gap > 0)
}
function measure(routing) {
  let cohesion = 0,
    groups = 0,
    blocked = 0,
    count = 0,
    leftOriginal = 0,
    escaped = 0,
    formed = 0,
    pikes = 0
  for (let seed = 1; seed <= 12; seed++)
    for (const j of [1, 2]) {
      const b = init(seed, plans[6], plans[j], undefined, undefined, false, false, routing)
      const pending = new Map()
      while (!b.result) {
        const prev = b.units.map((u) => u.cmd?.mode)
        step(b)
        if (b.tick % 10 !== 1) continue
        for (const g of b.groups[0])
          if (g.size >= 3 && ['hold', 'move'].includes(g.mode)) {
            groups++
            cohesion += g.cohesion
            blocked += g.blocked
          }
        const foes = b.units.filter((v) => v.team && v.hp)
        for (const u of b.units)
          if (!u.team && u.hp) {
            if (u.k === 1 && b.tick > 400) {
              pikes++
              formed += +u.braced
            }
            if (u.k !== 3) continue
            const near = Math.min(...foes.map((v) => dist(u, v)))
            if (u.cmd?.mode === 'move' && prev[u.id] === 'attack' && near <= 5) {
              pending.set(u.id, { tick: b.tick, enemy: foes.find((v) => dist(u, v) === near) })
              count++
            }
            if (!pending.has(u.id)) continue
            const p = pending.get(u.id)
            if (b.tick - p.tick > 100 || u.cmd?.mode !== 'move') pending.delete(u.id)
            else {
              if (!p.clear && p.enemy.hp && dist(u, p.enemy) >= 9) {
                p.clear = true
                leftOriginal++
              }
              if (near >= 9) {
                escaped++
                pending.delete(u.id)
              }
            }
          }
      }
    }
  return {
    routing,
    cohesion: round(cohesion / groups),
    blocked,
    groups,
    formed: round(formed / pikes),
    leftOriginal,
    escaped,
    count,
  }
}
const results = [false, true].map(measure)
console.table(results)
writeFileSync('movement.json', JSON.stringify({ cases, results }, null, 2))
