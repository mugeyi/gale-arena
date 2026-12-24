import fs from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { digest } from '../strategy/session.js'
const root = resolve(process.argv[2]),
  prior = join(root, 'automatic')
const folder = fs.mkdtempSync(join(root, 'reorder-'))
execFileSync('tar.exe', ['-xf', resolve('Gale-Strategy-Kit-v35-Complete-r1.zip'), '-C', folder])
const kit = join(folder, 'Gale-V35-AI-Challenge')
const read = (f) => JSON.parse(fs.readFileSync(f)),
  source = read(join(prior, 'comparison.json'))
const spec = read(join(kit, 'research', 'compare-23.json'))
for (const k of ['fields', 'candidates', 'opponents', 'terrain']) spec[k].reverse()
const cmd = (...args) =>
  JSON.parse(
    execFileSync(process.execPath, ['strategy.js', ...args], {
      cwd: kit,
      windowsHide: true,
      maxBuffer: 32000000,
      encoding: 'utf8',
    }),
  )
fs.writeFileSync(join(kit, 'research', 'reversed.json'), JSON.stringify(spec))
const start = performance.now()
const status = cmd('compare', 'research/reversed.json', '../run', '--reuse', prior)
const elapsed = performance.now() - start
assert(status.complete && status.computed === 0 && status.imported === 552)
const report = cmd('report', '../run', '--base', '1', '--coverage', '1')
assert.equal(report.coverage.sampled, 1)
const ix = report.coverage.samples[0].index
assert(report.comparisons[0].changes.some((c) => c.kind === 'regressed' && c.index === ix))
const key = (c) => [c.field, c.terrain, c.opponentId, c.seed].join('/')
const original = new Map(source.cells.map((c) => [key(c), c]))
for (const c of report.cells) {
  const o = original.get(key(c))
  assert.deepEqual(
    c.results.map((r) => r.hashes),
    o.results.map((r) => r.hashes).reverse(),
  )
  original.delete(key(c))
}
assert.equal(original.size, 0)
const paths = report.cells[ix].results
for (const r of paths) {
  const text = execFileSync(process.execPath, [join(kit, 'strategy.js'), ...r.review], {
    cwd: join(folder, 'run'),
    windowsHide: true,
    maxBuffer: 32000000,
    encoding: 'utf8',
  })
  const lines = text.trim().split(/\r?\n/).map(JSON.parse)
  assert.deepEqual(lines[0].expected, r.hashes[0])
}
const evidence = {
  status,
  elapsed,
  baseOne: report.comparisons[0],
  reverseVerified: 552,
  reviewed: paths.length,
  sample: key(report.cells[ix]),
  coverageDigest: digest(report.coverage),
  sources: report.coverage.samples[0].results.map((r) => ({
    rules: r.rules.length,
    unobserved: r.unobserved,
    beats: r.decisionBeats,
  })),
}
fs.writeFileSync(join(folder, 'evidence.json'), JSON.stringify(evidence, null, 2) + '\n')
console.log('PASS', folder, status.imported, elapsed)
