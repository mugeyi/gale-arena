// Run against either the project or an independently extracted v30 ZIP.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { mkdirSync, readFileSync, existsSync } from 'node:fs'
import { loader, folder, hash, sha, read, record, extract } from './lab.mjs'
import { manifest, name } from '../kit-manifest.mjs'
import { openObject } from '../replay-analysis/index.js'
import { boundaries } from './bounds.mjs'

const kit = process.argv.includes('--kit')
const dir = folder(kit ? 'kit' : 'root')
console.log(dir)
const file = (f) => resolve(dir, f)
const cwd = kit ? file('package') : process.cwd()
if (kit) {
  mkdirSync(cwd)
  execFileSync('tar.exe', ['-xf', resolve(name), '-C', cwd], { windowsHide: true })
  assert.deepEqual(read(join(cwd, 'KIT-MANIFEST.json')), manifest)
}
const load = loader(cwd)
const cli = (...args) =>
  JSON.parse(
    execFileSync(process.execPath, ['strategy.js', ...args], {
      cwd,
      windowsHide: true,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' },
    }),
  )
const env = cli('doctor')
assert.equal(env.engine, manifest.engine)
const output = {
  env,
  zip: kit ? sha(readFileSync(name)) : null,
  boundaries: await boundaries(load),
}
console.log('PASS byte, table, loop, rules, 2048th choice, mixed columns and exact combined cost')
const { compile } = await load('strategy/compiler.js')
const { presets } = await load('orders.js')
const { currentCup, coordinationCup } = await load('combat-v2/version.js')
const { builtin, prepare, pair, tournament, replayMatch, inspectPlan } = await load('arena.js')
const { startBattle, step, report } = await load('sim.js')
const { archive, restore, recording } = await load('replay.js')
const plans = []
output.samples = []
for (const [kind, size] of [
  ['route', 128],
  ['match', 32],
  ['forecast', 1400],
]) {
  const src = file(kind + '.source.json'),
    out = file(kind + '.json')
  const generated = cli('sample', kind, src)
  assert.equal(generated.size, size)
  const built = cli('build', src, out)
  const check = cli('check', out)
  const plan = read(out)
  plans.push(plan)
  assert.deepEqual(generated.info, built.info)
  assert.equal(built.info.id, check.id)
  assert(check.cost > 1048576 && check.cost <= 2097152)
  const old = structuredClone(plan)
  delete old.planner.capacity
  await assert.rejects(inspectPlan(old), /预算/)
  const sample = cli('profile', src, '3')
  assert(sample.referenceMatched)
  assert.equal(sample.decisionStepMs.samples.length, 3)
  assert.equal(sample.meta.id, check.id)
  output.samples.push({
    kind,
    size,
    info: built.info,
    state: sample.state,
    bytes: sample.bytes,
    saveBytes: sample.saveBytes,
  })
}
const denied = file('denied.json')
assert.throws(() => cli('sample', 'match', denied, '64'))
assert(!existsSync(denied))
const original = hash(read(file('route.source.json')))
assert.throws(() => cli('sample', 'match', file('route.source.json')))
assert.equal(hash(read(file('route.source.json'))), original)
console.log('PASS editable sample generation, compiler, profile and over-budget rejection')

// One model exercises local lifetimes, skipped writes, saturation, math, break/continue,
// aliases, team-to-unit reads and publication. Aggregation and orders force fallback.
const { plan: probe } = await compile({
  name: '循环对照',
  source: 'gale-source/2',
  planner: {
    capacity: 'expanded',
    tables: [
      ['图', 50],
      ['通信', 50],
    ],
    coordination: ['通信'],
    team: [
      '@和 = 0;',
      'each @兵 in allies {',
      '  @和 = @和 + @兵.hp;',
      '  for @j in 4 {',
      '    if (@j == 1) { continue; }',
      '    图[@兵.slot] = 图[@兵.slot] + clamp(@兵.x,-2,2) + height(@兵.x,@兵.z) + pace(@兵.x,@兵.z,1,0);',
      '    if (@j == 2) { break; }',
      '  }',
      '}',
      'for @n in 2 { 图[-1] = 图[100]; @回退 = sum(enemies,it.hp); }',
    ],
    unit: [
      'for @i in 3 {',
      '  if (me.slot % 2 == 0) { @条件 = me.slot + 1; }',
      '  @单 = @条件 + @和 + @回退 + 图[me.slot];',
      '  u0 = (@单 + u0 + @i + 通信[me.slot]) % 213;',
      '  u1 = 1000000 * @单 + 1 / 0;',
      '}',
      'for @p in 1 { publish(通信,u0); orders(0,1); }',
    ],
  },
  rules: [
    { group: 'pike', mode: 'hold', at: [-10, 0] },
    { group: '*', mode: 'attack', score: '=@单 + it.hp' },
  ],
})
output.checks = []
for (const [field, counts] of Object.entries(presets))
  for (const slopes of [false, true]) {
    const plan = plans[output.checks.length % 3]
    const start = () => startBattle(17, probe, plan, counts, counts, slopes)
    const fast = start(),
      reference = start()
    const seen = new Map([
      [0, { id: 0 }],
      [50, { id: 50 }],
    ])
    while (fast.tick < 21) {
      step(fast)
      step(reference, seen)
    }
    assert.deepEqual(archive(fast), archive(reference))
    assert(fast.tables[0][1].some((x) => x !== 0))
    output.checks.push({ field, slopes, state: hash(report(fast)) })
  }
