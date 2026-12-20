// Fixed, public development fixtures. No writes to strategies or reference files.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import {
  currentCup,
  inspectPlan,
  builtin,
  parsePlan,
  prepare,
  tournament,
  replayMatch,
  mirror,
} from '../arena.js'
import { previousCup } from '../combat-v2/version.js'
import { compile } from '../strategy/compiler.js'
import { diagnose } from '../strategy/diagnose.js'
import { startBattle, step, report, observe } from '../sim.js'
import { archive, restore } from '../replay.js'
import { openObject } from '../replay-analysis/index.js'
import { decide } from '../orders.js'
import { engine, hash, read } from '../combat-acceptance/evidence.mjs'
import { sources } from '../source-inputs.js'
const meta = {
  engine: engine(),
  tools: hash(sources(['strategy.js', 'strategy-checks/test.mjs'])),
  node: process.version,
  platform: process.platform,
  arch: process.arch,
  ...currentCup,
}
const attack = { group: '*', mode: 'attack' }
const plan = (rules = [attack], program = []) => ({ name: '校验', rules, program })
const list = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
const writes = (n) => list(n, () => ['m63', 1])
const nested = (n) => (n ? ['abs', nested(n - 1)] : 1)
function tree(n) {
  if (n === 1) return 1
  if (n % 2 === 0) return ['abs', tree(n - 1)]
  return ['+', tree((n - 1) / 2), tree((n - 1) / 2)]
}

async function boundaries() {
  const pad = Buffer.from(JSON.stringify(plan()))
  const valid = Buffer.concat([pad, Buffer.alloc(131072 - pad.length, 32)])
  await inspectPlan(parsePlan(valid))
  assert.throws(() => parsePlan(Buffer.concat([valid, Buffer.from(' ')])), /128 KiB/)
  assert.throws(() => parsePlan(Buffer.from([255])))
  await inspectPlan(
    plan(
      list(128, () => attack),
      writes(128),
    ),
  )
  await assert.rejects(inspectPlan(plan(list(129, () => attack))), /rules/)
  await assert.rejects(inspectPlan(plan([attack], writes(129))), /128 次/)
  await assert.rejects(inspectPlan(plan([attack], [['m64', 1]])), /m63/)
  await assert.rejects(inspectPlan(plan([{ ...attack, if: 'm64' }])), /不支持/)
  await inspectPlan(plan([attack], [['m0', nested(32)]]))
  await assert.rejects(inspectPlan(plan([attack], [['m0', nested(33)]])), /32 层/)
  const edge = plan([{ ...attack, score: tree(100), if: tree(242) }], writes(44))
  assert.equal((await inspectPlan(edge)).cost, 262144)
  edge.program.push(['m0', 1])
  const exceeded = await diagnose(edge)
  assert.equal(exceeded.accepted, false)
  assert.equal(exceeded.cost, 262145)
  assert(exceeded.firstOver)
  const score = ['pace', 'me.x', 'me.z', 'it.x', 'it.z']
  const withQuota = (quota, group = '*') => ({ ...attack, group, score, quota })
  const one = (await inspectPlan(plan([withQuota(1)]))).cost
  assert.equal(one, 1851)
  assert.equal((await inspectPlan(plan([withQuota(1.99)]))).cost, one)
  assert.equal((await inspectPlan(plan([withQuota('m0')]))).cost, 92501)
  assert.equal((await inspectPlan(plan([withQuota(50, 'lord')]))).cost, one)
  assert.equal((await inspectPlan(plan([withQuota(0)]))).cost, 1)
  const mix = await diagnose(plan([{ ...attack, score: 'it.hp' }, withQuota(3)]))
  assert.equal(mix.cost, 1 + 47 * 50 + 3 * 1850)
  assert.deepEqual(
    mix.items.filter((r) => r.perActor).map((r) => r.charged),
    [47, 3],
  )
  const shared = await diagnose(
    plan(
      [{ ...attack, if: 'me.foot', score: 'wall.x' }, { ...attack, score: 'me.support' }, attack],
      [
        ['m0', 'alert.x'],
        ['m1', 'wall.size'],
      ],
    ),
  )
  assert.equal(shared.cost, 10552)
  assert.deepEqual(shared.shadowed, ['rules[2]'])
  await assert.rejects(
    inspectPlan(plan([attack, { ...attack, quota: 0, score: 'it.cmd' }])),
    /不支持/,
  )
  await assert.rejects(inspectPlan(plan([{ ...attack, score: ['sum', 'allies', 1] }])), /不支持/)
  await assert.rejects(inspectPlan({ ...plan(), note: 1 }), /仅接受/)
  const triple = plan(
    ['lance', 'bow', 'rider'].map((group, i) => ({
      ...attack,
      group,
      score: ['+', builtin[8].rules[9].score[1], ['*', i + 1, 'it.hp']],
    })),
  )
  const bill = await diagnose(triple)
  assert.deepEqual([bill.v5Cost, bill.cost], [82500, 27500])
  const extended = structuredClone(builtin[8])
  extended.rules[11].score = read('formation.json').rules[6].score
  const next = await diagnose(extended)
  assert.deepEqual([next.v5Cost, next.cost], [72972, 45472])
  return {
    bytes: valid.length,
    max: 262144,
    refused: exceeded.cost,
    limitedPace: one,
    threeScores: [bill.v5Cost, bill.cost],
    rotation: [next.v5Cost, next.cost],
    mixed: mix.cost,
  }
}

