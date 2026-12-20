import assert from 'node:assert/strict'
import { baseline, unrolled, attack } from './fixtures.mjs'
import { read, engine, hash } from '../combat-acceptance/evidence.mjs'
import { sources } from '../source-inputs.js'
import { compile } from '../strategy/compiler.js'
import { diagnose } from '../strategy/diagnose.js'
import {
  inspectPlan,
  parsePlan,
  builtin,
  prepare,
  pair,
  mirror,
  tournament,
  replayMatch,
} from '../arena.js'
import { previousCup, capacityCup, tacticalCup, plannerCup, currentCup } from '../combat-v2/version.js'
import { startBattle, step, report, observe } from '../sim.js'
import { archive, restore, recording } from '../replay.js'
import { openObject } from '../replay-analysis/index.js'

const meta = {
  engine: engine(),
  node: process.version,
  platform: process.platform,
  arch: process.arch,
  ...currentCup,
  tools: hash(sources(['strategy.js', 'p3-checks/test.mjs'])),
}
const plan = (planner = {}, rules = [attack]) => ({ name: '校验', planner, rules })
const team = (...lines) => plan({ team: lines })
const source = read('strategy/search.source.json')
const compiled = await compile(source)
const search = read('p3-checks/search.json')
assert.deepEqual(search, compiled.plan)
const controls = await baseline(inspectPlan)
assert.deepEqual(controls, read('p3-checks/baseline.json').controls)
assert.equal((await inspectPlan({ ...unrolled(16), planner: {} })).budget, 1048576)
function tree(n) {
  return n === 1 ? 1 : ['+', tree((n - 1) / 2), tree((n - 1) / 2)]
}
function nest(depth, expr = 1) {
  return depth ? nest(depth - 1, ['abs', expr]) : expr
}
function blocks(n) {
  return n ? [['if', 1, blocks(n - 1)]] : []
}

async function boundaries() {
  const tail = ['set', '@end', ['+', 1, 2]]
  const count = team(
    [
      'for',
      '@i',
      8192,
      [
        [
          'set',
          '@x',
          ['+', tree(63), ['+', tree(31), ['+', tree(15), ['+', tree(7), ['+', tree(3), 1]]]]],
        ],
      ],
    ],
    ['for', '@j', 2362, [['set', '@x', 1]]],
    tail,
  )
  const bill = await diagnose(count)
  assert.equal(bill.cost, 1048576)
  assert(bill.accepted)
  const run = startBattle(5, count)
  const timings = []
  for (let i = 0; i < 3; i++) {
    const trace = { id: 0 }
    const t = performance.now()
    step(run, trace)
    timings.push(performance.now() - t)
    assert.equal(trace.planner.team['@end'], 3)
    while (run.tick % 10) step(run)
  }
  tail[2] = ['abs', tail[2]]
  const denied = await diagnose(count)
  assert.deepEqual(
    [denied.accepted, denied.cost, denied.firstOver],
    [false, 1048577, 'planner.team[2]'],
  )
  const branch = await inspectPlan(team(['if', 0, [['set', '@a', ['abs', 1]]], [['set', '@a', 1]]]))
  assert.equal(branch.cost, 1105)
  const short = Buffer.from(JSON.stringify(search))
  const bytes = Buffer.concat([short, Buffer.alloc(524288 - short.length, 32)])
  assert.equal((await inspectPlan(parsePlan(bytes))).id, compiled.info.id)
  assert.throws(() => parsePlan(Buffer.concat([bytes, Buffer.from(' ')])), /512 KiB/)
  const top = plan({ tables: [['a', 8192]], team: blocks(16) }, [
    ...Array.from({ length: 511 }, () => ({ ...attack, quota: 0 })),
    { ...attack, if: nest(48) },
  ])
  top.program = Array.from({ length: 512 }, () => ['m0', 0])
  top.unitProgram = Array.from({ length: 256 }, () => ['u0', 0])
  await inspectPlan(top)
  const b = startBattle(17, top)
  step(b)
  assert.equal(b.units[0].cmd.column, 1023)
  const indexed = await openObject(archive(b))
  assert.equal(indexed.query('group', { rule: 511, column: 1023 }).columns.length, 1)
  assert.deepEqual(archive(restore(archive(b)).b), archive(b))
  for (const p of [
    { ...top, rules: [...top.rules, attack] },
    { ...top, program: [...top.program, ['m0', 1]] },
    { ...top, unitProgram: [...top.unitProgram, ['u0', 1]] },
    team(['set', '@y', nest(49)]),
    plan({ team: blocks(17) }),
    plan({
      tables: [
        ['a', 8192],
        ['b', 1],
      ],
    }),
  ])
    await assert.rejects(inspectPlan(p))
  return {
    max: bill.cost,
    refused: denied.cost,
    branch: branch.cost,
    bytes: bytes.length,
    column: 1023,
    cells: b.tables[0][0].length,
    decisionMs: timings,
  }
}

