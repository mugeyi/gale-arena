import assert from 'node:assert/strict'
import { inspectPlan, prepare, builtin, pair, tournament, replayMatch, mirror } from '../arena.js'
import { currentCup, tacticalCup, capacityCup, previousCup } from '../combat-v2/version.js'
import { startBattle, step, report, observe } from '../sim.js'
import { archive, restore, recording } from '../replay.js'
import { openObject } from '../replay-analysis/index.js'
import { compile } from '../strategy/compiler.js'
import { diagnose } from '../strategy/diagnose.js'
import { decide } from '../orders.js'
import { engine, hash, read } from '../combat-acceptance/evidence.mjs'
import { sources } from '../source-inputs.js'
import { probe } from './fixtures.mjs'

const meta = {
  engine: engine(),
  node: process.version,
  platform: process.platform,
  arch: process.arch,
  ...currentCup,
  tools: hash(sources(['strategy.js', 'p2-checks/test.mjs'])),
}
const attack = { group: '*', mode: 'attack' }
const plan = (fields = {}, extras = {}) => ({
  name: '检查',
  rules: [{ ...attack, ...fields }],
  ...extras,
})
const source = read('strategy/relief.source.json')
const built = await compile(source)
const relief = read('p2-checks/relief.json')
assert.deepEqual(built.plan, relief)
const old = read('p2-checks/baseline.json')
const control = probe(decide, false),
  changed = probe(decide, true)
assert.deepEqual(control, { wings: old.wings, targets: old.targets })
for (const [initial, interruption, a, b] of changed.wings) {
  assert.deepEqual(interruption, [])
  assert.deepEqual(a, initial)
  assert.deepEqual(b, initial)
}
assert.deepEqual(changed.targets, [4, 5, 6])

async function admission() {
  const writes = (n) => Array.from({ length: n }, () => ['u15', ['+', 'u15', 1]])
  const max = await diagnose(plan({ if: 'u15' }, { unitProgram: writes(64) }))
  assert(max.accepted && max.tactical && !max.v5)
  assert.deepEqual(max.unitMemory.carry, ['u15'])
  assert.equal(max.cost, 1100 + 64 * 150 + 50)
  const over = plan(
    {},
    {
      unitProgram: Array.from({ length: 64 }, () => [
        'u0',
        ['sum', 'enemies', ['+', 'it.hp', 'it.x']],
      ]),
    },
  )
  const denied = await diagnose(over)
  assert(!denied.accepted && denied.cost > max.budget)
  assert.match(denied.firstOver, /unitProgram/)
  const invalid = [
    plan({}, { unitProgram: writes(65) }),
    plan({}, { unitProgram: [] }),
    plan({}, { unitProgram: [['u16', 1]] }),
    plan({}, { unitProgram: [['m0', 1]] }),
    plan({}, { program: [['m0', 'u0']] }),
    plan({ if: 'u16' }),
    plan({ if: 'it.claims' }),
    plan({ if: ['sum', 'enemies', 'it.claims'] }),
    plan({ if: ['sum', 'allies', 'it.u0'] }),
    plan({ score: ['countIn', 'enemies', 0, 0, 1] }),
    plan({ if: ['countIn', 'allies', 'it.x', 0, 1] }),
    plan({ if: ['countIn', 'both', 0, 0, 1] }),
    plan({ if: ['signal', '甲', 'transit'] }),
    plan({ if: ['signal', '甲', 'engaged'] }),
    plan({ if: ['signal', '甲', 'u16'] }),
    plan({ if: ['signal', '', 'size'] }),
    plan({ member: 'a.b' }),
    plan({ assign: '阵'.repeat(33) }),
    plan({ assign: false }),
    plan({ targetLimit: 0 }),
    plan({ targetLimit: 2.5 }),
    plan({ cols: 'me.hp' }),
    plan({ gap: 'u1' }),
    plan({ leash: 42 }),
    plan({ cols: 2.5 }),
    plan({ ignore: ['member', '?'] }),
    plan({ range: 'it.hp' }),
    plan({ quota: ['member', '甲'] }),
  ]
  for (const bad of invalid) await assert.rejects(inspectPlan(bad), Error, JSON.stringify(bad))
  const flagged = await diagnose(
    plan({ member: '甲', if: 'u3' }, { rules: [{ ...attack, member: '甲', if: 'u3' }, attack] }),
  )
  assert.deepEqual(flagged.unitMemory.unwritten, ['u3'])
  assert.deepEqual(flagged.shadowed, [])
  const cost = await diagnose(
    plan(
      {},
      {
        rules: Array.from({ length: 10 }, () => ({
          ...attack,
          score: 'it.claims',
          targetLimit: 1,
        })),
      },
    ),
  )
  assert.equal(cost.cost, 1100 + 10 * 50 + 50 * 50 * 2)
  assert.equal(
    cost.items.reduce((n, x) => n + (x.charged ?? 0), 0),
    50,
  )
  const edited = structuredClone(relief)
  edited.unitProgram[0][1] = 0
  assert.notEqual((await inspectPlan(edited)).id, built.info.id)
  const src = {
    source: 'gale-source/1',
    name: '依赖',
    program: [
      ['甲', 3],
      ['乙', 5],
    ],
    unitProgram: [
      ['u0', '$甲'],
      ['u1', '$乙'],
    ],
    rules: [0, 1].map(() => ({ ...attack, if: ['>', 'u1', 'u0'], range: '$甲', cols: '$乙' })),
  }
  const compiled = await compile(src)
  assert.equal(compiled.shared.length, 0)
  assert.notEqual(compiled.variables.$甲, compiled.variables.$乙)
  await assert.rejects(compile({ ...src, unitProgram: [['u0', '$丙']] }), /没有赋值/)
  return {
    maxAssignments: max.unitAssignments,
    maxCost: max.cost,
    invalid: invalid.length,
    over: denied.cost,
    firstOver: denied.firstOver,
    tenScores: cost.cost,
  }
}

