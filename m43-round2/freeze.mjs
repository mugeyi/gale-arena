// Preparation only. No initialization or simulation.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { sources } from '../source-inputs.js'
import { plans, presets } from '../orders.js'
import { inspectPlan, parsePlan, api, format, rules } from '../arena.js'
import { hz, limit } from '../sim.js'
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd()
const dir = 'm43-round2/'
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const save = (file, body) => writeFileSync(dir + file, body, { flag: 'wx' })
const base = git('rev-parse', 'HEAD')
assert.equal(base, '42b0b17eccae4f9271b27aa1b44aeddf515634f7')
assert.equal(git('status', '--porcelain', '--', '.', ':(exclude)m43-round2'), '')
assert(!existsSync(dir + 'manifest.json'))
const json = (o) => JSON.stringify(o, null, 2) + '\n'
const read = (f) => JSON.parse(readFileSync(f))
const seeds = [73024193, 73024197]
assert(!read('m43-round1/manifest.json').blocks.some((b) => seeds.includes(b.seed)))
const parent = (k) => 'm43-round1/plans/' + k + '.json'
const D4 = read(parent('D4')),
  P1 = read(parent('P1'))
const variants = { D4, P1, O0: plans[0], O1: plans[1], O4: plans[4] }
for (const k of ['G0', 'GP', 'GS']) {
  const p = (variants[k] = structuredClone(D4))
  p.name = '护卫 ' + k
  p.rules[3] = {
    group: k === 'GS' ? 'guard' : 'pike',
    slice: k === 'GS' ? [5, 9] : [4, 8],
    mode: 'hold',
    anchor: 'lord',
    at: [2, 0],
    cols: 4,
    gap: 1.2,
    leash: 3,
    if: +(k !== 'G0'),
  }
}
for (const k of ['A', 'B', 'C', 'D']) {
  const p = (variants[k] = structuredClone(D4))
  p.name = '岗位 ' + k
  const r = p.rules,
    rear = k === 'B'
  // Two fixed indices for the four positions. Keep the regroup command at index 4.
  const selected = {
    group: k === 'A' ? 'guard' : 'bow',
    slice: [10, 14],
    ...(k === 'D' ? { kitPolicy: 'preferSidearm' } : {}),
  }
  r[0] = {
    ...selected,
    mode: 'hold',
    at: rear ? [-13.6, 5.8] : [-6, 5.8],
    gap: 1.16,
    cols: 4,
    if: ['not', rear ? 'm3' : 'm10'],
  }
  r[3] = { ...selected, mode: 'attack' }
  r[8].slice = [0, 10]
  Object.assign(r[9], { at: [-6, -2.32], slice: [0, 10], cols: 10 })
}
const files = {}
for (const [key, p] of Object.entries(variants)) {
  const body = json(p)
  const { id, cost, budget } = await inspectPlan(parsePlan(Buffer.from(body)))
  if (['P1', 'D4'].includes(key)) assert.equal(sha(body), sha(readFileSync(parent(key))))
  files[key] = { file: 'plans/' + key + '.json', sha256: sha(body), id, cost, budget }
}
const roster = { standard: presets.standard, mounted: presets.mounted, sub: [10, 12, 14, 7, 6] }
const blocks = []
for (const topic of ['escort', 'post', 'slope'])
  for (const opponent of topic === 'escort' ? ['P1', 'O4'] : topic === 'post' ? ['O0', 'O1'] : ['O0'])
    for (const right of topic === 'escort' ? ['standard', 'mounted'] : ['standard'])
      for (const seed of seeds) {
        const keys = topic === 'escort' ? ['G0', 'GP', 'GS'] : ['A', 'B', 'C', 'D']
        blocks.push({
          id: [topic, opponent, right, seed].join('-'),
          topic,
          opponent,
          right,
          seed,
          slopes: topic === 'slope',
          cases: Object.fromEntries(
            keys.map((k) => [k, topic === 'escort' || k === 'A' ? 'standard' : 'sub']),
          ),
        })
      }
const engine = sources(['arena.js', 'sim.js', 'orders.js', 'replay.js'])
const code = Object.fromEntries(
  ['protocol.md', 'freeze.mjs', 'run.mjs', 'observe.mjs', 'audit.mjs'].map((f) => [
    dir + f,
    sha(readFileSync(dir + f)),
  ]),
)
for (const f of ['source-inputs.js', 'package.json', 'package-lock.json', parent('P1'), parent('D4')])
  code[f] = sha(readFileSync(f))
const manifest = {
  base,
  branch: git('branch', '--show-current'),
  initialStatus: 'clean',
  atFreeze: git('status', '--porcelain'),
  node: process.version,
  platform: process.platform,
  arch: process.arch,
  v8: process.versions.v8,
  version: read('package.json').version,
  api,
  rules,
  format,
  hz,
  limit,
  movementVersion: Number(readFileSync('replay.js', 'utf8').match(/const movementVersion = (\d+)/)[1]),
  engine,
  engineHash: sha(JSON.stringify(engine)),
  code,
  files,
  roster,
  seeds,
  blocks,
  swap: 'both plans and rosters',
  archiveForward: ['escort-P1-standard-73024193', 'post-O0-standard-73024193'],
  max: { escort: 48, post: 32, slope: 16, external: 12, checks: 8, total: 116 },
}
for (const [k, p] of Object.entries(variants)) save(files[k].file, json(p))
save('manifest.json', json(manifest))
console.log(manifest.engineHash, sha(json(manifest)), Object.keys(engine).length)
console.table(
  Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [v.cost, v.id.slice(0, 12)]])),
)
