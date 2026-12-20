// Deterministic differential checks on the same validated input. Tracing selects
// the reference interpreter, with no optimizer decisions shared between runs.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { folder, record, hash } from './lab.mjs'
import { environment } from '../strategy/session.js'
import { startBattle, step } from '../sim.js'
import { archive } from '../replay.js'
import { presets } from '../orders.js'
import { inspectPlan } from '../arena.js'

const seed = 30017
let state = seed
function pick(xs) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0
  return xs[Math.floor((state * xs.length) / 2 ** 32)]
}
const unary = ['not', 'abs', 'round', 'floor', 'ceil', 'sqrt']
const binary = [
  '+',
  '-',
  '*',
  '/',
  '<',
  '>',
  '=',
  'and',
  'or',
  'min',
  'max',
  'hypot',
  '!=',
  '<=',
  '>=',
  '%',
]
const ops = [...unary, ...binary, 'if', 'clamp', 'height', 'pace', 'countIn', 'get']
const seen = new Set()
function expr(depth, self) {
  if (!depth)
    return pick([
      0,
      -1,
      1,
      4.567895,
      -0.000005,
      1e6,
      -1e6,
      'time',
      '@i',
      '@f.slot',
      '@f.x',
      '@f.vx',
      '@f.hp',
      '@team',
      'm0',
      ...(self
        ? ['@actor', 'me.slot', 'me.x', 'me.proximity', 'me.role', 'u0', 'u1']
        : ['own', 'foes', 'lord.z']),
    ])
  const op = pick(ops)
  seen.add(op)
  const E = () => expr(depth - 1, self)
  if (op === 'get') return [op, '图', E()]
  if (op === 'countIn') return [op, pick(['allies', 'enemies']), E(), E(), E()]
  if (op === 'pace') return [op, E(), E(), E(), E()]
  if (op === 'if' || op === 'clamp') return [op, E(), E(), E()]
  if (unary.includes(op)) return [op, E()]
  return [op, E(), E()]
}
function loop(self) {
  const E = () => expr(2, self)
  const name = self ? '@actor' : '@team'
  return [
    'for',
    '@i',
    3,
    [
      [
        'each',
        '@f',
        'enemies',
        [
          ['if', ['=', '@f.slot', 3], [['break']]],
          ['if', ['=', '@f.slot', 1], [['continue']]],
          ['set', name, ['+', name, E()]],
          ['if', E(), [['set', name, E()]], [['set', name, ['-', name, E()]]]],
          self ? ['set', 'u0', ['+', '@actor', 'u0']] : ['put', '图', '@f.slot', '@team'],
        ],
      ],
      self ? ['set', 'u1', '@actor'] : ['put', '图', ['+', '@i', 4], '@team'],
    ],
  ]
}
const dir = folder('differential'),
  rows = []
console.log(dir)
for (let i = 0; i < 120; i++) {
  // Keep rosters small. The admission walk still charges all 50 × 50 names.
  const p = {
    name: '分支核对',
    planner: {
      capacity: 'expanded',
      tables: [['图', 8]],
      team: [['set', '@team', i], loop(false)],
      unit: [['set', '@actor', 'me.slot'], loop(true)],
    },
    rules: [{ group: '*', mode: 'attack', score: ['+', 'it.hp', 'u0'] }],
  }
  const info = await inspectPlan(p)
  const counts = i % 12 === 0 ? presets.standard : [2, 1, 1, 0, 0]
  const start = () => startBattle(seed + i, p, p, counts, counts, !!(i % 2))
  const fast = start(),
    control = start()
  const each = fast.units.length / 2
  const observers = new Map([
    [0, { id: 0 }],
    [each, { id: each }],
  ])
  while (fast.tick < 11) {
    step(fast)
    step(control, observers)
  }
  const end = hash(archive(fast))
  assert.equal(end, hash(archive(control)), 'case ' + i)
  rows.push([info.id, end])
}
assert.equal(seen.size, ops.length)
const output = { env: environment(), seed, cases: rows.length, operators: ops, states: hash(rows) }
record(join(dir, 'results.json'), output)
console.log('PASS', output.cases, output.operators.length, output.states)
