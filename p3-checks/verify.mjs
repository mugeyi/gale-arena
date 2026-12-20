import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { engine, hash, read, sha } from '../combat-acceptance/evidence.mjs'
import { sources } from '../source-inputs.js'
import { currentCup } from '../combat-v2/version.js'
import { manifest } from '../kit-manifest.mjs'

const index = read('p3-checks/evidence.json')
const digest = (f) => sha(readFileSync(f))
for (const [f, d] of Object.entries(index.files)) assert.equal(digest(f), d, f)
assert.equal(index.engine, engine())
assert.equal(index.kit, manifest.name)
assert.equal(index.manifest, hash(manifest))
for (const row of index.commands) {
  assert.equal(row.status, 0, row.command)
  assert.equal(digest(row.log), row.sha256, row.command)
}
const log = (k) => readFileSync(index.logs + '/' + k + '.log', 'utf8')
const json = (k) => {
  // PowerShell may interleave the preloader's stderr line with the JSON.
  // Check the exact module list separately, preserving the original log.
  let text = log(k)
  if (k.startsWith('inspect')) {
    const audit =
      'static-only allowlist: cli.mjs, competition.js, events.js, facts.js, format.js, groups.js, index.js, node:fs, node:path, single.js'
    const lines = text.split(/\r?\n/)
    assert.equal(lines.filter((line) => line === audit).length, 1)
    text = lines.filter((line) => line !== audit).join('\n')
  }
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
}
const result = read('p3-checks/results.json')
assert.deepEqual(json('planner'), result)
assert.equal(result.meta.tools, hash(sources(['strategy.js', 'p3-checks/test.mjs'])))
assert.equal(result.meta.engine, index.engine)
for (const [k, v] of Object.entries(currentCup)) assert.equal(result.meta[k], v)
assert.deepEqual(result.controls, read('p3-checks/baseline.json').controls)
const { max, refused, bytes, column, cells } = result.limits
assert.deepEqual([max, refused, bytes, column, cells], [1048576, 1048577, 524288, 1023, 8192])
assert.deepEqual(
  result.games.checkpoints.map((x) => x.point),
  [116, 152, 122],
)
assert.deepEqual(result.games.versions, [14, 14])
assert.deepEqual(
  json('compatibility').records.map((x) => x.version),
  [11, 12, 13],
)
assert.deepEqual(json('authors').samples, { inputs: 39, unique: 26 })
assert.equal(json('static').pass, 55)
assert.deepEqual(json('tactics').changed, read('p2-checks/results.json').changed)
assert(log('kit').includes(index.files[index.kit]))
assert(log('kit').includes(result.compiled.id))
assert.match(log('movement'), /46 continuations/)
assert.match(log('core'), /1200 tracks/)
for (const k of ['v6', 'v7', 'proof']) assert.match(log(k), /逐组复算通过/)
const [context, trace] = log('trace').trim().split(/\r?\n/).map(JSON.parse)
assert.equal(context.ids[0], result.compiled.id)
assert.deepEqual(
  [trace.tick, trace.planner.team['@选点'], trace.planner.order, trace.winner],
  [120, 152, 2, 2],
)
for (const [k, f] of [
  ['inspectMatch', 'match'],
  ['inspectCup', 'event'],
]) {
  const r = json(k)
  assert.equal(r.source.sha256, index.files[index.logs + '/' + f + '.json'])
  assert.equal(r.info.players[0].id, result.compiled.id)
  assert.equal(r.info.api, currentCup.api)
  assert.equal(r.verification.resimulated, false)
}
let checks = 0
for (const [key, { dir, sha256 }] of Object.entries(index.browser)) {
  const f = dir + '/results.json'
  assert.equal(digest(f), sha256)
  const data = read(f)
  assert.equal(data.engine, index.engine)
  assert.equal(data.node, result.meta.node)
  assert.deepEqual(data.errors, [])
  assert.deepEqual(
    data.sources,
    sources(
      key === 'browser'
        ? ['main.js', 'cup-worker.js', 'moves.js', 'passage-view.js', 'server.js']
        : ['main.js', 'wheel.js', 'cup-worker.js', 'server.js'],
    ),
  )
  for (const [name, sum] of Object.entries(
    data.shots ?? Object.fromEntries(data.checks.map((x) => [x.name, x.image])),
  ))
    assert.equal(digest(dir + '/' + name + '.png'), sum, name)
  checks += data.checks.length
  if (key === 'browser') {
    const rows = new Map(data.checks.map((x) => [x.name, x.data]))
    assert.match(rows.get('planner-bill'), /146,665 \/ 1,048,576/)
    for (const name of ['continue-v14', 'continue-v13', 'restore-v12', 'continue-476'])
      assert(rows.has(name))
  } else if (key === 'cup') {
    assert.equal(data.checks[0].format, currentCup.format)
    assert.equal(digest(dir + '/cup.json'), data.checks[0].digest)
  } else
    assert.deepEqual(
      data.checks.map((x) => x.t),
      [475, 715, 269],
    )
}
assert.equal(checks, 21)
console.log(
  'PASS plan/8 evidence',
  index.engine,
  index.commands.length,
  'logs, v27 kit, 21 browser checks, match and cup',
)