async function rejection() {
  const invalid = [
    plan(null),
    plan([]),
    plan({ callback: 'bad' }),
    plan({ tables: null }),
    plan({ tables: [['a', []]] }),
    plan({
      tables: [
        ['a', 1],
        ['a', 2],
      ],
    }),
    plan({ tables: [['a', [null]]] }),
    plan({ tables: [['a', 1.5]] }),
    team(['break']),
    team(['continue']),
    team(['set', 'u0', 1]),
    team(['set', '@x', 'me.slot']),
    team(['order', 0]),
    team(['put', 'unknown', 1, 1]),
    team(['for', '@k', 8193, []]),
    team(['for', '@k', 'time', []]),
    team(['each', '@e', 'mounts', []]),
    team(['for', '@i', 3, [['set', '@i', 1]]]),
    team(['if', 1, [], [['unknown']]]),
    team(['each', '@e', 'enemies', []], ['set', '@x', '@e.hp']),
    team(['set', '@x', '@missing']),
    team(['set', '@x', ['get', 'unknown', 1]]),
    plan({ unit: [['order', 2]] }),
    plan({ unit: [['order', 0.5]] }),
    plan({ unit: [['set', 'm0', 1]] }),
    plan({ unit: [['set', 'u16', 1]] }),
    plan({ tables: [['a', 1]], unit: [['put', 'a', 0, 1]] }),
    plan({ unit: [['set', '@x', 2]] }, [{ ...attack, quota: '@x' }]),
    plan({ team: [['set', '@x', 0]], unit: [['set', '@x', 1]] }),
    plan({ unit: [['set', '@y', 'it.slot']] }),
    ...['id', 'cmd', 'transit', 'ready', 'u0', 'memory', 'constructor', '__proto__', 'x.z'].flatMap(
      (field) =>
        ['enemies', 'allies'].map((side) =>
          team(['each', '@e', side, [['set', '@x', '@e.' + field]]]),
        ),
    ),
  ]
  for (const p of invalid) await assert.rejects(inspectPlan(p), Error, JSON.stringify(p))
  for (const expr of ['me.slot', '@x', ['get', 'x', 0], ['floor', 1]])
    await assert.rejects(inspectPlan({ name: '旧版', rules: [{ ...attack, if: expr }] }))
  const badSources = [
    '@x = 1',
    'each @e in enemies {',
    '@x = 3 ** 2;',
    'while (1) { break; }',
    '@x = missing(1);',
    '@x = @foe.cmd;',
    '@x = $未定义;',
    '@i = 1; for @i in 3 {}',
  ]
  for (const text of badSources)
    await assert.rejects(compile({ ...source, planner: { team: text } }))
  await assert.rejects(compile({ ...source, planner: { team: ['@a = 1;', '@b = ;'] } }), /第 2 行/)
  return { invalid: invalid.length, oldOnly: 4, syntax: badSources.length + 1 }
}

const limits = await boundaries(),
  refused = await rejection()

