import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { archive, restore } from './replay.js'
import { step } from './sim.js'
import { exercise, make, scenarios } from './resume-trial.js'

const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const before = read('resume-before.json')
const out = { runs: [], legacy: [], rejected: [], oldPaths: 0, oldDifferences: 0, paths: 0 }
function legacy(label, file) {
  const { b, tape } = restore(file)
  assert.deepEqual(archive(b), file)
  assert.deepEqual(archive(tape.seek(b.tick)), file)
  out.legacy.push({ label, version: file.version, tick: b.tick, hash: sha(file) })
  return b
}
const { fixtures } = read('rank-before.json')
for (const [label, file] of Object.entries(fixtures)) legacy('rank-before/' + label, file)
const prior = read('bypass-before.json')
for (const name of ['pass3', 'forward']) legacy('bypass-before/' + name, prior.cases[name].file)
for (const path of [
  'relief-17',
  'rotation-4',
  'paired-801',
  'trend-901',
  'ride-v22/replay-17',
  'bows-v23/replay-17',
  'mounts-v24/replay-17',
]) {
  legacy(path, read(path + '.json'))
}
for (const [name, file] of Object.entries(before.samples)) {
  const b = legacy('resume-before/' + name, file)
  const old = before.runs.find((r) => r.name === name && !r.side).cuts[b.tick]
  assert.equal(sha(file), old.fileHash)
  while (!b.result) step(b)
  assert.equal(sha(archive(b)), old.final.archive)
}

function reject(label, file) {
  assert.throws(() => restore(file), /战报/)
  out.rejected.push(label)
}
const initial = archive(make('return-30', 0))
for (const value of [0, 2, false, null, '1'])
  reject('movementVersion=' + JSON.stringify(value), { ...initial, movementVersion: value })
reject('pre-v10 version field', { ...fixtures.old3, movementVersion: 1 })
const { rankTurns, ...missing } = initial
reject('missing rankTurns', missing)
reject('extra rankTurns', { ...archive(make('straight', 0)), rankTurns: true })
reject('legacy rankReturn without rankTurns', { ...fixtures.old10, rankReturn: true })
for (const [name, flag, t] of [
  ['pass3', 'bypass', 45],
  ['return-30', 'rankReturn', 101],
  ['merge', 'rankMerge', 391],
]) {
  const b = make(name, 0)
  while (b.tick < t - 1) step(b)
  reject('early ' + flag, { ...archive(b), [flag]: true })
  step(b)
  const file = archive(b)
  assert.equal(file[flag], true)
  delete file[flag]
  reject('missing ' + flag, file)
  reject('false ' + flag, { ...file, [flag]: false })
}
const edited = archive(make('straight', 0))
for (const k of ['units', 'decisions', 'events'])
  reject('tampered ' + k, { ...edited, [k]: [...edited[k], {}] })

for (const name of Object.keys(scenarios))
  for (const side of [0, 1]) {
    const frozen = before.runs.find((r) => r.name === name && r.side === side)
    // Reproduce the old file format only. The reference was captured before changing replay.js.
    const historical = await exercise(name, side, true)
    assert.deepEqual(historical, frozen)
    const current = await exercise(name, side)
    // Check chained exports, including the final report and the UI's latest checkpoint.
    let b = make(name, side)
    for (const tick of [...scenarios[name].cuts, current.baseline.result.tick]) {
      while (b.tick < tick && !b.result) step(b)
      const file = archive(b)
      assert.equal(file.tick, tick)
      assert.equal(sha(file), current.cuts[tick]?.fileHash ?? current.baseline.archive)
      const { tape } = restore(JSON.parse(JSON.stringify(file)))
      b = tape.seek(tick)
      assert.deepEqual(archive(b), file)
    }
    for (const k of ['trigger', 'path', 'arrival']) assert.deepEqual(current[k], frozen[k])
    for (const k of ['report', 'result', 'events', 'eventHash'])
      assert.deepEqual(current.baseline[k], frozen.baseline[k])
    for (const cut of scenarios[name].cuts) {
      const pre = frozen.cuts[cut],
        post = current.cuts[cut]
      assert.deepEqual(post.flags, pre.flags)
      assert(post.same && post.restored && post.history && post.version === 1)
      out.paths++
      out.oldPaths++
      if (!pre.same) out.oldDifferences++
    }
    out.runs.push(current)
    console.log(name, side, current.arrival.stable, 'OK')
  }
writeFileSync('resume-results.json', JSON.stringify(out, null, 2) + '\n')
console.log(
  out.paths,
  'paths;',
  out.oldDifferences,
  'old differences;',
  out.legacy.length,
  'legacy;',
  out.rejected.length,
  'rejected',
)
