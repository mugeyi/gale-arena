// Read-only. The portable ledger also works in a checkout without the local ZIPs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { manifest, name, sha } from '../kit-manifest.mjs'
import { sources } from '../source-inputs.js'

const read = (f) => JSON.parse(readFileSync(f))
const hash = (f) => sha(readFileSync(f))
const ledger = read('v30-checks/evidence.json')
const {
  run,
  inputs,
  logs,
  outputs,
  reference,
  performance: perf,
  watch,
  probes,
  differential,
  practice,
  seal,
} = ledger
const { env } = run
const index = (f) => read(outputs[f].file)
assert.equal(ledger.kit, name)
assert.equal(env.engine, manifest.engine)
assert.equal(env.tools, sha(JSON.stringify(sources(['strategy.js']))))
assert.equal(env.manifest, sha(JSON.stringify(manifest, null, 2) + '\n'))
assert.equal(env.protocol.api, 'gale-plan/10')
assert.equal(env.protocol.format, 'gale-cup/10')
assert.equal(manifest.expandedReportVersion, 16)
assert.equal(run.previous.zip, read('v29-checks/evidence.json').run.zip)
assert.equal(run.previous.engine, reference.engine)
assert.equal(run.previous.zip, reference.zip)
for (const { file, sha256 } of inputs) assert.equal(hash(file), sha256, file)
assert(!Object.keys(manifest.files).some((f) => /^(v30-checks|external-v30)\//.test(f)))
const b = run.boundaries
assert.deepEqual(
  [b.budget, b.refused, b.rules, b.round, b.cells, b.bytes],
  [2097152, 2097153, 2048, 2048, 32768, 2097152],
)
assert.deepEqual(b.columns, [2047, 4095, 2047, 4095])
assert.equal(run.resume.static, 'replay-static/1.6')
assert.equal(new Set(run.checks.map((r) => r.field + '/' + r.slopes)).size, 12)
assert.equal(run.pair.length, 2)
for (const x of [perf, watch, probes, differential]) assert.equal(x.env.engine, manifest.engine)
assert.equal(perf.baseline, reference.trialEngine)
assert.equal(perf.rows.length, 12)
for (const [i, r] of perf.rows.entries()) {
  for (const key of ['task', 'size', 'factor', 'cost', 'commands', 'tables'])
    assert.equal(r[key], reference.rows[i][key])
  assert(r.cost <= 1048576 * r.factor && r.cost > 1048576 * r.factor * 0.78)
  assert.equal(r.ms.samples, 20)
  if (r.factor === 2 && r.task !== 'stress')
    assert.equal(run.samples.find((s) => s.kind === r.task).info.id, r.id)
}
assert.deepEqual(
  perf.dimensions.map((r) => r.factor),
  [1, 2, 4, 1, 2, 4, 1, 2, 4],
)
assert.deepEqual(
  watch.rows.map((r) => [r.n, r.experimental]),
  [
    [16, false],
    [16, false],
    [32, false],
    [64, true],
  ],
)
assert.deepEqual(watch.errors, [])
for (const r of watch.rows.slice(1))
  assert.equal(r.info.id, perf.rows.find((p) => p.task === 'match' && p.size === r.n).id)
assert.deepEqual([differential.cases, differential.operators.length], [120, 28])
assert.deepEqual(
  probes.feedback.map((x) => [
    x.prior.issued,
    x.prior.actual,
    x.prior.wide,
    x.prior.mode,
    x.after.mode,
  ]),
  [
    [87, 86, 209, 'attack', 'move'],
    [37, 36, 209, 'attack', 'move'],
  ],
)
for (const x of probes.feedback) assert.equal(x.prior.first, x.after.first)
for (const key of ['facing', 'lateral']) assert.deepEqual(probes[key][0], probes[key][1])
assert.equal(probes.facing[0].after.a, 0)
assert.deepEqual([probes.lateral[0].before.shots, probes.lateral[0].after.shots], [2, 0])
assert.equal(seal.script, hash('external-v30/evaluate.mjs'))
assert.equal(seal.zip, run.zip)
assert.deepEqual(seal.env, env)
assert.equal(seal.synthetic, true)
assert.equal(seal.rejections.length, 4)
assert.deepEqual(
  practice.map((p) => p.totals[0].points),
  [25, 32],
)
for (const p of practice) {
  assert.equal(p.mode, 'practice')
  assert.equal(p.script, seal.script)
  assert.deepEqual(p.env, env)
  assert.equal(p.zip, run.zip)
  assert.equal(p.pairs, 12)
  assert.equal(p.battles, 24)
  assert.deepEqual(p.seeds, [17])
  assert.equal(p.fields.length, 6)
  assert.equal(p.reports.length, 2)
}
console.log(
  'PASS frozen v30 kit inputs, cap boundaries, paired measurements, 120 interpreter checks, probes and 48 public battles',
  env.engine,
)
if (process.argv.includes('--local')) {
  assert.equal(hash(name), run.zip)
  assert.equal(hash('Gale-Strategy-Kit-v29-CombatV2-r1.zip'), run.previous.zip)
  for (const { file, sha256 } of [...logs, ...Object.values(outputs)])
    assert.equal(hash(file), sha256, file)
  for (const key of ['reference', 'performance', 'watch', 'probes', 'seal', 'differential'])
    assert.deepEqual(index(key), ledger[key])
  const io = index('io')
  assert.deepEqual(io.env, env)
  for (const [kind, mb] of [
    ['source', 4],
    ['plan', 2],
    ['cup', 64],
  ]) {
    assert.equal(io[kind].accepted, mb * 1048576)
    assert.equal(io[kind].refused, mb * 1048576 + 1)
  }
  assert.deepEqual(index('kit'), run)
  const root = index('root')
  assert.deepEqual({ ...root, env, zip: run.zip }, run)
  for (const key of ['engine', 'tools', 'node', 'platform', 'arch', 'protocol'])
    assert.deepEqual(root.env[key], env[key])
  assert.deepEqual({ ...index('coordination'), env, zip: run.zip }, index('coordinationKit'))
  for (const key of ['shot', 'traces', 'first', 'failures'])
    assert.deepEqual(index('author')[key], index('authorKit')[key])
  assert.deepEqual(index('author').batch.pairs, index('authorKit').batch.pairs)
  assert.deepEqual(index('authorKit').env, env)
  assert.deepEqual(index('coordinationKit').env, env)
  let checks = 0
  for (const key of ['browser', 'duo', 'cup']) {
    const result = index(key)
    assert.equal(result.engine, env.engine)
    assert.equal(result.browser, watch.browser)
    assert.deepEqual(result.errors, [])
    const shots = result.shots ?? Object.fromEntries(result.checks.map((c) => [c.name, c.image]))
    for (const [n, h] of Object.entries(shots)) {
      assert(/^[\w-]+$/.test(n))
      assert.equal(hash(outputs[key].file.replace('results.json', n + '.png')), h)
    }
    checks += result.checks.length
  }
  assert.equal(checks, 27)
  for (const [i, key] of ['short', 'long'].entries()) {
    assert.deepEqual(index(key), practice[i])
    const tallies = practice[i].players.map(() => ({ points: 0, win: 0, draw: 0, loss: 0 }))
    for (const r of practice[i].reports) {
      const f = outputs[key].file.replace('summary.json', r.file)
      assert.equal(hash(f), r.sha256)
      const cup = read(f)
      assert.equal(cup.spec.format, env.protocol.format)
      assert.deepEqual(
        cup.rows.map((row) => row.field),
        practice[i].fields,
      )
      for (const row of cup.rows) {
        assert.equal(row.hashes.length, 2)
        assert.equal(row.seed, 17)
        for (const side of [0, 1]) {
          const result = row.winner < 0 ? 'draw' : row.winner === side ? 'win' : 'loss'
          tallies[side][result]++
          tallies[side].points += { win: 3, draw: 1, loss: 0 }[result]
        }
      }
    }
    for (const [side, tally] of tallies.entries())
      for (const k of Object.keys(tally)) assert.equal(tally[k], practice[i].totals[side][k])
  }
  assert.equal(
    readFileSync('.experiments/v30-accept/practice-verify.log', 'utf8').split('逐组复算通过')
      .length - 1,
    4,
  )
  console.log(
    'PASS original ZIPs, root and kit parity, ' +
      checks +
      ' browser checks, four verified cups and ' +
      logs.length +
      ' local logs',
  )
}
