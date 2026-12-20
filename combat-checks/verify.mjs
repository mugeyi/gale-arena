// Read-only audit of this migration's local evidence. Never launches a game,
// rewrites a reference file or regenerates a missing result.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sha, read, engine } from '../combat-acceptance/evidence.mjs'
import { sources } from '../source-inputs.js'

const index = read('combat-checks/evidence.json')
const digest = (file) => sha(readFileSync(file))
assert.equal(engine(), index.engine, 'V2 engine')
assert.equal(digest(index.kit), index.zip, index.kit)
for (const [file, expected] of Object.entries(index.files))
  assert.equal(digest(file), expected, file)
for (const { command, log, exit, sha256 } of index.commands) {
  assert.equal(exit, 0, command)
  assert.equal(digest(log), sha256, log)
}
const records = {}
for (const [key, { dir, sha256 }] of Object.entries(index.results)) {
  const file = dir + '/results.json'
  assert.equal(digest(file), sha256, file)
  const data = (records[key] = read(file))
  assert.equal(data.node, index.node)
  assert.equal(data.engine, index.engine)
  if (!data.browser) continue
  assert.deepEqual(data.errors, [])
  const entries =
    key === 'main'
      ? ['main.js', 'cup-worker.js', 'moves.js', 'passage-view.js', 'server.js']
      : ['main.js', 'wheel.js', 'cup-worker.js', 'server.js']
  assert.deepEqual(data.sources, sources(entries))
  const images = data.shots ?? Object.fromEntries(data.checks.map((row) => [row.name, row.image]))
  for (const [name, expected] of Object.entries(images))
    assert.equal(digest(dir + '/' + name + '.png'), expected, name)
}
const { baseline, playback, main, duo, cup } = records
assert.equal(baseline.parent, index.K)
assert.equal(baseline.rows.length, 140)
assert.equal(baseline.receiver.hit.code, 'bind')
assert.equal(playback.samples.length, 17)
assert.deepEqual(playback.restored, [0, 475, 1341, 2153])
for (const [tick, expected] of Object.entries(playback.reports)) {
  const file = index.results.playback.dir + '/v11-' + tick + '.json'
  assert.equal(digest(file), expected, file)
  const data = read(file)
  assert.deepEqual(
    [data.tick, data.version, data.combatVersion, data.movementVersion],
    [+tick, 11, 2, 1],
  )
}
const checks = Object.fromEntries(main.checks.map((row) => [row.name, row.data]))
assert.deepEqual(checks['end-2153'], playback.final)
assert.match(checks['reject-old-report'], /历史战报/)
assert.match(checks['reject-old-cup'], /历史赛事/)
assert.equal(checks['verify-cup'], cup.checks[0].expected)
assert.equal(cup.checks[0].format, 'gale-cup/5')
assert.equal(digest(index.results.cup.dir + '/cup.json'), cup.checks[0].digest)
assert.deepEqual(
  duo.checks.map((row) => row.t),
  [475, 715, 269],
)
const isolation = read(index.logs + '/isolation.json')
assert.equal(isolation.engine, index.engine)
assert.equal(isolation.old.length, 12)
for (const row of isolation.old) {
  assert.equal(row.revision, index.head)
  assert.equal(row.engine, index.historical)
  assert.equal(digest(row.verified), row.sha256, row.verified)
}
assert.deepEqual(
  isolation.commands.map((c) => c.status),
  [1, 1],
)
console.log(
  'PASS V2 evidence',
  index.engine,
  index.commands.length,
  'checks,',
  isolation.old.length,
  'old files',
)