function memory() {
  const p = plan(
    { assign: '队' },
    {
      program: [
        ['m0', ['signal', '队', 'u0']],
        ['m1', ['signal', '队', 'size']],
        ['m2', ['countIn', 'allies', 'lord.x', 'lord.z', 0]],
        ['m3', ['signal', '队', 'cx']],
        ['m4', ['signal', '队', 'hp']],
        ['m5', ['countIn', 'enemies', 'enemy.x', 'enemy.z', -1]],
      ],
      unitProgram: [
        ['u0', ['+', 'u0', ['+', 'me.index', 1]]],
        ['u1', ['+', 'u0', 'm1']],
      ],
    },
  )
  const other = structuredClone(p)
  other.unitProgram = [['u0', 99]]
  const b = startBattle(17, p, other, [3, 0, 0, 0, 0], [1, 0, 0, 0, 0])
  step(b)
  assert.deepEqual(b.memory[0].slice(0, 6), [0, 0, 1, 0, 0, 0])
  assert.equal(b.tactics[0][0][2].memory[1], 3)
  b.units[0].hp = 0
  while (b.tick < 10) step(b)
  const cx = b.units.slice(1, 4).reduce((n, u) => n + u.x, 0) / 3
  const trace = { id: 2 }
  step(b, trace)
  assert.deepEqual(b.memory[0].slice(0, 6), [6, 3, 1, Math.round(cx * 1e5) / 1e5, 366, 0])
  assert.equal(b.memory[1][0], 198)
  assert.equal(b.tactics[0][0][0].memory[0], 1)
  assert.deepEqual(trace.personalBefore.memory.slice(0, 2), [3, 3])
  assert.deepEqual(trace.personalAfter.memory.slice(0, 2), [6, 9])
  assert.equal(trace.signals.队.u0, 6)
  const view = observe(b.units, 1, true, b.tick, b.mounts)
  assert(!view.flat().some((u) => 'memory' in u || 'tag' in u || 'tactics' in u))
  return {
    survivors: b.memory[0][1],
    sums: b.memory.map((x) => x[0]),
    member: trace.personalAfter.memory.slice(0, 2),
  }
}

function dynamic() {
  const p = plan({
    mode: 'move',
    at: [0, 0],
    cols: ['+', 1, 0.9],
    gap: ['+', 3, 5],
    range: ['-', 0, 99],
    ignore: ['+', 99, 1],
    leash: ['+', 30, 11],
    targetLimit: ['-', 0, 1],
  })
  const b = startBattle(17, p, builtin[1], [2, 0, 0, 2, 0], [1, 0, 0, 0, 0])
  const t = { id: 0 }
  step(b, t)
  // Two lancers and the mounted commander form three rows before the foot column.
  assert.deepEqual(t.layout, { cols: 1, gap: 5, trail: 2.05 + 2 * 5, targetLimit: 1 })
  assert.deepEqual([t.issued.range, t.issued.ignore, t.issued.leash], [1, 60, 40])
  const mixed = plan(
    {},
    {
      rules: [
        { ...attack, group: 'guard', score: 'it.hp', target: 'rider', targetLimit: 1 },
        { ...attack, group: 'bow', score: ['+', 'it.hp', 'it.claims'], targetLimit: 1 },
        { ...attack, group: 'lord', score: 'it.hp' },
      ],
    },
  )
  const x = startBattle(17, mixed, builtin[0], [2, 0, 3, 0, 0], [1, 0, 0, 0, 0])
  const row = { id: 2 }
  step(x, row)
  const targets = x.units.slice(0, 6).map((u) => u.cmd.target)
  assert.deepEqual(targets, [6, 7, 6, 7, 6, 6])
  assert.deepEqual(
    row.pool.map((e) => [e.claims, e.tier, e.score]),
    [
      [1, 1, 111],
      [1, 1, 147],
    ],
  )
  while (x.tick < 10) step(x)
  const reset = { id: 0 }
  step(x, reset)
  assert.equal(reset.preferred, 0)
  assert(reset.pool.every((e) => e.claims === 0))
  return { mixed: t.layout, targets, acrossGroups: row.pool }
}

