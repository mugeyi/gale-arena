// Use the pre-P3 working tree for its release checks. P0–P2 had no
// independent Git commit, so HEAD cannot stand in for either release.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { read, hash, sha, engine } from '../combat-acceptance/evidence.mjs'
import { archive, restore } from '../replay.js'
import { baseline } from './fixtures.mjs'

const digest = (f) => sha(readFileSync(f))
const v25 = read('p2-checks/previous.json')
const v26 = read('p3-checks/previous.json')
const list = readdirSync(v26.dir, { recursive: true })
  .filter((f) => statSync(v26.dir + '/' + f).isFile())
  .map((f) => f.replaceAll('\\', '/'))
  .sort()
assert.equal(list.length, v26.count)
assert.equal(hash(list.map((f) => [f, digest(v26.dir + '/' + f)])), v26.digest)
for (const f of [
  'p2-checks/evidence.json',
  'p2-checks/previous.json',
  'p2-checks/results.json',
  'p2-checks/verify.mjs',
  'p2-checks/relief.json',
]) {
  assert.equal(digest(f), digest(v26.dir + '/' + f), f)
}
for (const [f, value] of Object.entries(v25.files))
  assert.equal(digest(v25.dir + '/' + f), value, f)
for (const f of [
  'strategy-checks/evidence.json',
  'strategy-checks/results.json',
  'strategy-checks/verify.mjs',
  // The live tutorial runner follows v27. Its v25 bytes are checked in v25.files above.
  'strategy-checks/flank.json',
]) {
  assert.equal(digest(f), v25.files[f], f)
}
for (const [folder, checker] of [
  [v25.dir, 'strategy-checks/verify.mjs'],
  [v26.dir, 'p2-checks/verify.mjs'],
])
  execFileSync(process.execPath, [checker], { cwd: folder, stdio: 'inherit' })

for (const f of ['strategy-checks/evidence.json', 'p2-checks/evidence.json']) {
  const index = read(f)
  assert.equal(digest(index.kit), index.files[index.kit])
  for (const row of index.commands) assert.equal(digest(row.log), row.sha256)
  for (const { dir, sha256 } of Object.values(index.browser))
    assert.equal(digest(dir + '/results.json'), sha256)
}
const load = (index, file) => import(pathToFileURL(index.dir + '/' + file).href)
const old = read('p3-checks/baseline.json')
assert.equal((await load(v26, 'combat-acceptance/evidence.mjs')).engine(), old.engine)
assert.deepEqual(await baseline((await load(v26, 'arena.js')).inspectPlan), old.controls)
const records = []
for (const [index, version, p] of [
  [v25, 11, undefined],
  [v25, 12, read('strategy-checks/flank.json')],
  [v26, 13, read('p2-checks/relief.json')],
]) {
  const { startBattle, step } = await load(index, 'sim.js')
  const { archive: save } = await load(index, 'replay.js')
  const b = startBattle(17, p)
  while (b.tick < 121) step(b)
  const file = save(b)
  assert.equal(file.version, version)
  const replay = restore(file)
  assert.deepEqual(archive(replay.b), file)
  records.push({ version, seed: 17, tick: 121, hash: hash(file) })
}
const terminal = read(read('p2-checks/evidence.json').logs + '/match.json')
assert.equal(terminal.version, 13)
assert.deepEqual(archive(restore(terminal).b), terminal)
console.log(
  JSON.stringify(
    { node: process.version, engine: engine(), records, terminal: hash(terminal) },
    null,
    2,
  ),
)
