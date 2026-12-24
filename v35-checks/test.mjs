// Public cases only. All mutations are confined to a fresh copy of the kit.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { bundle, manifest, sha } from '../kit-manifest.mjs'
import { environment } from '../strategy/session.js'
import { archive, restore } from '../replay.js'
import { tournament } from '../arena.js'

mkdirSync('.work', { recursive: true })
const root = mkdtempSync(resolve('.work/v35-unit-'))
const file = (f) => join(root, f)
const read = (f) => JSON.parse(readFileSync(file(f)))
const save = (f, data) => writeFileSync(file(f), JSON.stringify(data))
const rename = (a, b) => renameSync(file(a), file(b))
for (const [p, bytes] of Object.entries(bundle().files)) {
  mkdirSync(dirname(file(p)), { recursive: true })
  writeFileSync(file(p), bytes, { flag: 'wx' })
}
const cli = (...args) =>
  JSON.parse(
    execFileSync(process.execPath, ['strategy.js', ...args], {
      cwd: root,
      env: { ...process.env, GALE_SEED_DIR: file('exclusions') },
      windowsHide: true,
      encoding: 'utf8',
      stdio: 'pipe',
      maxBuffer: 20000000,
    }),
  )
const reject = (re, ...args) =>
  assert.throws(
    () => cli(...args),
    (e) => e.status === 1 && re.test(JSON.parse(e.stdout).error),
  )
