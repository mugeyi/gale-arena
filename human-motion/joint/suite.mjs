// Re-run the unmodified joint diagnostics and keep the generated paths.
// study must precede lifecycle because the latter checks the pack fingerprint.
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { join, relative } from 'node:path'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { archive, prior, current, old, output, sha, stage } from './stage.mjs'
import { previousRows } from './cases.mjs'
assert(!existsSync(join(output, 'suite.json')), 'Use a fresh JOINT_MOTION_OUTPUT for a new experiment')
const version = stage()
const records = {}
function run(key, name, dir, ...args) {
  const script = 'combat-lab/joint/checks/' + name + '.mjs'
  const data = execFileSync(process.execPath, [script, dir, ...args], {
    encoding: 'utf8',
    windowsHide: true,
  }).trim()
  console.log(data)
  const path = relative(process.cwd(), data.split(/\r?\n/)[0])
  assert(path.startsWith('.experiments'))
  records[key] = { script, hash: sha(readFileSync(script)), dir: relative(process.cwd(), dir), args, path }
  return path
}
const matrix = run('matrix', 'study', current, 'matrix')
const lifecycle = run('lifecycle', 'lifecycle', current, matrix)
const ref = run('baseline', 'witness', old, archive)
const observed = run('display', 'witness', current, lifecycle)
run('replay', 'replay', current, matrix)
run('motion', 'motion', current, '.experiments/joint-sample-1797700416013')
const json = (p) => JSON.parse(readFileSync(join(p, 'witness.json')))
const before = json(ref),
  after = json(observed)
assert.equal(before.build, prior.build)
assert.equal(after.build, version.build)
assert.deepEqual(before.rows, json(previousRows).rows)
assert.deepEqual(before.rows, json('.experiments/joint-witness-1797701224378').rows)
assert.equal(before.rows.length, 101)
assert.equal(after.rows.length, before.rows.length)
const fixed = ({ tip, tipMM, separationMM, clip, ...record }) => record
assert.deepEqual(after.rows.map(fixed), before.rows.map(fixed))
writeFileSync(join(output, 'witness.json'), readFileSync(join(observed, 'witness.json')))
writeFileSync(join(output, 'suite.json'), JSON.stringify({ version, records }, null, 2))
console.log(version.build)
