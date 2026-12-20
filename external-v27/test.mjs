// Start in the extracted kit, with a fresh destination outside the kit.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const out = process.argv[2]
assert(out, '请提供新的测试目录')
mkdirSync(out)
const cli = fileURLToPath(new URL('evaluate.mjs', import.meta.url))
const call = (...argv) => execFileSync(process.execPath, argv, { encoding: 'utf8' })
function refuse(match, ...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })
  assert.equal(result.status, 1)
  assert.match(result.stderr, match)
}
const read = (file) => JSON.parse(readFileSync(file))
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const excluded = join(out, 'excluded.json'),
  locked = join(out, 'sealed'),
  quick = join(out, 'quick')
writeFileSync(excluded, '[17,19,382]')
const a = 'example.json',
  b = 'wheel-plan.json'
refuse(/重复策略/, 'seal', locked, excluded, a, a)
refuse(/未知|仅接受/, 'seal', locked, excluded, a, 'strategy/search.source.json')
refuse(/无符号/, 'trial', quick, a, '4294967296')
assert(!existsSync(locked) && !existsSync(quick))
call(cli, 'quick', quick, a, '382')
const sample = read(join(quick, 'summary.json'))
assert.equal(sample.pairs, 2)
assert.equal(sample.battles, 4)
for (const report of sample.reports) {
  assert.equal(hash(join(quick, report.file)), report.sha256)
  call('cup.js', 'verify', join(quick, report.file))
}
refuse(/EEXIST/, 'quick', quick, a, '382')
const message = call(cli, 'seal', locked, excluded, a, b)
const lock = join(locked, 'lock.json'),
  id = hash(lock),
  data = read(lock)
assert(message.includes(id))
assert.equal(new Set(data.seeds).size, 3)
assert(data.seeds.every((n) => !read(excluded).includes(n)))
assert.equal(data.players[0].sha256, hash(a))
const scores = join(out, 'scores')
refuse(/清单指纹/, 'run', locked, 'invalid', scores)
if (process.argv.includes('--full')) {
  console.log(call(cli, 'run', locked, id, scores))
  const result = read(join(scores, 'summary.json'))
  assert.deepEqual(result.seeds, data.seeds)
  assert.equal(result.lock, id)
  assert.equal(result.pairs, 36)
  assert.equal(result.battles, 72)
  const trace = fileURLToPath(new URL('trace.mjs', import.meta.url))
  const report = join(scores, 'cup-1-2-slopes.json')
  const [header, row] = call(trace, report, '4', '36', '0', '0', '--swap')
    .trim()
    .split('\n')
    .map(JSON.parse)
  assert.equal(header.field, 'infantry')
  assert.equal(header.state, read(report).rows[3].hashes[1].state)
  assert.equal(header.slopes, true)
  assert.equal(header.swap, true)
  assert.equal(row.id, 36)
  assert.equal(row.tick, 0)
  for (const p of result.table) {
    assert.equal(p.win + p.loss + p.draw, 36)
    assert.equal(p.win * 3 + p.draw, p.points)
    assert.equal(Object.keys(p.byField).length, 6)
    assert.equal(Object.keys(p.byTerrain).length, 2)
    const index = result.players.findIndex((v) => v.id === p.id)
    let total = 0
    for (const report of result.reports) {
      const file = join(scores, report.file)
      assert.equal(report.sha256, hash(file))
      const cup = read(file)
      total += cup.table.find((v) => v.i === index).points
      for (const row of cup.rows) assert.equal(row.hashes.length, 2)
    }
    assert.equal(p.points, total)
  }
}
const altered = join(out, 'altered')
cpSync(locked, altered, { recursive: true })
appendFileSync(join(altered, 'plan-1.json'), ' ')
refuse(/与清单不符/, 'run', altered, id, join(out, 'reject'))
assert(!existsSync(join(out, 'reject')))
console.log('PASS', process.version, process.platform, process.arch, sample.engine, hash(cli))
