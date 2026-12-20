import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { engine, read, hash, sha } from '../combat-acceptance/evidence.mjs'
import { sources } from '../source-inputs.js'
import { currentCup } from '../combat-v2/version.js'
import { manifest } from '../kit-manifest.mjs'

const index = read('p2-checks/evidence.json')
const digest = (file) => sha(readFileSync(file))
for (const [name, stamp] of Object.entries(index.files)) assert.equal(digest(name), stamp, name)
assert.equal(index.engine, engine())
assert.equal(index.kit, manifest.name)
assert.equal(index.manifest, hash(manifest))
for (const row of index.commands) {
  assert.equal(row.status, 0, row.command)
  assert.equal(digest(row.log), row.sha256, row.log)
}
const results = read('p2-checks/results.json')
assert.equal(results.meta.tools, hash(sources(['strategy.js', 'p2-checks/test.mjs'])))
assert.equal(results.meta.engine, index.engine)
for (const [key, value] of Object.entries(currentCup)) assert.equal(results.meta[key], value)
assert.deepEqual(results.records.versions, [11, 12, 13])
assert.deepEqual(
  results.records.stages.map((r) => r.tick),
  [0, 120, 290],
)
assert.deepEqual(results.control.targets, [4, 4, 4])
assert.deepEqual(results.changed.targets, [4, 5, 6])
assert.equal(results.admission.invalid, 28)
const log = (key) => readFileSync(index.logs + '/' + key + '.log', 'utf8')
const json = (key) => {
  const text = log(key)
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
}
assert.deepEqual(json('tactics'), results)
assert.deepEqual(json('authors').samples, { inputs: 39, unique: 26 })
assert.equal(json('static').pass, 55)
assert.match(log('kit-verified'), /PASS tactics build, trace, v13 match/)
assert(log('kit-verified').includes(index.files[manifest.name]))
assert.match(log('movement'), /46 continuations/)
assert.match(log('core'), /1200 tracks/)
for (const [key, file] of [
  ['inspectMatch', 'match'],
  ['inspectCup', 'event'],
]) {
  const result = json(key)
  assert.equal(result.source.sha256, index.files[index.logs + '/' + file + '.json'])
  assert.equal(result.verification.resimulated, false)
  assert.equal(result.info.players[0].id, results.compiled.id)
  assert.equal(result.info.api, currentCup.api)
}
for (const [key, { dir, sha256 }] of Object.entries(index.browser)) {
  const f = dir + '/results.json'
  assert.equal(digest(f), sha256, f)
  const data = read(f)
  assert.equal(data.engine, index.engine)
  assert.equal(data.node, results.meta.node)
  assert.deepEqual(data.errors, [])
  assert.deepEqual(
    data.sources,
    sources(
      key === 'browser'
        ? ['main.js', 'cup-worker.js', 'moves.js', 'passage-view.js', 'server.js']
        : ['main.js', 'wheel.js', 'cup-worker.js', 'server.js'],
    ),
  )
  const shots = data.shots ?? Object.fromEntries(data.checks.map((x) => [x.name, x.image]))
  for (const [name, d] of Object.entries(shots))
    assert.equal(digest(dir + '/' + name + '.png'), d, name)
  if (key === 'browser') {
    const checks = new Map(data.checks.map((row) => [row.name, row.data]))
    assert.match(checks.get('tactical-bill'), /34,647/)
    for (const k of ['continue-v13', 'restore-v12', 'continue-476']) assert(checks.has(k), k)
  } else if (key === 'cup') {
    assert.equal(data.checks[0].format, currentCup.format)
    assert.equal(digest(dir + '/cup.json'), data.checks[0].digest)
  } else
    assert.deepEqual(
      data.checks.map((x) => x.t),
      [475, 715, 269],
    )
}
console.log(
  'PASS plan/7 evidence',
  index.engine,
  index.commands.length,
  'logs, v26 kit, tactical match and cup, three browser runs',
)
