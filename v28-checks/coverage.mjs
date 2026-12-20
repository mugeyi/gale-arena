// Same initial state for a single observer, a full map and no observer.
// Run on all six rosters, both terrain settings, with both teams observed.
import assert from 'node:assert/strict'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { sha, manifest, name } from '../kit-manifest.mjs'
const read = (f) => JSON.parse(readFileSync(f))
const ref = read('v28-checks/reference.json')
mkdirSync('.experiments', { recursive: true })
const dir = mkdtempSync('.experiments/v28-coverage-')
console.error(dir)
const root = resolve(dir, 'kit')
mkdirSync(root)
execFileSync('tar.exe', ['-xf', resolve(name), '-C', root])
const load = (f) => import(pathToFileURL(join(root, f)).href)
const { startBattle, step, report } = await load('sim.js')
const { names } = await load('arena.js')
const { presets } = await load('orders.js')
const { compile } = await load('strategy/compiler.js')
const search = (await compile(read(join(root, 'strategy/search.source.json')))).plan
const right = read(join(root, 'strategy/concentrate.json'))
const digest = (b) => sha(JSON.stringify(report(b)))
const controls = []
for (const field of Object.keys(names))
  for (const slopes of [false, true]) {
    const c = presets[field],
      start = () => startBattle(17, search, right, c, c, slopes)
    const plain = start(),
      batch = start()
    const rows = new Map(batch.units.map(({ id }) => [id, { id }]))
    step(plain)
    step(batch, rows)
    const hash = digest(plain)
    assert.equal(digest(batch), hash)
    for (const [id, row] of rows) {
      const b = start(),
        actor = { id }
      step(b, actor)
      assert.equal(digest(b), hash)
      assert.deepEqual(actor, row)
    }
    controls.push({ field, slopes, members: rows.size, hash })
  }
const work = resolve(dir, 'mixed')
const run = (...args) =>
  execFileSync(process.execPath, args, {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '' },
  })
const receipt = JSON.parse(
  run(
    'strategy.js',
    'test',
    'strategy/relays.json',
    work,
    '--fields',
    'mixed',
    '--seeds',
    '17,19',
    '--against',
    '0,1',
    '--jobs',
    '2',
  ),
)
assert(receipt.complete)
const result = read(join(work, 'summary.json'))
assert.equal(result.environment.engine, manifest.engine)
assert.equal(result.pairs.length, 4)
for (const pair of result.pairs) {
  const row = read(join(work, pair.file)).rows[pair.group - 1]
  const orig = ref.cases.find(
    (c) => c.foe === pair.opponent - 1 && c.field === pair.field && c.seed === pair.seed,
  )
  assert.equal(sha(JSON.stringify(row)), orig.row)
  assert.deepEqual(row.hashes, orig.hashes)
}
for (const cup of result.reports)
  assert.match(run('cup.js', 'verify', join(work, cup.file)), /逐组复算通过/)
const output = {
  controls,
  env: result.environment,
  zip: sha(readFileSync(name)),
  mixed: result.pairs,
}
writeFileSync(join(dir, 'results.json'), JSON.stringify(output, null, 2) + '\n', { flag: 'wx' })
console.log(
  'PASS',
  dir,
  controls.length,
  'fields and terrains',
  controls.reduce((s, c) => s + c.members, 0),
  'full vs individual observers, 4 mixed pairs, two native verifies',
)
