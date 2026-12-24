// Compare V34 native cups with V35 independent full replay and main-workspace matches.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { digest, environment } from '../strategy/session.js'
import { archive, restore } from '../replay.js'
import { names } from '../arena.js'
const folder = resolve(process.argv[2]),
  prev = join(folder, 'Gale-V34-AI-Challenge'),
  kit = join(folder, 'kit')
const root = fs.mkdtempSync(join(folder, 'cross-'))
const run = (cwd, ...args) =>
  execFileSync(process.execPath, ['strategy.js', ...args], {
    cwd,
    windowsHide: true,
    encoding: 'utf8',
  })
const cli = (...args) => JSON.parse(run(...args))
const before = cli(prev, 'doctor', '--resources'),
  after = cli(kit, 'doctor', '--resources')
assert.equal(after.engine, environment().engine)
const read = (f) => JSON.parse(fs.readFileSync(f))
const source = join(root, 'synthetic.json')
fs.writeFileSync(
  source,
  JSON.stringify({
    name: 'v35-synthetic',
    planner: { feedback: true },
    rules: [{ group: '*', mode: 'attack', target: 'lord', ignore: 0 }],
  }),
)
const inputs = [
  ['0', '1'],
  ['research/v27/plans/Gemini.json', 'research/v30/plans/DeepSeek.json'],
  [source, 'examples/basic.json'],
]
const cups = [],
  matches = []
for (const [i, [red, blue]] of inputs.entries()) {
  const dir = join(root, 'case-' + i)
  const trial = cli(
    prev,
    'test',
    red,
    dir,
    '--against',
    blue,
    '--fields',
    Object.keys(names).join(','),
    '--terrain',
    'flat,slopes',
    '--seeds',
    '17,19',
    '--jobs',
    '4',
  )
  assert(trial.complete && trial.total === 24)
  const summary = read(join(dir, 'summary.json'))
  for (const { file, sha256, terrain } of summary.reports) {
    const path = join(dir, file)
    assert.match(run(kit, 'cup', 'verify', path), /逐组复算通过/)
    cups.push({ i, terrain, sha256 })
    console.log('verified', i, terrain)
  }
  if (i === 0)
    for (const r of summary.pairs.filter((r) => r.seed === 17)) {
      const path = join(root, r.field + '-' + r.terrain + '.json')
      const row = cli(
        process.cwd(),
        'match',
        '17',
        red,
        blue,
        path,
        '--field',
        r.field,
        ...(r.terrain === 'slopes' ? ['--slopes'] : []),
      )
      assert.deepEqual(row.hashes, r.hashes[0])
      assert.deepEqual(archive(restore(read(path)).b), read(path))
      matches.push(row)
    }
}
assert.equal(matches.length, 12)
const result = {
  before,
  after,
  cups,
  verified: 72,
  matches: matches.length,
  matchHash: digest(matches),
}
fs.writeFileSync(join(root, 'regression.json'), JSON.stringify(result, null, 2) + '\n')
console.log('PASS', root)
