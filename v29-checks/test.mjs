// Exercise the release through its real modules and CLI. Write only new local results.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { manifest, name, sha } from '../kit-manifest.mjs'
import { openObject } from '../replay-analysis/index.js'
import { controls } from './controls.mjs'
import { library } from './library.mjs'

const json = (f) => JSON.parse(readFileSync(f))
const sum = (f) => sha(readFileSync(f))
const digest = (x) => sha(JSON.stringify(x))
mkdirSync('.experiments', { recursive: true })
const dir = mkdtempSync('.experiments/coordination-v29-')
console.error(dir)
const file = (f) => resolve(dir, f)
const kit = process.argv.includes('--kit')
const unpack = (zip, to) => {
  mkdirSync(to)
  execFileSync('tar.exe', ['-xf', resolve(zip), '-C', to], { windowsHide: true })
  return to
}
const cwd = kit ? unpack(name, file('kit')) : process.cwd()
const read = (f) => json(join(cwd, f))
const moduleAt = (base, f) => import(pathToFileURL(join(base, f)).href)
const load = (f) => moduleAt(cwd, f)
const cli = (...args) =>
  execFileSync(process.execPath, ['strategy.js', ...args], {
    cwd,
    windowsHide: true,
    encoding: 'utf8',
    env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' },
  })
    .trim()
    .split(/\r?\n/)
    .map(JSON.parse)
const one = (...args) => {
  const rows = cli(...args)
  assert.equal(rows.length, 1)
  return rows[0]
}
const env = one('doctor')
assert.equal(env.engine, manifest.engine)
if (kit) assert.deepEqual(read('KIT-MANIFEST.json'), manifest)
const result = {
  env,
  zip: kit ? sum(name) : null,
  controls: await controls(load, read),
  library: await library(load, read),
}
console.log('PASS dispatch, slot, publication, cost, 12 openings')
const { startBattle, step, report, finish } = await load('sim.js')
const { archive, restore, recording } = await load('replay.js')
const { plannerCup, coordinationCup, currentCup } = await load('combat-v2/version.js')
const { prepare, tournament, mirror, pair } = await load('arena.js')
const src = 'strategy/coordination.source.json'
const expanded = file('mine.source.json'),
  out = file('mine.json')
const { info } = one('expand', src, expanded)
assert(!Object.hasOwn(json(expanded), 'tactics'))
const built = one('build', expanded, out)
assert.deepEqual(info, built.info)
assert.deepEqual(built.cache, result.library.cache)
assert.deepEqual(one('check', out).costs, built.costs)
one('build', src, file('raw.json'), '--no-optimize')
const p = json(out),
  raw = json(file('raw.json'))
const trace = cli('trace', '17', out, '1', 'a:0,a:1,a:29', '0', '10')
const rows = trace.filter((r) => r.dispatch)
assert.equal(rows.length, 6)
assert(rows.some((r) => r.dispatch.round > 1))
assert(rows.every((r) => r.selection.preference && r.planner.published))
result.trace = rows.map((r) => ({
  slot: r.slot,
  tick: r.tick,
  round: r.dispatch.round,
  selection: r.selection.preference,
}))
const b = startBattle(17, p)
const tape = recording(b)
while (b.tick < 135) {
  step(b)
  tape.save(b)
}
const save = archive(tape.seek(103))
assert.equal(save.version, 15)
assert.equal(save.api, coordinationCup.api)
assert.deepEqual(archive(restore(save).b), save)
const resume = restore(save).b
while (resume.tick < b.tick) step(resume)
assert.deepEqual(report(resume), report(b))
const view = await openObject(save)
assert.deepEqual(view.query('export').saved.tables, save.tables)
assert.equal(view.query('group', { rule: 511 }).columns.length, 0)
const wrong = { ...save, version: 14, api: plannerCup.api }
await assert.rejects(openObject(wrong), /协同|coordination/)
assert.throws(() => restore(wrong), /版本/)
const tamper = structuredClone(save)
tamper.tables[0].at(-1)[0]++
assert.throws(() => restore(tamper), /tables/)
const fake = { ...read('cup-v2.json'), ...plannerCup, entries: [p, 1] }
await assert.rejects(prepare(fake), /协同/)
await assert.rejects(
  pair(
    { ...fake, entries: [p, (await load('arena.js')).builtin[1]] },
    { i: 0, j: 1, field: 'standard', seed: 17 },
  ),
  /版本/,
)
result.resume = { save: digest(save), at135: digest(report(b)), static: view.query().analyzer }
console.log('PASS CLI, v15 continuation, static reader and downgrade rejection')
if (process.argv.includes('--quick')) process.exit(0)

