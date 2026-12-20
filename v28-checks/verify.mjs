// Read the recorded controls without running games or rewriting the acceptance files.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { manifest, sha, name } from '../kit-manifest.mjs'
import { sources } from '../source-inputs.js'
const read = (f) => JSON.parse(readFileSync(f))
const digest = (f) => sha(readFileSync(f))
const ref = read('v28-checks/reference.json')
const index = read('v28-checks/evidence.json')
const { run, coverage } = index
assert.equal(run.env.engine, manifest.engine)
assert.equal(run.env.tools, sha(JSON.stringify(sources(['strategy.js']))))
assert.equal(run.env.manifest, sha(JSON.stringify(manifest, null, 2) + '\n'))
assert.equal(run.reference, digest('v28-checks/reference.json'))
assert.equal(ref.zip, digest('external-v27/Gale-Strategy-Kit-v27-CombatV2-r1.zip'))
assert.deepEqual(coverage.env, run.env)
assert.equal(run.zip, coverage.zip)
assert.equal(run.batch.first.remaining, 5)
assert.deepEqual(run.batch.first.computed, [1, 2, 3])
assert.deepEqual(run.batch.resumed.computed, [4, 5, 6, 7, 8])
assert.equal(run.batch.resumed.reused, 3)
assert.equal(run.batch.fresh.computed.length, 8)
assert.equal(run.failures.length, 17)
assert.equal(coverage.controls.length, 12)
assert.equal(
  coverage.controls.reduce((n, c) => n + c.members, 0),
  1200,
)
const rows = [...run.batch.pairs, ...coverage.mixed]
assert.equal(rows.length, 12)
assert.equal(run.traces.length, 12)
assert.equal(ref.cases.length, 18)
for (const c of ref.cases) {
  if (c.foe === 'advance') {
    for (const swap of [false, true]) {
      const row = run.traces.find(
        (r) =>
          r.name === c.name &&
          r.seed === c.seed &&
          r.slopes === c.slopes &&
          r.field === c.field &&
          r.swap === swap,
      )
      assert.deepEqual(row.hashes, c.hashes[Number(swap)])
      if (c.name === 'fixed') assert.equal(row.task.vacant, 171)
      if (c.name === 'relays') assert.equal(row.task.vacant, 0)
    }
  } else {
    const r = rows.find(
      (r) => r.field === c.field && r.seed === c.seed && r.opponentId === c.ids[1],
    )
    assert.deepEqual(r.hashes, c.hashes)
  }
}
assert.deepEqual(run.first.stranded.reasons, { 'priority/quota': 13, group: 36 })
assert.deepEqual([run.first.narrow.peak, run.first.wide.peak], [10, 1])
for (const swap of [false, true]) {
  const notes = run.shot.filter((n) => n.swap === swap)
  assert.deepEqual(
    notes.map((n) => [n.tick, n.code]),
    [
      [174, 'lane'],
      [174, 'prepare'],
      [186, 'aim'],
      [188, 'release'],
      [209, 'wide'],
    ],
  )
  assert.equal(notes[0].from, swap ? 37 : 87)
  assert(notes.every((n) => n.target === (swap ? 36 : 86)))
}
if (process.argv.includes('--local')) {
  assert.equal(digest(name), run.zip)
  for (const { file, sha256 } of [...index.logs, ...Object.values(index.outputs)])
    assert.equal(digest(file), sha256, file)
  for (const side of ['root', 'kit']) {
    const actual = read(index.outputs[side].file)
    for (const k of ['first', 'shot', 'traces', 'failures']) assert.deepEqual(actual[k], run[k])
    assert.deepEqual(actual.batch.pairs, run.batch.pairs)
    assert.equal(actual.env.tools, run.env.tools)
    assert.equal(actual.env.engine, run.env.engine)
  }
  assert.deepEqual(read(index.outputs.kit.file), run)
  assert.deepEqual(read(index.outputs.coverage.file), coverage)
  let checks = 0
  for (const id of ['browser', 'duo', 'cup']) {
    const { file } = index.outputs[id]
    const r = read(file)
    assert.equal(r.engine, run.env.engine)
    assert.deepEqual(r.errors, [])
    checks += r.checks.length
    const shots = r.shots ?? Object.fromEntries(r.checks.map((c) => [c.name, c.image]))
    for (const [key, value] of Object.entries(shots))
      assert.equal(digest(file.replace('results.json', key + '.png')), value)
  }
  assert.equal(checks, 21)
  console.log('PASS local ZIP, logs, independent results and 21 browser checks')
}
console.log('PASS v28 evidence, 18 v27 pairs, 1200 actor traces, 17 refusals', run.env.engine)