async function authoring() {
  const src = read('strategy/flank.source.json')
  const a = await compile(src),
    b = await compile(src, { optimize: false })
  assert.deepEqual(a, await compile(src))
  assert.deepEqual(a.plan, read('strategy-checks/flank.json'))
  const checked = JSON.parse(
    execFileSync(process.execPath, ['strategy.js', 'check', 'strategy-checks/flank.json']),
  )
  assert.equal(checked.id, a.info.id)
  for (const args of [
    ['league.js', '17'],
    ['cup.js', 'check'],
  ])
    assert.throws(
      () =>
        execFileSync(process.execPath, [...args, 'strategy/flank.source.json'], { stdio: 'pipe' }),
      /策略仅接受/,
    )
  const tutorials = new Map()
  for (const [, body] of readFileSync('AUTHORING.md', 'utf8').matchAll(
    /\x60{3}json\r?\n([\s\S]*?)\x60{3}/g,
  )) {
    const tutorial = JSON.parse(body)
    assert(!tutorials.has(tutorial.name))
    tutorials.set(tutorial.name, await compile(tutorial))
  }
  assert.equal(tutorials.get('近卫轮值').labels.保护, 1)
  assert.equal(tutorials.get('追击伤兵').labels.追击, 1)
  assert.equal(a.shared.length, 1)
  assert(a.info.cost < b.info.cost)
  assert.equal(a.labels.接防, 1)
  const base = { source: 'gale-source/1', ...plan() }
  for (const [change, reason] of [
    [{ rules: [{ ...attack, if: '$missing' }] }, /没有赋值/],
    [{ rules: [{ ...attack, if: 'm1' }] }, /禁止混用/],
    [{ rules: [{ ...attack, if: ['ref', 'absent'] }] }, /标签/],
    [{ rules: [{ use: 'A' }], modules: { A: [{ use: 'A' }] } }, /循环/],
    [
      {
        functions: { A: { params: [], body: ['call', 'A'] } },
        rules: [{ ...attack, if: ['call', 'A'] }],
      },
      /递归/,
    ],
    [
      {
        rules: [
          { ...attack, label: 'a' },
          { ...attack, label: 'a' },
        ],
      },
      /重复/,
    ],
  ])
    await assert.rejects(compile({ ...base, ...change }), reason)
  const chain = await compile({
    ...base,
    program: list(100, (i) => ['v' + i, i ? ['+', '$v' + (i - 1), 1] : 1]),
    rules: [{ ...attack, if: '$v99' }],
  })
  assert.equal(new Set(Object.values(chain.variables)).size, 1)
  const live = await compile({
    ...base,
    program: [
      ['prior', '$future'],
      ['future', 2],
    ],
    rules: [{ ...attack, if: ['+', '$prior', '$future'] }],
  })
  assert.notEqual(live.variables.$prior, live.variables.$future)
  const local = await compile({
    ...base,
    rules: list(2, () => ({ ...attack, if: ['>', 'me.hp', 10] })),
  })
  assert.equal(local.shared.length, 0)
  const x = startBattle(17, a.plan),
    y = startBattle(17, b.plan)
  for (let t = 0; t < 140; t++) {
    step(x)
    step(y)
    if (t % 10 === 0)
      assert.deepEqual(
        x.units.map((u) => u.cmd),
        y.units.map((u) => u.cmd),
      )
  }
  const p = plan([
    { ...attack, group: 'bow' },
    { ...attack, quota: 1, priority: 'me.index' },
    attack,
  ])
  const test = startBattle(17, p),
    control = startBattle(17, p)
  const row = { id: 0 }
  step(test, row)
  step(control)
  assert.deepEqual(report(test), report(control))
  assert.equal(row.rules[0].rejected, 'group')
  assert.equal(row.rules[1].rejected, 'priority/quota')
  assert.equal(row.winner, 2)
  assert.equal(row.pool.length, 50)
  assert.equal(row.execution.ordered, row.issued.target)
  const nearby = startBattle(17, plan([{ ...attack, target: 'lord', ignore: 60 }]))
  nearby.units[0].x = nearby.units[50].x - 1
  nearby.units[0].z = nearby.units[50].z
  const follow = { id: 0 }
  step(nearby, follow)
  assert.equal(follow.execution.override, 'ignore')
  assert.notEqual(follow.execution.target, follow.issued.target)
  const cli = execFileSync(
    process.execPath,
    ['strategy.js', 'trace', '17', '0', '1', '0', '0', '10'],
    { encoding: 'utf8' },
  )
    .trim()
    .split(/\r?\n/)
    .map((s) => JSON.parse(s))
  assert.equal(cli[1].tick, 0)
  assert.equal(cli.at(-1).tick, 10)
  return {
    id: a.info.id,
    source: hash(src),
    cost: a.info.cost,
    unoptimized: b.info.cost,
    shared: a.shared,
    namedSlots: a.variables,
    chainVariables: 100,
    conflict: live.variables,
    trace: hash(row),
    override: follow.execution,
  }
}

