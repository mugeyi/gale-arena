// Offline verification of the release record. No matches or file updates.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { manifest, name, sha } from '../kit-manifest.mjs'
import { sources } from '../source-inputs.js'

const read = (file) => JSON.parse(readFileSync(file))
const hash = (file) => sha(readFileSync(file))
const index = read('v29-checks/evidence.json')
const { run, outputs, crosscheck, field } = index
assert.equal(index.kit, name)
assert.equal(run.env.engine, manifest.engine)
assert.equal(run.env.tools, sha(JSON.stringify(sources(['strategy.js']))))
assert.equal(run.env.manifest, sha(JSON.stringify(manifest, null, 2) + '\n'))
assert.equal(run.env.protocol.api, 'gale-plan/9')
assert.equal(run.env.protocol.format, 'gale-cup/9')
assert.equal(run.previous.zip, read('v28-checks/evidence.json').run.zip)
for (const file of index.inputs) assert.equal(hash(file.file), file.sha256, file.file)
const { controls, library } = run
assert.deepEqual(
  controls.first.map((r) => r.assigned),
  [1, 50, 50],
)
assert.deepEqual(controls.rounds, [2, 1, 0, -1])
assert.deepEqual(controls.tie, [0, 1, 2, 2])
assert.deepEqual(controls.costs, [16100, 6200])
assert.equal(controls.invalid, 16)
assert.equal(controls.maxRound, 512)
assert.deepEqual(controls.soft.slice().sort(), [0, 1, 2, 3])
assert.equal(library.cases.length, 12)
assert.equal(new Set(library.cases.map((c) => c.field + '/' + c.slopes)).size, 12)
assert.equal(
  library.cases.reduce((n, v) => n + v.commands, 0),
  1200,
)
assert.equal(library.cache.before - library.cache.after, 4400)
assert.equal(
  library.cache.after,
  Object.values(library.groups).reduce((a, b) => a + b, 0),
)
assert.deepEqual(
  run.pairs.map((r) => r.field),
  ['standard', 'mixed'],
)
assert.deepEqual(run.unoptimized.hashes, run.pairs[0].hashes)
assert.deepEqual(
  [
    crosscheck.samples,
    crosscheck.orders + crosscheck.waiting,
    crosscheck.accepted,
    crosscheck.refused,
  ],
  [120, 6000, 1048576, 1048577],
)
assert.equal(crosscheck.env.engine, manifest.engine)
assert.equal(field.engine, manifest.engine)
assert.equal(field.zip, run.zip)
assert.deepEqual(
  field.cases.map((c) => [c.issued, c.actual]),
  [
    [87, 86],
    [37, 36],
  ],
)
for (const c of field.cases)
  assert.deepEqual(c.notes, ['lane', 'prepare', 'aim', 'release', 'wide'])
console.log(
  'PASS recorded v29 release, controls, 12 openings, 6000 allocations and paired comparison',
  manifest.engine,
)
if (process.argv.includes('--local')) {
  assert.equal(hash(name), run.zip)
  assert.equal(hash('Gale-Strategy-Kit-v28-CombatV2-r1.zip'), run.previous.zip)
  for (const { file, sha256 } of [...index.logs, ...Object.values(outputs)])
    assert.equal(hash(file), sha256, file)
  const result = (key) => read(outputs[key].file)
  assert.deepEqual(result('kit'), run)
  const root = result('root')
  assert.deepEqual({ ...root, env: run.env, zip: run.zip }, run)
  for (const k of ['engine', 'tools', 'node', 'platform', 'arch', 'protocol'])
    assert.deepEqual(root.env[k], run.env[k])
  const author = result('author')
  const unpacked = result('authorKit')
  assert.equal(unpacked.zip, run.zip)
  assert.deepEqual(unpacked.env, run.env)
  assert.deepEqual(author.env, root.env)
  for (const k of ['shot', 'traces', 'first', 'failures']) assert.deepEqual(unpacked[k], author[k])
  assert.deepEqual(unpacked.batch.pairs, author.batch.pairs)
  assert.deepEqual(author.batch.first.computed, [1, 2, 3])
  assert.deepEqual(author.batch.resumed.computed, [4, 5, 6, 7, 8])
  assert.equal(author.failures.length, 17)
  assert.equal(author.traces.length, 12)
  let checks = 0
  for (const key of ['browser', 'duo', 'cup']) {
    const browser = result(key)
    assert.equal(browser.engine, run.env.engine)
    assert.equal(browser.browser, index.browser)
    assert.deepEqual(browser.errors, [])
    checks += browser.checks.length
    const shots = browser.shots ?? Object.fromEntries(browser.checks.map((c) => [c.name, c.image]))
    for (const [n, h] of Object.entries(shots))
      assert.equal(hash(outputs[key].file.replace('results.json', n + '.png')), h)
  }
  assert.equal(checks, 24)
  console.log(
    'PASS local archive, root/kit parity, v28 diagnostics, ' +
      checks +
      ' browser checks and ' +
      index.logs.length +
      ' logs',
  )
}
