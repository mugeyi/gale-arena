import { init, step, hz } from './sim.js'
import { effectiveHits } from './returns.js'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const plan = (...rules) => ({ name: '对照', rules })
const army = (pikes, horses) => [0, pikes, 0, horses, 0]
const idle = plan({ group: 'bow', mode: 'attack' })
const attack = plan({ group: 'lance', mode: 'attack' })
function scene(modern, dist, gap = 0, offset = 0) {
  const b = init(1, attack, idle, army(0, 1), army(gap ? 3 : 1, 0), false, false, true, modern)
  const rider = b.units[0]
  Object.assign(rider, { x: -dist, z: 0 })
  const pikes = b.units.filter((v) => v.k === 1)
  pikes.forEach((v, i) => Object.assign(v, { x: i ? offset : 0, z: [0, gap, -gap][i] }))
  for (let t = 0; t < 8 * hz; t++) step(b)
  const hits = effectiveHits(b).filter((h) => !h.id)
  return {
    dist,
    gap,
    offset,
    first: hits[0]?.amount,
    kind: hits[0]?.kind,
    hits: hits.length,
    damage: hits.reduce((s, h) => s + h.amount, 0),
    alive: pikes.filter((u) => u.hp).length,
  }
}
// A withdrawing wing leaves identical infantry holding or displaced behind the meeting point.
function screen(modern, depth, broken) {
  const red = plan(
    { group: 'lance', mode: 'move', at: [-15, 10] },
    { group: 'pike', mode: 'hold', at: [depth, 0], gap: 1.18, leash: 0 },
  )
  const b = init(1, red, attack, army(5, 1), army(0, 3), false, false, true, modern)
  for (const u of b.units) {
    if (u.k === 1) Object.assign(u, { x: depth + (broken && u.j % 2 ? -2 : 0), z: (u.j - 2) * 1.18 })
    if (u.k === 3) Object.assign(u, { x: u.team ? 17 : 2, z: u.team ? (u.j - 1) * 1.9 : 4 })
  }
  b.plans[0] = plan(
    red.rules[0],
    ...Array.from({ length: 5 }, (_, i) => ({
      group: 'pike',
      slice: [i, i + 1],
      mode: 'hold',
      at: [depth - (broken && i % 2 ? 2 : 0), (i - 2) * 1.18],
      leash: 0,
    })),
  )
  let formed = 0,
    breach = null
  for (let t = 0; t < 8 * hz; t++) {
    step(b)
    if (t === 39) formed = b.units.filter((v) => v.braced).length
    if (!breach && b.units.some((u) => u.team && u.k === 3 && u.hp && u.x < -2)) breach = b.tick / hz
  }
  const h = effectiveHits(b)
  const damage = (team) => h.filter((e) => b.units[e.id].team === team).reduce((s, e) => s + e.amount, 0)
  return {
    depth,
    broken,
    formed,
    breach,
    infantryDamage: damage(0),
    incoming: damage(1),
    charges: h.filter((e) => e.kind.startsWith('charge')).length,
    alive: b.units.filter((u) => u.k === 1 && u.hp).length,
  }
}
const results = [false, true].map((modern) => ({
  modern,
  duels: [
    scene(modern, 1.2),
    scene(modern, 2.4),
    scene(modern, 20),
    scene(modern, 20, 1.2),
    scene(modern, 20, 1.2, 1.4),
  ],
  screens: [screen(modern, 0, false), screen(modern, 0, true), screen(modern, -6, false)],
}))
for (const r of results) {
  console.table(r.duels)
  console.table(r.screens)
}
const [old, current] = results
assert.equal(old.duels[0].damage, old.duels[1].damage)
assert(current.duels[0].damage < old.duels[0].damage)
assert.deepEqual(current.duels[1], old.duels[1])
assert.equal(current.duels[2].first, old.duels[2].first)
for (const r of results) {
  assert.equal(r.duels[3].kind, 'checked')
  assert.equal(r.duels[4].kind, 'charge')
  assert(r.screens[0].incoming < r.screens[1].incoming)
  assert.equal(r.screens[0].breach, null)
  assert(r.screens[2].breach > 0)
}
writeFileSync('contact.json', JSON.stringify(results, null, 2))