const admissionChecks = await admission(),
  memoryChecks = memory(),
  dynamics = dynamic()

async function replay() {
  const b = startBattle(17, relief, builtin[1]),
    tape = recording(b)
  const phase = +built.variables.$阶段.slice(1)
  const stages = []
  let stop
  while (b.tick < 310) {
    const trace = { id: 0 }
    step(b, trace)
    tape.save(b)
    if (b.tick === 105) stop = archive(b)
    if (trace.layout && stages.at(-1)?.phase !== b.memory[0][phase]) {
      stages.push({
        tick: b.tick - 1,
        phase: b.memory[0][phase],
        signal: trace.signals.前哨?.u0 ?? 0,
        cols: trace.layout.cols,
      })
    }
  }
  assert.deepEqual(
    stages.map((x) => x.phase),
    [0, 1, 2],
  )
  assert.equal(stages[1].signal, 4)
  assert(stages[1].tick < 160)
  assert.deepEqual(
    stages.slice(0, 2).map((x) => x.cols),
    [7, 11],
  )
  assert(b.tactics[0][0].every((row) => !row.tag))
  assert.deepEqual(archive(tape.seek(105)), stop)
  assert.equal(stop.version, 13)
  assert.equal(stop.api, tacticalCup.api)
  assert.equal(stop.tactics[1], null)
  const { b: continued } = restore(stop)
  while (continued.tick < b.tick) step(continued)
  assert.deepEqual(report(continued), report(b))
  const staticFile = await openObject(stop)
  assert.equal(staticFile.query().info.players[0].id, built.info.id)
  assert.deepEqual(staticFile.query('export').saved.tactics, stop.tactics)
  const tamper = structuredClone(stop)
  tamper.tactics[0][0][9].tag = ''
  assert.throws(() => restore(tamper), /tactics/)
  tamper.tactics[0][0][9].memory.pop()
  await assert.rejects(openObject(tamper), /tactics/)
  const downgraded = { ...stop, version: 12, api: capacityCup.api }
  assert.throws(() => restore(downgraded), /版本/)
  delete downgraded.tactics
  assert.throws(() => restore(downgraded), /版本/)
  await assert.rejects(openObject(downgraded), /unitProgram/)
  const v11 = archive(startBattle(17)),
    v12 = archive(startBattle(17, read('strategy-checks/flank.json')))
  for (const file of [v11, v12]) {
    assert.deepEqual(archive(restore(file).b), file)
    assert.throws(() => restore({ ...file, tactics: stop.tactics }), /版本/)
  }
  const versions = [v11.version, v12.version, stop.version]
  assert.deepEqual(versions, [11, 12, 13])
  const spec = {
    ...currentCup,
    entries: [relief, builtin[1]],
    seeds: [17],
    slopes: true,
    fields: ['standard'],
  }
  for (const version of [previousCup, capacityCup]) {
    const old = { ...spec, ...version }
    await assert.rejects(prepare(old), /gale-plan/)
    await assert.rejects(pair(old, { field: 'standard', seed: 17, i: 0, j: 1 }), /版本/)
    await prepare({ ...old, entries: [0, 1] })
  }
  await assert.rejects(prepare({ ...spec, api: capacityCup.api }), /版本/)
  const cup = await tournament(spec)
  assert.deepEqual(await tournament(cup), cup)
  assert.equal((await openObject(cup)).query().info.players[0].id, built.info.id)
  const file = await replayMatch(cup, 0, true)
  assert.equal(file.version, 13)
  const a = restore(file).b
  const other = restore(await replayMatch(cup, 0, false)).b
  mirror(a, other)
  other.tactics[0][0][0].memory[15]++
  assert.throws(() => mirror(a, other), /战术状态/)
  return {
    stages,
    versions,
    checkpoint: hash(stop),
    continued: hash(report(b)),
    cup: hash(cup),
    swap: hash(file),
    result: file.result,
  }
}
const records = await replay()
console.log(
  JSON.stringify(
    {
      meta,
      control,
      changed,
      compiled: built.info,
      admission: admissionChecks,
      memory: memoryChecks,
      dynamics,
      records,
    },
    null,
    2,
  ),
)
