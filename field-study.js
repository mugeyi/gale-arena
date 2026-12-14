import { init, step } from './sim.js'
import { plans, validate } from './orders.js'
import { writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const route = structuredClone(plans[11])
route.name = '择坡回旋'
const probe = (z) => ['+', ['pace', -20, z, 1, 0], ['pace', -15, z, 1, 0]]
route.program.push(['m7', ['if', ['>', probe(16), probe(24)], 16, 24]])
route.rules.splice(2, 0, { group: 'lance', mode: 'move', at: [-6, 'm7'], until: 7, face: -40, wheel: 20 })
writeFileSync('route.json', JSON.stringify(validate(route), null, 2))
function turn(wheel, cols) {
  const p = {
    name: '转向',
    rules: [{ group: 'guard', mode: 'move', at: [-40, 0], cols, face: 90, ...(wheel ? { wheel } : {}) }],
  }
  const b = init(17, p, p, [14, 0, 0, 0, 0])
  let jam = 0,
    initial = 0,
    settled = null,
    min = 1,
    integral = 0
  for (let i = 0; i < 200; i++) {
    step(b)
    const g = b.groups[0][0]
    if (!i) initial = g.cohesion
    min = Math.min(min, g.cohesion)
    integral += g.cohesion
    jam += b.units.filter((u) => !u.team && !u.k && u.jam > 0).length
    if (Math.abs(g.face - Math.PI / 2) < 0.001 && g.arrived && settled === null) settled = b.tick
  }
  return { cols, wheel, initial, min, mean: integral / 200, jam, settled, final: b.groups[0][0].cohesion }
}
function run(z, slopes) {
  const p = { name: '坡道', rules: [{ group: 'lance', mode: 'move', at: [12, z] }] }
  const b = init(17, p, p, [0, 0, 0, 1, 0], undefined, false, false, true, true, slopes)
  const u = b.units[0]
  u.z = z
  b.units[2].z = -z
  while (u.x < 0 && b.tick < 300) step(b)
  assert.equal(u.x, -b.units[2].x)
  return { z, slopes, ticks: b.tick }
}
const league = JSON.parse(readFileSync('league.json'))
const balance = plans.map(({ name }, i) => {
  let win = 0,
    draw = 0,
    loss = 0,
    causes = [0, 0, 0, 0, 0, 0],
    sweeps = 0
  for (const p of league.filter((p) => p.i !== p.j && [p.i, p.j].includes(i))) {
    const side = +(p.j === i)
    if (p.counts[side + 1] === 12) sweeps++
    for (const r of p.log) {
      if (r.winner < 0) draw++
      else if (r.winner === side) win++
      else {
        loss++
        for (const [k] of r.final) causes[k]++
      }
    }
  }
  assert.equal(win + draw + loss, 132)
  return { name, win, draw, loss, sweeps, causes }
})
let data = {
  balance,
  turns: [7, 14].flatMap((c) => [0, 30, 45].map((w) => turn(w, c))),
  routes: [16, 24].flatMap((z) => [false, true].map((s) => run(z, s))),
}
writeFileSync('field-study.json', JSON.stringify(data, null, 2))
console.table(balance)
console.table(data.turns)
console.table(data.routes)