async function runtime() {
  const src = {
    source: 'gale-source/2',
    name: '调度',
    program: [
      ['加成', 2],
      ['余数', 3],
    ],
    planner: {
      tables: [
        ['计数', 50],
        ['常量', [2.5, 9]],
      ],
      team: [
        '@a = 0;',
        'for @i in 10 {',
        '  if (@i == 1) { continue; }',
        '  if (@i >= 4) { break; }',
        '  @a = @a + @i;',
        '}',
        '@b = round(常量[0]) + $加成 * $余数 + 5 % 2;',
        '@c = ceil(.2) + sqrt(9) - floor(3.2);',
        '@d = if(@c != 0 && !0 || 0, @a, 0);',
        'each @兵 in allies { 计数[@兵.slot] = 计数[@兵.slot] + @兵.slot + 1; }',
        '常量[-1] = 10; 常量[2] = 11;',
        '@越界 = 常量[-1] + 常量[2];',
      ],
      unit: [
        'u1 = u1 + 1;',
        '@local = 计数[me.slot] + u1 + @a;',
        'if (me.role == 5) { order(-1); } else { order(ref(前出)); }',
      ],
    },
    rules: [
      attack,
      {
        ...attack,
        group: 'guard',
        label: '前出',
        quota: 1,
        priority: '=@local',
        range: '=@local',
        assign: '甲',
      },
    ],
  }
  const built = await compile(src)
  assert.notEqual(built.variables.$加成, built.variables.$余数)
  const info = await diagnose(built.plan)
  assert.deepEqual(info.shadowed, [])
  const b = startBattle(19, built.plan, built.plan, [3, 1, 0, 0, 0], [1, 0, 0, 0, 0])
  const t = { id: 2 }
  step(b, t)
  assert.deepEqual(t.planner.team, { '@a': 5, '@b': 10, '@c': 1, '@d': 5, '@越界': 0 })
  assert.deepEqual([t.planner.order, t.winner, t.issued.range, t.planner.outOfBounds], [1, 1, 9, 2])
  assert.deepEqual(
    b.units.slice(0, 5).map((u) => u.cmd?.group ?? null),
    [null, null, 1, null, null],
  )
  assert.deepEqual(b.tables[0][1], [2.5, 9])
  assert.deepEqual(b.tables[1][0].slice(0, 4), [1, 2, 0, 0])
  assert.equal(b.tactics[0][0][2].tag, '甲')
  assert.equal(b.tactics[0][0][0].tag, '')
  assert.equal(b.tactics[0][0][1].memory[1], 1)
  b.units[0].hp = 0
  while (b.tick < 10) step(b)
  const again = { id: 2 }
  step(b, again)
  assert.deepEqual(b.tables[0][0].slice(0, 5), [1, 4, 6, 8, 10])
  assert.equal(again.planner.unit['@local'], 13)
  assert.equal(b.tactics[0][0][2].memory[1], 2)
  assert.equal(b.tactics[0][0][0].memory[1], 1)
  const noOrder = plan(
    {
      unit: [
        [
          'if',
          ['=', 'me.slot', 1],
          [
            ['order', 0],
            ['order', 1],
          ],
        ],
      ],
    },
    [attack, { ...attack, mode: 'kite' }],
  )
  const defaults = startBattle(17, noOrder)
  step(defaults)
  assert.deepEqual(
    defaults.units.slice(0, 2).map((x) => x.cmd.mode),
    ['attack', 'kite'],
  )
  const single = plan({ team: [['set', '@x', 1]] }, [{ ...attack, if: '@x' }])
  const diff = structuredClone(single)
  diff.planner.team[0][2] = 2
  assert.notEqual((await inspectPlan(single)).id, (await inspectPlan(diff)).id)
  assert.equal(
    (await inspectPlan({ planner: single.planner, rules: single.rules, name: '名' })).id,
    (await inspectPlan(single)).id,
  )
  const testGet = await compile({
    source: 'gale-source/2',
    name: '取值',
    planner: { tables: [['新值', 1]], team: '新值[0] = 1;' },
    rules: [attack, attack].map((r) => ({ ...r, if: '=新值[0] > 0' })),
  })
  assert.deepEqual(testGet.shared, [])
  const c = startBattle(17, testGet.plan)
  step(c)
  assert.equal(c.units[0].cmd.group, 0)
  return {
    loops: t.planner.team,
    order: t.planner.order,
    slotsAfterLoss: b.tables[0][0].slice(0, 5),
    unrelated: b.tables[1][0].slice(0, 4),
  }
}

