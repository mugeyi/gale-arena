// Static preparation only, from the repository root.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { sources } from '../source-inputs.js'
import { parsePlan, inspectPlan, api, rules, format } from '../arena.js'
import { limit, hz } from '../sim.js'
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd()
const dir = 'm43-round3/',
  base = git('rev-parse', 'HEAD')
assert.equal(base, '25ce7f6126579df3f1de547d4197853add9fc5d0')
assert.equal(git('status', '--porcelain', '--', '.', ':(exclude)m43-round3'), '')
const sha = (x) => createHash('sha256').update(x).digest('hex')
const digest = (f) => sha(fs.readFileSync(f))
const read = (f) => JSON.parse(fs.readFileSync(f))
const json = (x) => JSON.stringify(x, null, 2) + '\n'
const parent = (k) => 'm43-round2/plans/' + k + '.json'
const original = ['G0', 'GP', 'P1', 'B', 'C', 'O0', 'O1']
const p = Object.fromEntries(original.map((k) => [k, read(parent(k))]))
const copy = (k) => structuredClone(p[k])
const Q = (p.Q = copy('P1'))
Q.name = '遇阵侧移'
const radius = (v) => ['hypot', ['-', v + '.x', 'enemy.x'], ['-', v + '.z', 'enemy.z']]
Q.program.push(['m1', ['sum', 'enemies', ['and', 'it.braced', ['<', radius('it'), 4]]]])
Q.rules.splice(4, 0, {
  group: 'lance',
  mobility: 'mounted',
  mode: 'move',
  anchor: 'target',
  target: 'lord',
  at: [0, ['if', ['<', 'me.z', 'enemy.z'], -7, 7]],
  cols: 7,
  gap: 1.6,
  if: ['and', ['>', 'm1', 0], ['<', radius('me'), 18]],
})
for (const k of ['RE', 'RL', 'FE', 'FL']) {
  const v = (p[k] = copy(k[0] === 'R' ? 'B' : 'C'))
  v.name = '四弓 ' + k
  delete v.rules[0].if
  v.rules[0].until = k[1] === 'E' ? 8.5 : 27.5
}
p.W = read('wheel-plan.json')
p.K = copy('W')
p.K.name = '斜退与骑射'
p.K.rules.splice(12, 0, { group: 'rider', mobility: 'mounted', mode: 'kite', range: 12 })
const files = {}
for (const [k, v] of Object.entries(p)) {
  const bytes = json(v),
    { cost, budget, id } = await inspectPlan(parsePlan(Buffer.from(bytes)))
  if (original.includes(k)) assert.equal(sha(bytes), digest(parent(k)))
  files[k] = { path: dir + 'plans/' + k + '.json', sha256: sha(bytes), cost, budget, id }
}
const seeds = [73024193, 83031467]
for (const n of [1, 2])
  assert(!read('m43-round' + n + '/manifest.json').blocks.some((b) => b.seed === seeds[1]))
const fields = {
  L: [14, 12, 10, 11, 2],
  S: [14, 12, 10, 7, 6],
  R: [14, 12, 10, 3, 10],
  sub: [10, 12, 14, 7, 6],
}
const blocks = []
for (const seed of seeds) {
  const add = (topic, against, cases, save) =>
    blocks.push({
      topic,
      seed,
      id: [topic, against, seed].join('-'),
      cases,
      save: seed === seeds[0] ? save : [],
    })
  for (const g of ['G0', 'GP'])
    add('A', g, { P1: [g, 'P1', 'S'], Q: [g, 'Q', 'S'] }, g === 'GP' ? ['P1', 'Q'] : [])
  add('B', 'O1', Object.fromEntries(['RE', 'RL', 'FE', 'FL'].map((k) => [k, [k, 'O1', 'sub']])), [
    'RL',
    'FE',
  ])
  for (const o of ['O0', 'O1'])
    add(
      'C',
      o,
      Object.fromEntries(['L', 'S', 'R'].map((k) => [k, ['K', o, k]])),
      o === 'O0' ? ['L', 'R'] : [],
    )
}
const old = 'm43-round2/screen/escort-P1-standard-73024193-GP-v10.json'
const pins = [
  'package.json',
  'package-lock.json',
  'source-inputs.js',
  'wheel-plan.json',
  old,
  'm43-round2/screen.json',
  ...original.map(parent),
  ...['freeze.mjs', 'run.mjs', 'observe.mjs', 'audit.mjs', 'protocol.md'].map((f) => dir + f),
]
const engine = sources(['arena.js', 'sim.js', 'orders.js', 'replay.js'])
const m = {
  base,
  branch: git('branch', '--show-current'),
  initialStatus: 'clean',
  atFreeze: git('status', '--porcelain'),
  node: process.version,
  v8: process.versions.v8,
  platform: process.platform,
  arch: process.arch,
  version: read('package.json').version,
  api,
  rules,
  format,
  hz,
  limit,
  movementVersion: Number(
    fs.readFileSync('replay.js', 'utf8').match(/const movementVersion = (\d+)/)[1],
  ),
  engine,
  engineHash: sha(JSON.stringify(engine)),
  pins: Object.fromEntries(pins.map((f) => [f, digest(f)])),
  files,
  old,
  fields,
  seeds,
  blocks,
  slopes: false,
  swap: 'plans + fields, second field S before swap',
  budget: { A: 16, B: 16, C: 24, external: 12, checks: 8, total: 76 },
}
assert.equal(m.engineHash, read('m43-round2/manifest.json').engineHash)
const save = (f, o) => fs.writeFileSync(f, json(o), { flag: 'wx' })
for (const k in p) save(files[k].path, p[k])
save(dir + 'manifest.json', m)
console.log(
  m.engineHash,
  digest(dir + 'manifest.json'),
  Object.keys(p).map((k) => [k, files[k].cost]),
)