async function records() {
  const rules = list(128, () => ({ ...attack, after: 120 }))
  rules[0] = { ...attack, group: ['guard', 'lance'] }
  rules[32] = { ...attack, group: 'pike' }
  rules[127] = attack
  const expanded = plan(rules, [['m63', ['+', 'm63', 1]]])
  const a = startBattle(7, expanded, builtin[1]),
    b = startBattle(7, builtin[1], expanded)
  for (let i = 0; i < 32; i++) {
    step(a)
    step(b)
  }
  assert.equal(a.memory[0][63], 4)
  const ids = a.groups[0].map((g) => g.id)
  for (const col of [0, 128, 32, 127, 255]) assert(ids.includes(col), String(col))
  const mid = archive(a)
  assert.equal(mid.version, 12)
  const reader = await openObject(mid)
  assert(reader.query('group', { column: 255, rule: 127 }).columns.length)
  assert.throws(() => restore({ ...mid, api: 'gale-plan/5' }), /版本/)
  assert.throws(() => restore({ ...mid, version: 11, api: undefined }), /版本/)
  const resumed = restore(mid).b
  for (let i = 0; i < 21; i++) {
    step(a)
    step(b)
    step(resumed)
  }
  assert.deepEqual(archive(a), archive(resumed))
  const continued = hash(archive(a))
  while (!a.result) step(a)
  while (!b.result) step(b)
  mirror(a, b)
  const normal = archive(startBattle(17))
  assert.equal(normal.version, 11)
  assert.deepEqual(archive(restore(normal).b), normal)
  const spec = {
    ...currentCup,
    entries: [(await compile(read('strategy/flank.source.json'))).plan, 1],
    fields: ['standard'],
    slopes: true,
    seeds: [20261220],
  }
  await assert.rejects(prepare({ ...spec, ...previousCup }), /gale-plan/)
  const cup = await tournament(spec)
  assert.deepEqual(await tournament(cup), cup)
  assert.equal((await openObject(cup)).query().info.format, currentCup.format)
  const file = await replayMatch(cup, 0, true)
  assert.equal(file.version, 12)
  assert.deepEqual(archive(restore(file).b), file)
  const prior = await prepare({ ...spec, ...previousCup, entries: [read('formation.json'), 1] })
  assert.equal(prior.players[0].cost, 55850)
  assert.equal(prior.players[0].budget, 65536)
  return {
    ids,
    step: mid.tick,
    continued,
    cup: hash(cup),
    swap: hash(file),
    result: file.result,
  }
}

async function stress() {
  const p = plan([{ ...attack, score: tree(104), target: 'lance' }])
  const cost = (await inspectPlan(p)).cost
  assert.equal(cost, 260000)
  const battle = startBattle(17, p, p, [10, 10, 19, 0, 10])
  const view = observe(battle.units, 0, true, 0, battle.mounts)
  const times = []
  for (let i = 0; i < 15; i++) {
    const row = { id: 0 }
    const t = performance.now()
    const issued = decide(p, ...view, 0, battle.memory[0], false, true, true, row)
    times.push(performance.now() - t)
    assert.equal(issued.length, 50)
    assert.equal(row.pool.length, 50)
    assert.equal(row.preferred, 0)
  }
  times.sort((a, b) => a - b)
  return { cost, samples: times.length, medianMs: times[7], maxMs: times.at(-1) }
}

async function samples() {
  const old = read('strategy-audit/evidence.json').census.plans
  const docs = [
    ...readFileSync('STRATEGY.md', 'utf8').matchAll(/\x60{3}json\r?\n([\s\S]*?)\x60{3}/g),
  ].map((m) => JSON.parse(m[1]))
  const inputs = [
    ...builtin,
    ...docs.filter((x) => Array.isArray(x.rules)),
    ...old.flatMap((x) => x.sources.filter((s) => s.endsWith('.json')).map(read)),
  ]
  const seen = new Set()
  for (const p of inputs) {
    const info = await diagnose(p)
    const ref = old.find((x) => x.id === info.id)
    assert(info.accepted && ref, p.name)
    assert.equal(info.v5Cost, ref.cost)
    assert(info.v5 && info.cost <= ref.cost)
    seen.add(info.id)
  }
  assert.equal(seen.size, 26)
  return { inputs: inputs.length, unique: seen.size }
}
console.log(
  JSON.stringify(
    {
      meta,
      boundaries: await boundaries(),
      author: await authoring(),
      samples: await samples(),
      timing: await stress(),
      records: await records(),
    },
    null,
    2,
  ),
)
