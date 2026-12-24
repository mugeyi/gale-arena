// Public-only benchmark. The old and new engines each run real mirrored pairs.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { digest, environment } from '../strategy/session.js'
const [, , path, mode = 'run'] = process.argv
assert(path, 'node v35-checks/bench.mjs 新目录 [run|resume|verify]')
const root = resolve(path),
  prior = join(root, 'Gale-V34-AI-Challenge'),
  kit = join(root, 'kit')
const read = (f) => JSON.parse(readFileSync(join(root, f), 'utf8').replace(/^\uFEFF/, ''))
const cli = (cwd, ...args) =>
  JSON.parse(
    execFileSync(process.execPath, ['strategy.js', ...args], {
      cwd,
      encoding: 'utf8',
      maxBuffer: 32000000,
      windowsHide: true,
    }),
  )
const jobs = process.env.GALE_WORKERS ?? '14'
const save = (f, v) =>
  writeFileSync(join(root, f), JSON.stringify(v, null, 2) + '\n', { flag: 'wx' })
if (mode === 'run') {
  mkdirSync(root)
  mkdirSync(kit)
  for (const zip of [
    'Gale-Strategy-Kit-v34-Complete-r1.zip',
    ...['CombatV2', 'research', 'arena'].map((k) => 'Gale-Strategy-Kit-v35-' + k + '-r1.zip'),
  ]) {
    execFileSync('tar.exe', ['-xf', zip, '-C', zip.includes('v34') ? root : kit])
  }
}
const now = cli(kit, 'doctor', '--resources'),
  old = cli(prior, 'doctor', '--resources')
assert.equal(now.engine, environment().engine)
assert.equal(now.tools, environment().tools)
assert.equal(old.engine, '49eef4ec1e3edffdc9c8b7a4d4fd0fbc15cdbc8acf850a311a4402a49b9357fd')
assert.deepEqual(now.protocol, old.protocol)
if (mode === 'run') {
  const { candidates, opponents, fields, terrain, seeds } = read('kit/research/compare-23.json')
  const start = Date.now()
  for (const [i, c] of candidates.entries())
    for (const [j, group] of [opponents.slice(0, 15), opponents.slice(15)].entries()) {
      const list = group.map((x) => (typeof x === 'number' ? x : 'research/' + x))
      const result = cli(
        prior,
        'test',
        c.replace('../', ''),
        '../baseline-' + i + '-' + j,
        '--against',
        list.join(','),
        '--fields',
        fields.join(','),
        '--terrain',
        terrain.join(','),
        '--seeds',
        seeds.join(','),
        '--jobs',
        jobs,
      )
      assert(result.complete)
    }
  save('manual-time.json', { start, end: Date.now() })
  const first = cli(kit, 'compare', 'research/compare-23.json', '../automatic', '--stop-after', '1')
  assert.equal(first.remaining, 551)
  save('first.json', cli(kit, 'report', '../automatic'))
}
if (mode !== 'verify') {
  assert(['resume', 'run'].includes(mode))
  const start = Date.now()
  const status = cli(
    kit,
    'compare',
    'research/compare-23.json',
    '../automatic',
    '--resume',
    '--jobs',
    jobs,
  )
  assert(status.complete)
  console.log('V35', status)
  save('automatic-time.json', { start, end: Date.now(), status })
}
const summary = read('automatic/comparison.json'),
  n = read('first.json')
assert(!n.complete && n.remaining === 551 && n.ranking === null && n.comparisons[0].missing === 276)
assert(summary.complete && summary.cells.length === 276)
assert.deepEqual(summary.settings.environment, now)
const actual = new Map()
for (const cell of summary.cells)
  for (const [i, r] of cell.results.entries()) {
    const path = 'automatic/' + r.folder
    const data = read(path + '/pair-' + r.number + '.json')
    const { key } = read(path + '/run.json')
    assert.equal(data.checksum, digest([key, r.number, data.row]))
    assert.deepEqual(r.hashes, data.row.hashes)
    actual.set(
      [summary.candidates[i].id, cell.opponentId, cell.field, cell.terrain, cell.seed].join('/'),
      data.row,
    )
  }
assert.equal(actual.size, 552)
const proof = digest([...actual].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
for (let i = 0; i < 2; i++)
  for (let j = 0; j < 2; j++) {
    const dir = 'baseline-' + i + '-' + j
    const base = read(dir + '/summary.json')
    assert.deepEqual(base.environment, old)
    assert.equal(base.pairs.length, j === 0 ? 180 : 96)
    for (const e of base.entries)
      assert.deepEqual(
        summary.settings.entries.find((x) => x.id === e.id),
        e,
      )
    for (const p of base.pairs) {
      const k = [base.entries[0].id, p.opponentId, p.field, p.terrain, p.seed].join('/')
      const data = read(dir + '/pair-' + p.number + '.json')
      assert.equal(data.checksum, digest([base.key, p.number, data.row]))
      assert.deepEqual(actual.get(k), data.row, k)
      actual.delete(k)
    }
  }
assert.equal(actual.size, 0)
const reversed = cli(kit, 'report', '../automatic', '--base', '1')
assert.equal(reversed.comparisons[0].pairedDelta, -summary.comparisons[0].pairedDelta)
const manual = read('manual-time.json'),
  auto = read('automatic-time.json')
const proofData = {
  old,
  now,
  jobs: Number(jobs),
  matched: 552,
  perVersionBattles: 1104,
  proof,
  manualMs: manual.end - manual.start,
  resumedMs: auto.end - auto.start,
  status: auto.status,
  candidates: summary.candidates.map(({ name, win, draw, loss, points, weakest }) => ({
    name,
    win,
    draw,
    loss,
    points,
    weakest,
  })),
  firstMissing: n.remaining,
  baseReversed: true,
}
if (!existsSync(join(root, 'verified.json'))) save('verified.json', proofData)
console.log(JSON.stringify(proofData))