assert.equal(output.checks.length, 12)
console.log('PASS reference and fast execution for all twelve openings')
const p = plans[0],
  b = startBattle(17, p, plans[1])
const tape = recording(b)
while (b.tick < 135) {
  step(b)
  tape.save(b)
}
const save = archive(tape.seek(103))
assert.equal(save.version, 16)
// V16 retains its original wire contract even when the current cup advances.
assert.equal(save.api, 'gale-plan/10')
const resume = restore(save).b
assert.deepEqual(archive(resume), save)
while (resume.tick < b.tick) step(resume)
assert.deepEqual(archive(resume), archive(b))
const view = await openObject(save)
assert.deepEqual(view.query('export').saved.tables, save.tables)
const wrong = { ...save, version: 15, api: coordinationCup.api }
await assert.rejects(openObject(wrong), /capacity|扩容/)
assert.throws(() => restore(wrong), /版本/)
const tamper = structuredClone(save)
tamper.tables[0][0][0]++
assert.throws(() => restore(tamper), /tables/)
const fake = { ...read(join(cwd, 'cup-v2.json')), ...coordinationCup, entries: [p, 1] }
await assert.rejects(prepare(fake), /扩容/)
await assert.rejects(
  pair({ ...fake, entries: [p, builtin[1]] }, { i: 0, j: 1, field: 'standard', seed: 17 }),
  /版本/,
)
output.resume = { v16: hash(save), at135: hash(archive(resume)), static: view.query().analyzer }
console.log('PASS v16 seek, resume, tamper detection and downgrade rejection')
const previous = file('v29')
output.previous = extract(previous)
const prior = loader(previous)
const sim = await prior('sim.js'),
  replay = await prior('replay.js')
const oldSource = read(join(previous, 'strategy/coordination.source.json'))
const old = await (await prior('strategy/compiler.js')).compile(oldSource)
assert.deepEqual((await compile(oldSource)).plan, old.plan)
assert.deepEqual(await inspectPlan(old.plan), old.info)
const before = sim.startBattle(17, old.plan)
while (before.tick < 135) sim.step(before)
const legacy = replay.archive(before)
assert.equal(legacy.version, 15)
assert.deepEqual(archive(restore(legacy).b), legacy)
output.previous.v15 = hash(legacy)
console.log('PASS untouched v29 ZIP, ID and v15 restoration')
const spec = read(join(cwd, 'cup-v2.json'))
const referenceCup = await (
  await prior('arena.js')
).tournament({ ...spec, ...coordinationCup, entries: [old.plan, 1] })
assert.deepEqual(await tournament(referenceCup), referenceCup)
output.previous.hashes = referenceCup.rows[0].hashes
const cup = await tournament({ ...spec, entries: [p, 1], slopes: true })
assert.equal((await openObject(cup)).query().info.api, currentCup.api)
for (const swap of [false, true]) {
  const file16 = await replayMatch(cup, 0, swap)
  assert.equal(file16.version, 16)
  assert.deepEqual(archive(restore(file16).b), file16)
}
output.pair = cup.rows[0].hashes
console.log('PASS v29 cup recomputation and v30 two-way terminal replay')
record(file('results.json'), output)
console.log(JSON.stringify({ dir, engine: env.engine, zip: output.zip }))
