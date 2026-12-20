// The P1 working tree had no release commit. Use the frozen copy captured
// before P2 for genuine earlier inputs. Do not regenerate reference reports.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { engine, read, hash, sha } from '../combat-acceptance/evidence.mjs'
import { restore, archive } from '../replay.js'
import { probe } from './fixtures.mjs'

const previous = read('p2-checks/previous.json')
const dir = previous.dir
const digest = (file) => sha(readFileSync(file))
for (const [key, value] of Object.entries(previous.files))
  assert.equal(digest(dir + '/' + key), value, key)
for (const key of [
  'strategy-checks/evidence.json',
  'strategy-checks/results.json',
  'strategy-checks/verify.mjs',
  'strategy-checks/test.mjs',
  'strategy-checks/flank.json',
])
  assert.equal(digest(key), previous.files[key], key)
const index = read('strategy-checks/evidence.json')
for (const file of [index.kit, ...index.commands.map((x) => x.log)])
  assert.equal(digest(file), previous.files[file], file)
execFileSync(process.execPath, ['strategy-checks/verify.mjs'], { cwd: dir, stdio: 'inherit' })
const load = (f) => import(pathToFileURL(dir + '/' + f).href)
const legacy = await load('sim.js')
const { archive: save } = await load('replay.js')
const { decide } = await load('orders.js')
const { engine: oldEngine } = await load('combat-acceptance/evidence.mjs')
const original = read('p2-checks/baseline.json')
assert.equal(original.engine, oldEngine())
assert.equal(original.engine, index.engine)
assert.deepEqual(probe(decide, false), { wings: original.wings, targets: original.targets })
const samples = []
for (const [version, p] of [
  [11, undefined],
  [12, read(dir + '/strategy-checks/flank.json')],
]) {
  const b = legacy.startBattle(17, p)
  while (b.tick < 121) legacy.step(b)
  const file = save(b)
  assert.equal(file.version, version)
  assert.deepEqual(archive(restore(file).b), file)
  samples.push({ version, tick: 121, seed: 17, hash: hash(file) })
}
console.log(
  JSON.stringify({ node: process.version, v25: original.engine, v26: engine(), samples }, null, 2),
)
