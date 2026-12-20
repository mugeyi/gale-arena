// Independent exhaustive scans for the bounded round algorithm, including
// collisions in computed choices, skipped invalid indices and mixed rosters.
import assert from 'node:assert/strict'
import { presets, roles } from '../orders.js'
import { startBattle, step } from '../sim.js'
import { environment, digest } from '../strategy/session.js'
import { meterProgram } from '../program.js'

const seed = 29017
let state = seed
function draw(n) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0
  return Math.floor((state * n) / 2 ** 32)
}
const width = 8,
  samples = 120
const rows = []
let orders = 0,
  waiting = 0,
  lastRound = 0
for (let trial = 0; trial < samples; trial++) {
  const specs = Array.from({ length: width }, () => ({
    quota: draw(13),
    skip: draw(7),
    priority: 1 + draw(5),
    role: draw(3) === 0 ? roles[draw(6)] : '*',
  }))
  const cells = Array.from({ length: 50 }, () =>
    Array.from({ length: width }, () => draw(width + 4) - 2),
  )
  const plan = {
    name: '优先次序',
    planner: {
      coordination: [],
      tables: [['偏好', cells.flat()]],
      unit: [
        [
          'if',
          ['=', ['%', 'me.slot', 4], 1],
          [['order', ['get', '偏好', ['*', 'me.slot', width]]]],
        ],
        [
          'if',
          ['>=', ['%', 'me.slot', 4], 2],
          [['orders', ...specs.map((_, i) => ['get', '偏好', ['+', ['*', 'me.slot', width], i]])]],
        ],
      ],
    },
    rules: specs.map((s) => ({
      mode: 'attack',
      group: s.role,
      quota: ['+', s.quota, 0],
      if: ['!=', ['%', 'me.slot', 7], s.skip],
      priority: ['%', 'me.slot', s.priority],
    })),
  }
  const counts = Object.values(presets)[trial % 6]
  const b = startBattle(seed + trial, plan, undefined, counts, counts, trial % 2 === 1)
  const members = b.units.filter((u) => u.team === 0)
  // The reference has no sparse queue. Try every rule in every round.
  const picked = Array(50).fill(null)
  const wants = cells.map((row, i) => {
    if (i % 4 === 0) return null
    if (i % 4 === 1) return [row[0]]
    const valid = []
    for (const r of row) {
      if (r === -1) break
      if (r >= 0 && r < width && !valid.includes(r)) valid.push(r)
    }
    return valid
  })
  for (let round = 0; round < width; round++)
    for (const [i, s] of specs.entries()) {
      const remaining = s.quota - picked.filter((k) => k === i).length
      const people = []
      for (const u of members) {
        const j = u.idx
        if (picked[j] !== null || (wants[j] === null ? round !== 0 : wants[j][round] !== i))
          continue
        if ((s.role === '*' || s.role === roles[u.k]) && j % 7 !== s.skip) people.push(j)
      }
      people.sort((a, b) => (b % s.priority) - (a % s.priority) || a - b)
      for (const j of people.slice(0, remaining)) {
        picked[j] = i
        lastRound = Math.max(lastRound, round + 1)
      }
    }
  step(b)
  assert.deepEqual(
    members.map((u) => u.cmd?.group ?? null),
    picked,
    'round sample ' + trial,
  )
  const ids = b.decisions[0].groups.filter((g) => g.team === 0).flatMap((g) => g.ids)
  assert.equal(new Set(ids).size, ids.length)
  orders += ids.length
  waiting += 50 - ids.length
  rows.push(picked)
}
assert.equal(orders + waiting, 6000)
assert(lastRound >= 4)

// The extra publication and targeting charges must also fall inside the hard ceiling.
const plan = {
  name: '协同费用',
  planner: {
    coordination: ['信号'],
    tables: [['信号', 50]],
    team: [['for', '@i', 8192, [['set', '@a', 1]]]],
    unit: [
      ['publish', '信号', 1],
      ['orders', 0, 0],
      ['prefer', 0],
    ],
  },
  rules: [{ group: '*', mode: 'attack' }],
}
const bill = meterProgram(plan)
const chunk = plan.planner.team[0]
const n = Math.floor((bill.budget - bill.cost) / bill.items[0].cost)
for (let i = 0; i < n; i++) plan.planner.team.push(chunk)
const left = bill.budget - meterProgram(plan).cost
const final = ['for', '@j', Math.floor((left - 1) / 3) - 1, [['set', '@x', 0]]]
plan.planner.team.push(final)
const gap = bill.budget - meterProgram(plan).cost
const tail = ['set', '@tail', 0]
for (let i = 2; i < gap; i++) tail[2] = ['abs', tail[2]]
plan.planner.team.push(tail)
const exact = meterProgram(plan).cost
assert.equal(exact, bill.budget)
step(startBattle(17, plan))
tail[2] = ['abs', tail[2]]
assert.throws(() => startBattle(17, plan), /预算/)
console.log(
  JSON.stringify({
    env: environment(),
    seed,
    samples,
    orders,
    waiting,
    lastRound,
    expected: digest(rows),
    accepted: exact,
    refused: meterProgram(plan).cost,
  }),
)
