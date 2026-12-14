import { readFileSync } from 'node:fs'
import { validate } from '../orders.js'
import { verifyProgram } from '../program.js'
import { sources } from '../source-inputs.js'
import { git, dir, save, files, entries, identity, baseline } from './common.mjs'
import { sha } from './observe.mjs'
import { plans, labs, games } from './inputs.mjs'
import { checks } from './formula.mjs'
import assert from 'node:assert/strict'
assert.equal(git('rev-parse', 'HEAD').trim(), baseline)
const modules = sources(entries)
const original = Object.fromEntries(
  Object.keys(modules)
    .filter((x) => !x.startsWith(dir))
    .map((f) => [f, sha(git('show', baseline + ':' + f))]),
)
const frozen = { ...modules }
for (const f of [
  ...files,
  dir + 'protocol.md',
  'source-inputs.js',
  'rank-before.json',
  'M44-DESIGN.md',
  ...['K', 'O0', 'O1'].map((n) => 'm43-round3/plans/' + n + '.json'),
])
  frozen[f] = sha(readFileSync(f))
const strategies = {}
for (const p of [...Object.values(plans), ...labs.flatMap((s) => s.plans)]) {
  const load = p.name === 'F'
  validate(p, true, true, true, load)
  const size = Buffer.byteLength(JSON.stringify(p))
  assert(size <= 32768)
  strategies[sha(p)] = { name: p.name, size, cost: verifyProgram(p, true, true, true, load) }
}
const m = {
  identity: identity(),
  modules,
  original,
  frozen,
  budget: { lab: 18, game: 16, feedback: 4, compat: 8, retry: 2 },
  formula: checks(),
  strategies,
  labs,
  games,
}
save('manifest.json', m, true)
console.log(m.identity, sha(m))