async function records() {
  const b = startBattle(17, search, builtin[1])
  const tape = recording(b)
  const checkpoints = []
  let stop
  while (b.tick <= 240) {
    const t = b.tick
    const trace = { id: t === 120 ? 27 : 0 }
    const roster = observe(
      b.units.filter((u) => u.hp > 0),
      0,
      true,
      t,
      b.mounts,
    )
    const old = b.tables[0][0].slice()
    step(b, trace)
    tape.save(b)
    if (t === 104) stop = archive(b)
    if (t % 10 !== 0) continue
    // Independent calculation from positions only. Check all 256 cells,
    // plus the cap and early exit of the nested public roster scan.
    const [allies, enemies] = roster
    const round = (x) => Math.round(x * 1e5) / 1e5
    const count = (a, x, z, r) => a.filter((u) => (u.x - x) ** 2 + (u.z - z) ** 2 <= r * r).length
    const lord = allies.find((u) => u.role === 5)
    let best = -Infinity,
      point
    for (let i = 0; i < 256; i++) {
      const x = (i % 16) * 3 - 27,
        z = Math.floor(i / 16) * 3 - 22.5
      const heat = round(round(0.65 * old[i]) + round(0.35 * count(enemies, x, z, 9)))
      assert.equal(b.tables[0][0][i], heat)
      if (x > round(lord.x + 38)) continue
      const score = round(
        round(round(0.4 * x - 0.2 * Math.abs(z)) + Math.min(count(allies, x, z, 12), 6)) -
          round(1.4 * heat),
      )
      if (score > best) {
        best = score
        point = i
      }
    }
    assert.equal(trace.planner.team['@选点'], point)
    for (const e of enemies) {
      const nearby = allies.filter(
        (a) => round(Math.hypot(round(e.x - a.x), round(e.z - a.z))) < 20,
      ).length
      assert.equal(b.tables[0][1][b.units[e.id].idx], Math.min(6, nearby))
    }
    if (t % 120 === 0)
      checkpoints.push({
        tick: t,
        id: trace.id,
        point,
        order: trace.planner.order,
        group: trace.issued.group,
        writes: trace.planner.writes,
      })
  }
  assert.deepEqual(
    checkpoints.map((t) => t.point),
    [116, 152, 122],
  )
  assert.deepEqual(
    checkpoints.map((t) => t.order),
    [4, 2, 0],
  )
  assert.deepEqual(archive(tape.seek(105)), stop)
  assert.equal(stop.version, 14)
  assert.equal(stop.api, plannerCup.api)
  const rebuilt = restore(stop).b
  while (rebuilt.tick < b.tick) step(rebuilt)
  assert.deepEqual(report(rebuilt), report(b))
  const saved = await openObject(stop)
  assert.equal(saved.query().info.players[0].id, compiled.info.id)
  assert.deepEqual(saved.query('export').saved.tables, stop.tables)
  const tamper = structuredClone(stop)
  tamper.tables[0][0][1]++
  assert.throws(() => restore(tamper), /tables/)
  tamper.tables[0][0].pop()
  await assert.rejects(openObject(tamper), /tables/)
  const forged = { ...stop, version: 13, api: tacticalCup.api }
  assert.throws(() => restore(forged), /版本/)
  delete forged.tables
  assert.throws(() => restore(forged), /版本/)
  await assert.rejects(openObject(forged), /planner/)
  const spec = {
    ...currentCup,
    entries: [search, builtin[1]],
    seeds: [17],
    slopes: true,
    fields: ['standard'],
  }
  for (const old of [previousCup, capacityCup, tacticalCup]) {
    await assert.rejects(prepare({ ...spec, ...old }), /gale-plan/)
    await assert.rejects(
      pair({ ...spec, ...old }, { field: 'standard', seed: 17, i: 0, j: 1 }),
      /版本/,
    )
  }
  const cup = await tournament(spec)
  assert.deepEqual(await tournament(cup), cup)
  assert.equal((await openObject(cup)).query().info.players[0].id, compiled.info.id)
  const files = await Promise.all([false, true].map((swap) => replayMatch(cup, 0, swap)))
  const [left, right] = files.map((file) => restore(file).b)
  mirror(left, right)
  right.tables[1][0][0]++
  assert.throws(() => mirror(left, right), /策略数组/)
  return {
    checkpoints,
    versions: files.map((f) => f.version),
    checkpoint: hash(stop),
    continued: hash(report(rebuilt)),
    cup: hash(cup),
    files: files.map(hash),
    result: files[0].result,
  }
}
const behavior = await runtime(),
  games = await records()
console.log(
  JSON.stringify(
    { meta, compiled: compiled.info, controls, limits, refused, behavior, games },
    null,
    2,
  ),
)
