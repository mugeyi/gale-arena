// Check a captured release without running a battle or replacing evidence.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { engine, hash, read, sha } from '../combat-acceptance/evidence.mjs'
import { sources } from '../source-inputs.js'
import { currentCup } from '../combat-v2/version.js'

const index = read('strategy-checks/evidence.json')
const digest = (path) => sha(readFileSync(path))
for (const [file, stamp] of Object.entries(index.files)) assert.equal(digest(file), stamp, file)
const results = read('strategy-checks/results.json')
const { meta, boundaries, records, author } = results
assert.equal(meta.engine, engine())
assert.equal(meta.tools, hash(sources(['strategy.js', 'strategy-checks/test.mjs'])))
for (const [key, value] of Object.entries(currentCup)) assert.equal(meta[key], value)
assert.equal(author.source, hash(read('strategy/flank.source.json')))
const compiled = read('strategy-checks/flank.json')
assert.equal(compiled.rules.length, 8)
assert.deepEqual([boundaries.max, boundaries.refused], [262144, 262145])
assert.deepEqual(boundaries.threeScores, [82500, 27500])
assert.deepEqual(records.ids, [0, 128, 32, 127, 255])
assert.deepEqual(results.samples, { inputs: 39, unique: 26 })
for (const { command, log, sha256, status } of index.commands) {
  assert.equal(status, 0, command)
  assert.equal(digest(log), sha256, command)
}
const imports = read(index.imports)
assert.equal(imports.engine, meta.engine)
assert.equal(imports.checks.length, 18)
for (const sample of imports.checks) assert.equal(sample.status, sample.input === 'limit' ? 0 : 1)
const browser = {}
for (const [key, { dir, sha256 }] of Object.entries(index.browser)) {
  const file = dir + '/results.json'
  assert.equal(digest(file), sha256)
  const data = (browser[key] = read(file))
  assert.equal(data.engine, meta.engine)
  assert.equal(data.node, meta.node)
  assert.deepEqual(data.errors, [])
  const entry =
    key === 'browser'
      ? ['main.js', 'cup-worker.js', 'moves.js', 'passage-view.js', 'server.js']
      : ['main.js', 'wheel.js', 'cup-worker.js', 'server.js']
  assert.deepEqual(data.sources, sources(entry))
  const shots = data.shots ?? Object.fromEntries(data.checks.map((x) => [x.name, x.image]))
  for (const [name, sum] of Object.entries(shots))
    assert.equal(digest(dir + '/' + name + '.png'), sum)
}
const main = new Map(browser.browser.checks.map((row) => [row.name, row.data]))
assert.match(main.get('author-bill'), /28,712/)
assert(main.has('restore-v12') && main.has('continue-476'))
assert.equal(main.get('verify-cup'), browser.cup.checks[0].expected)
assert.equal(browser.cup.checks[0].format, currentCup.format)
assert.equal(digest(index.browser.cup.dir + '/cup.json'), browser.cup.checks[0].digest)
assert.deepEqual(
  browser.duo.checks.map((row) => row.t),
  [475, 715, 269],
)
console.log(
  'PASS plan/6 evidence',
  meta.engine,
  index.commands.length,
  'logs, kit and three browser runs',
)