const oldZip = 'Gale-Strategy-Kit-v28-CombatV2-r1.zip'
if (existsSync(oldZip)) {
  const ref = json('v28-checks/evidence.json').run
  assert.equal(sum(oldZip), ref.zip)
  const v28 = unpack(oldZip, file('v28'))
  const old = await moduleAt(v28, 'arena.js')
  const sim = await moduleAt(v28, 'sim.js')
  const replay = await moduleAt(v28, 'replay.js')
  const compiler = await moduleAt(v28, 'strategy/compiler.js')
  const { expandTactics } = await load('strategy/tactics.js')
  const { compile } = await load('strategy/compiler.js')
  const sentinel = expandTactics(read('strategy/sentinel.source.json'))
  const guard = await compile(sentinel)
  assert.deepEqual(guard.plan, (await compiler.compile(sentinel)).plan)
  assert.deepEqual(guard.info, await old.inspectPlan(guard.plan))
  const known = read('strategy/relays.json')
  const prev = sim.startBattle(17, known)
  while (prev.tick < 185) sim.step(prev)
  const legacy = replay.archive(prev)
  assert.equal(legacy.version, 14)
  assert.deepEqual(archive(restore(legacy).b), legacy)
  const before = await old.tournament({
    ...read('cup-v2.json'),
    ...plannerCup,
    entries: [known, 1],
  })
  assert.deepEqual(await tournament(before), before)
  assert.deepEqual((await tournament({ ...before.spec, ...currentCup })).rows, before.rows)
  assert.equal((await openObject(before)).query().info.format, plannerCup.format)
  result.previous = {
    engine: ref.env.engine,
    zip: ref.zip,
    v14: digest(legacy),
    hashes: before.rows[0].hashes,
  }
  console.log('PASS v28 package, same v8 ID and v14 file, cup/8 and current cup both directions')
} else console.warn('SKIP local v28 ZIP not present')

const batch = file('trial')
const first = one(
  'test',
  src,
  batch,
  '--against',
  '1',
  '--fields',
  'standard,mixed',
  '--seeds',
  '17',
  '--terrain',
  'slopes',
  '--stop-after',
  '1',
  '--jobs',
  '1',
)
assert.deepEqual(first.computed, [1])
assert.equal(first.remaining, 1)
const hash = sum(join(batch, 'pair-1.json'))
const done = one('resume', batch, '--jobs', '2')
assert.equal(done.reused, 1)
assert.deepEqual(done.computed, [2])
assert.equal(sum(join(batch, 'pair-1.json')), hash)
const { pairs } = json(join(batch, 'summary.json'))
const cup = json(join(batch, pairs[0].file))
assert.equal(cup.spec.format, currentCup.format)
assert.equal((await openObject(cup)).query().info.api, currentCup.api)
assert.deepEqual(cup.spec.entries[0], p)
const review = one('review', batch, '1', 'a:0,a:1', '--summary', '--swap')
assert.deepEqual(review.hashes, pairs[0].hashes[1])
result.pairs = pairs.map((r) => ({ field: r.field, seed: r.seed, hashes: r.hashes }))
console.log('PASS real self-test, resume, swap and traced replay')
const a = finish(startBattle(17, raw, cup.spec.entries[1], undefined, undefined, true))
const reverse = finish(startBattle(17, cup.spec.entries[1], raw, undefined, undefined, true))
mirror(a, reverse)
assert.equal(pairs[0].field, 'standard')
for (const [i, battle] of [a, reverse].entries()) {
  const state = report(battle)
  assert.deepEqual({ state: digest(state), events: digest(state.events) }, pairs[0].hashes[i])
  for (const beat of state.decisions) {
    const ids = beat.groups.flatMap((g) => g.ids)
    assert.equal(ids.length, new Set(ids).size)
  }
}
result.unoptimized = {
  tick: a.tick,
  beats: a.decisions.length,
  commands: digest(a.decisions),
  hashes: pairs[0].hashes,
}
console.log('PASS optimized vs raw, both directions, one order per member per beat')
writeFileSync(file('results.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
console.log(
  JSON.stringify({ dir, sha256: sum(file('results.json')), engine: env.engine, zip: result.zip }),
)