const env = cli('doctor', '--resources')
assert.equal(environment().tools, env.tools)
assert.equal(environment().engine, env.engine)
for (const doc of ['README.md', 'TOOLS.md', 'STRATEGY.md']) {
  const text = readFileSync(file(doc), 'utf8')
  for (const [, target] of text.matchAll(/\]\(([^)#]+)(?:#[^)]+)?\)/g))
    assert(manifest.resources[target], target)
  for (const [p] of text.matchAll(/examples\/[\w.-]+\.json/g)) assert(manifest.resources[p], p)
}
const brief = cli('check', 'examples/basic.json', '--brief')
assert.equal(brief.cost + brief.remaining, brief.budget)
assert.equal(
  Object.values(brief.groups).reduce((a, b) => a + b, 0),
  brief.cost,
)
assert.equal(brief.id, cli('check', 'examples/basic.json').id)
reject(/2399/, 'trace', '17', '0', '1', '0', '2400')
reject(/编制/, 'match', '17', '0', '1', '--field', 'wrong')
const spec = {
  ...read('examples/compare.json'),
  candidates: ['examples/basic.json', 'examples/intercept.source.json'],
  terrain: ['flat'],
  seeds: [17, 19],
}
const invalid = [
  [{ candidates: [0] }, /重复/],
  [{ opponents: [1, '1'] }, /重复/],
  [{ field: ['line'] }, /未知字段/],
  [{ fields: ['unknown'] }, /fields/],
  [{ seeds: [-1] }, /seeds/],
  [{ seeds: [1, 1] }, /重复/],
  [{ purpose: 'official' }, /purpose/],
  [{ opponents: [] }, /opponents/],
  [{ terrain: ['bad'] }, /terrain/],
]
for (const [change, re] of invalid) {
  save('bad.json', { ...spec, ...change })
  reject(re, 'compare', 'bad.json', 'bad')
  assert(!existsSync(file('bad')))
}
save('s.json', spec)
const start = cli('compare', 's.json', 'run', '--stop-after', '1')
assert.equal(start.remaining, 7)
const partial = cli('report', 'run')
assert.equal(partial.comparisons[0].missing, 4)
assert.equal(partial.ranking, null)
assert(!existsSync(file('run/comparison.json')))
for (const change of [
  { candidates: spec.candidates.toReversed() },
  { opponents: [0, 2] },
  { seeds: [19, 17] },
  { fields: ['mixed'] },
]) {
  save('changed.json', { ...spec, ...change })
  reject(/不符/, 'compare', 'changed.json', 'run', '--resume')
}
const stopped = cli('compare', 's.json', 'run', '--resume', '--stop-after', '3', '--jobs', '2')
assert.equal(stopped.remaining, 4)
assert.equal(stopped.reused, 1)
rename('examples', 'backup')
const done = cli('resume', '--jobs', '3', 'run')
assert(done.complete && done.reused === 4 && done.computed === 4)
assert.equal(cli('doctor').tools, env.tools)
reject(/ENOENT/, 'doctor', '--resources')
rename('backup', 'examples')
const report = cli('report', 'run', '--coverage', '1')
assert.equal(report.coverage.sampled, 1)
assert.equal(report.coverage.samples[0].results.length, 2)
for (const r of report.coverage.samples[0].results) assert(r.rules.some((rule) => rule.wins > 0))
assert.equal(report.leaveOneOut.length, 2)
const diff = report.comparisons[0],
  back = cli('report', 'run', '--base', '1').comparisons[0]
assert.equal(diff.pairedDelta, report.candidates[1].points - report.candidates[0].points)
assert.equal(diff.improved, back.regressed)
assert.equal(diff.regressed, back.improved)
assert.equal(diff.unchanged + diff.improved + diff.regressed, 4)
assert.equal(diff.pairedDelta + back.pairedDelta, 0)
const reverse = {
  ...spec,
  opponents: [1, 0],
  seeds: [19, 17],
  candidates: spec.candidates.toReversed(),
}
save('reverse.json', reverse)
const reused = cli('compare', 'reverse.json', 'second', '--reuse', 'run')
assert(reused.computed === 0 && reused.imported === 8)
assert.equal(reused.comparisons[0].improved, diff.regressed)
for (const cell of cli('report', 'second').cells) {
  const src = report.cells.find((c) => c.seed === cell.seed && c.opponentId === cell.opponentId)
  assert.deepEqual(
    cell.results.map((r) => r.hashes),
    src.results.map((r) => r.hashes).reverse(),
  )
}
save('other.json', { ...spec, purpose: 'holdout' })
reject(/用途/, 'compare', 'other.json', 'holdout', '--reuse', 'run')
const original = readFileSync(file('examples/basic.json'))
writeFileSync(file('examples/basic.json'), Buffer.concat([original, Buffer.from(' ')]))
reject(/不符/, 'compare', 's.json', 'run', '--resume')
const mixed = cli('compare', 's.json', 'mixed', '--reuse', 'run', '--stop-after', '1')
assert(mixed.imported === 4 && mixed.computed === 1 && mixed.remaining === 3)
writeFileSync(file('examples/basic.json'), original)
function corrupt(path, mutate, re) {
  const raw = readFileSync(file(path)),
    obj = JSON.parse(raw)
  mutate(obj)
  save(path, obj)
  reject(re, 'report', 'run')
  reject(re, 'resume', 'run')
  writeFileSync(file(path), raw)
}
corrupt('run/batch-1/pair-1.json', (x) => x.row.tick++, /校验/)
corrupt('run/original-0.json', (x) => (x.name += 'x'), /不符/)
corrupt('run/batch-1/input-0.json', (x) => (x.name += 'x'), /不符/)
corrupt('run/batch-2/plan-0.json', (x) => (x.name += 'x'), /不符/)
corrupt('run/experiment.json', (x) => (x.settings.environment.node = 'changed'), /损坏/)
rename('run/batch-1/pair-1.json', 'gone')
const missing = cli('report', 'run')
assert(!missing.complete && missing.ranking === null && missing.comparisons[0].missing === 1)
const restored = cli('resume', 'run')
assert(restored.complete && restored.reused === 7 && restored.computed === 1)
rename('run/comparison.json', 'saved')
assert.equal(cli('resume', 'run').computed, 0)
assert.equal(sha(readFileSync(file('saved'))), sha(readFileSync(file('run/comparison.json'))))
const single = cli('match', '17', 'examples/basic.json', '0', 'saved.json', '--field', 'standard')
assert.deepEqual(single.hashes, report.cells[0].results[0].hashes[0])
assert.deepEqual(archive(restore(read('saved.json')).b), read('saved.json'))
const cup = read('run/batch-1/cup-0-1-flat.json')
assert.deepEqual(await tournament(cup), cup)
for (const alter of [
  (x) => (x.rows[0].winner = 3),
  (x) => (x.rows[0].hashes[0].events = 'wrong'),
  (x) => (x.spec.format = 'bad'),
]) {
  const bad = structuredClone(cup)
  alter(bad)
  await assert.rejects(tournament(bad))
}
save('external.json', { seeds: [11, 17] })
assert.equal(cli('profile', 'examples/basic.json', '1').seed, 17)
const used = cli('seeds', 'exclusions', 'external.json')
assert.deepEqual(used.seeds, [11, 17, 19])
assert(used.sources.some((s) => s.command === 'profile'))
assert(!used.certified)
save('many.json', {
  ...spec,
  candidates: [spec.candidates[0]],
  opponents: [0],
  seeds: Array.from({ length: 65 }, (_, i) => i),
})
const many = cli('compare', 'many.json', 'many', '--stop-after', '1')
assert(many.total === 65 && many.batches === 2 && many.remaining === 64)
const data = {
  env,
  invalid: invalid.length,
  start,
  stopped,
  done,
  reused,
  mixed,
  restored,
  diff,
  covered: report.coverage.sampled,
  used: used.seeds,
  seedBatches: many.batches,
  verifiedCup: true,
}
save('evidence.json', data)
console.log('PASS V35', file('evidence.json'))
