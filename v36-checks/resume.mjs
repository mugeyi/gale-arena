// Run in the current standalone kit against public V34 cases from v35-checks/regression.mjs.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { environment, digest } from '../strategy/session.js'
const kit = resolve(process.argv[2]),
  old = resolve(process.argv[3]),
  prev = resolve(process.argv[4])
const root = mkdtempSync(resolve('.work/v36-resume-'))
const run = async (cwd, ...args) =>
  (
    await promisify(execFile)(process.execPath, ['strategy.js', ...args], {
      cwd,
      windowsHide: true,
    })
  ).stdout
const cli = async (...args) => JSON.parse(await run(kit, ...args))
const env = await cli('doctor', '--resources')
assert.equal(env.tools, environment().tools)
const read = (f) => JSON.parse(readFileSync(f))
const cases = await Promise.all(
  [0, 1, 2].map(async (i) => {
    const dir = join(root, 'new-' + i),
      prior = join(old, 'case-' + i)
    const baseline = read(join(prior, 'summary.json'))
    assert.equal(baseline.pairs.length, 24)
    const key = (j) => String(baseline.entries[j].builtin ?? join(prior, 'input-' + j + '.json'))
    const partial = await cli(
      'test',
      key(0),
      dir,
      '--against',
      key(1),
      '--fields',
      baseline.fields.join(','),
      '--terrain',
      'flat,slopes',
      '--seeds',
      '17,19',
      '--jobs',
      '1',
      '--stop-after',
      '1',
    )
    assert.equal(partial.remaining, 23)
    const done = await cli('resume', dir, '--jobs', '3')
    assert(done.complete && done.reused === 1)
    const current = read(join(dir, 'summary.json'))
    for (const k of ['entries', 'pairs', 'reports', 'totals', 'battles'])
      assert.deepEqual(current[k], baseline[k], k)
    console.log('verified resume', i)
    for (const report of baseline.reports) {
      assert.match(await run(prev, 'cup', 'verify', join(prior, report.file)), /逐组复算通过/)
      console.log('verified old', i, report.file)
    }
    return {
      i,
      entries: current.entries.map(({ name, id, cost, budget }) => ({ name, id, cost, budget })),
      pairs: current.pairs.length,
      hash: digest(current.pairs),
      cups: current.reports.map((r) => r.sha256),
    }
  }),
)
writeFileSync(join(root, 'resume.json'), JSON.stringify({ env, cases }, null, 2) + '\n')
console.log('PASS', root)
