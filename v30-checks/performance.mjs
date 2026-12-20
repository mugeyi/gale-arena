// The only 4x budget is in this local research copy. The production validator
// is used for all nine separate capacity probes and the first two search sizes.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import assert from 'node:assert/strict'
import { sources } from '../source-inputs.js'
import { environment } from '../strategy/session.js'
import { folder, loader, record, read, hash, measure, system } from './lab.mjs'
import { capacityTests } from './capacity.mjs'
export function fork(dir, file, transform) {
  const engine = sources(['cup.js', 'league.js', 'sim.js', 'strategy.js', 'source-inputs.js'])
  assert(Object.hasOwn(engine, file))
  for (const f of Object.keys(engine)) {
    const target = join(dir, f)
    mkdirSync(dirname(target), { recursive: true })
    const body = readFileSync(f, 'utf8')
    const code = f === file ? transform(body) : body
    if (f === file) assert.notEqual(code, body)
    writeFileSync(target, code, { flag: 'wx' })
  }
  record(join(dir, 'package.json'), { type: 'module' })
  return loader(dir)
}
export const raise = (code) => code.replace('budget: 2097152', 'budget: 4194304')
if (import.meta.main) {
  const ref = read(process.argv[2])
  assert.equal(ref.zip, read('v29-checks/evidence.json').run.zip)
  const dir = folder('performance')
  console.log(dir)
  const load = fork(join(dir, 'experimental'), 'plan-limits.js', raise)
  const trialEngine = hash(
    (await load('source-inputs.js')).sources(['cup.js', 'league.js', 'sim.js']),
  )
  const official = loader('.')
  // Use the same evaluator copy for each sample. Repeat official admissions for 1x and 2x.
  const rows = await measure(load, 'expanded')
  const { compile } = await official('strategy/compiler.js')
  const { sample } = await import('./lab.mjs')
  for (const [i, r] of rows.entries()) {
    const src = sample(r.task, r.size)
    src.planner.capacity = 'expanded'
    if (r.factor <= 2) assert.equal((await compile(src)).info.id, r.id)
    else await assert.rejects(compile(src), /预算/)
    for (const key of ['task', 'size', 'cost', 'commands', 'tables'])
      assert.equal(r[key], ref.rows[i][key], r.task + ' ' + key)
  }
  const dimensions = await capacityTests(official, 'expanded')
  record(join(dir, 'results.json'), {
    ...system,
    env: environment(),
    trialEngine,
    baseline: ref.trialEngine,
    rows,
    dimensions,
  })
}
