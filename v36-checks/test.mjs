import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { bundle } from '../kit-manifest.mjs'
import { compile } from '../strategy/compiler.js'
import { startBattle, step } from '../sim.js'
import { digest, environment } from '../strategy/session.js'
import { trace } from '../strategy/trace.js'

mkdirSync('.work', { recursive: true })
const root = mkdtempSync(resolve('.work/v36-unit-'))
const file = (f) => join(root, f)
for (const [key, bytes] of Object.entries(bundle().files)) {
  mkdirSync(dirname(file(key)), { recursive: true })
  writeFileSync(file(key), bytes, { flag: 'wx' })
}
const cli = (...args) =>
  JSON.parse(
    execFileSync(process.execPath, ['strategy.js', ...args], {
      cwd: root,
      windowsHide: true,
      encoding: 'utf8',
    }),
  )
const env = cli('doctor', '--resources')
assert.equal(env.engine, environment().engine)
const example = 'examples/first.source.json'
const built = cli('build', example, 'out.json')
const evidence = { env, example: built.info, branches: [], positions: [], channels: {} }
assert.equal(built.sourceMap.rules[0].path, 'modules.前线[0]')
assert.equal(
  built.sourceMap.rules[0].line,
  readFileSync(file(example), 'utf8')
    .split('\n')
    .findIndex((x) => x.includes('splitSlots')) + 1,
)
assert(built.costs.perRule[0].cost > 0)
assert(built.sourceMap.splits[0].groups.every((g) => g.cost > 0))
assert.equal(built.warnings[0].source.line, 1)
const guide = cli(
  'trace',
  '17',
  example,
  '0',
  'a:*',
  '0',
  '10',
  '--signals',
  '--summary',
  '--explain',
)
assert.equal(guide.analysis.coverage[0][3].source.label, '推进')
assert.equal(guide.analysis.coverage[0][3].rounds[2], 47)
assert.deepEqual(
  guide.coordination[0].samples.map((s) => s.value),
  [0, 7],
)
const raw = execFileSync(
  process.execPath,
  ['strategy.js', 'trace', '17', example, '0', 'a:3', '10', '10'],
  { cwd: root, windowsHide: true, encoding: 'utf8' },
)
  .trim()
  .split('\n')
  .map((x) => JSON.parse(x))[1]
assert.deepEqual(
  [raw.dispatch.round, raw.dispatch.first[0].line, raw.dispatch.source.label],
  [2, 5, '推进'],
)
evidence.changed = guide.coordination[0].changed
writeFileSync(
  file('spec.json'),
  JSON.stringify({ candidates: [example], opponents: [0], seeds: [17] }),
)
assert(cli('compare', 'spec.json', 'lab').complete)
const coverage = cli('report', 'lab', '--coverage', '1').coverage.samples[0].results[0].rules
assert.equal(coverage[2].source.label, '增援')
assert(coverage[3].rounds[2] > 0)
evidence.coverage = coverage.map((r) => [r.source.label, r.wins, r.rounds])
const attack = { group: '*', mode: 'attack' },
  hold = { group: '*', mode: 'hold', at: [-18, 0] },
  base = { name: '对照', rules: [attack] }
const src = (
  unit,
  rules = [
    { ...attack, label: 'A' },
    { ...hold, label: 'B' },
  ],
) => ({ ...base, source: 'gale-source/2', planner: { unit, coordination: [] }, rules })
const exampleSource = JSON.parse(readFileSync(file(example)))
const renamed = JSON.parse(JSON.stringify(exampleSource).replaceAll('封口', '前哨'))
assert.equal((await compile(renamed)).info.id, built.info.id)
for (const rules of [
  [exampleSource.rules[1], exampleSource.rules[0]],
  [attack, ...exampleSource.rules],
]) {
  const r = await compile({ ...exampleSource, rules })
  assert.equal(r.plan.planner.unit[2][2][1][1], r.labels['封口_0'])
  assert.equal(r.labels['封口_0'], 1)
}
const bad = [
  [src('first { when (1) order(ref(Z)); }'), /未找到.*第 1 行/],
  [src('first { when (1) order(9); }'), /越界.*第 1 行/],
  [src('first { when (1) order(me.slot); }'), /常量/],
  [src('first { when (1) publish(T,1); }'), /只能派令/],
  [src('first { when (publish(T,1)) order(0); }'), /表达式|字段|指令/],
  [src('@first_0=2;first { when (1) order(0); }'), /临时名冲突/],
  [
    src(
      'first { when (1) order(ref(A)); }',
      ['A', 'a'].map((label) => ({ ...attack, label })),
    ),
    /混淆.*第/,
  ],
  [
    src(
      '',
      ['A', 'A'].map((label) => ({ ...attack, label })),
    ),
    /重复.*第/,
  ],
  [src('', [{ ...hold, label: 'x', splitSlots: [0, 0] }]), /splitSlots/],
  [src('', [{ ...hold, label: 'x', splitSlots: [50] }]), /splitSlots/],
  [
    src(
      'for @i in 50 { for @j in 50 { first {' + 'when (me.slot==0) order(0);'.repeat(32) + '} } }',
    ),
    /预算/,
  ],
]
for (const [s, re] of bad) await assert.rejects(compile(s, { text: JSON.stringify(s) }), re)
evidence.rejected = bad.length
const repeated = await compile(
  src('for @i in 2 { first { when (@i == 0) order(0); otherwise order(1); } }'),
)
assert.equal(frame(repeated.plan).b.units[0].cmd.group, 1)
const independent = await compile(src('first { when (1) order(1); } first { when (0) order(0); }'))
assert.equal(frame(independent.plan).b.units[0].cmd.group, 1)
const lazy = src('first { when (1) order(1); when (T[100]) order(0); }')
Object.assign(lazy.planner, { tables: [['T', 50]], coordination: ['T'] })
assert.equal(frame((await compile(lazy)).plan).row.planner.invalidReads, 0)
const old = await compile(src('if (1){order(0);} if (1){order(1);}'))
function frame(plan) {
  const b = startBattle(17, plan, base),
    rows = new Map([[14, { id: 14 }]])
  step(b, rows)
  return { b, row: rows.get(14), count: b.units.filter((u) => !u.team && u.cmd).length }
}
assert.equal(frame(old.plan).b.units[0].cmd.group, 1)
const dynamic = await compile(src('order(if(me.slot==49,1,0));'))
assert(dynamic.warnings.some((w) => w.code === 'possible-shadow' && w.source.label === 'B'))
assert.equal(frame(dynamic.plan).b.units[49].cmd.group, 1)
const quota = { ...attack, group: 'guard', quota: 1 }
const rates = ['order(0);', 'orders(0,1);', '']
evidence.assigned = []
for (const unit of rates)
  evidence.assigned.push(frame((await compile(src(unit, [quota, attack]))).plan).count)
assert.deepEqual(evidence.assigned, [1, 50, 50])
evidence.claims = [true, false].map(
  (register) =>
    frame({
      ...base,
      rules: [
        { ...attack, group: 'guard', target: 'lord', ...(register ? { targetLimit: 50 } : {}) },
        { ...attack, group: 'pike', target: 'lord', score: 'it.claims' },
        attack,
      ],
    }).row.pool[0].score,
)
assert.deepEqual(evidence.claims, [14, 0])
for (const [status, team] of Object.entries({
  unreferenced: '',
  unread: 'if (0){@n=T[0];}',
  unknown: '@n=T[0];',
  unchanged: '@n=T[0];',
  changed: '@n=T[0];',
})) {
  const source = src('publish(T,7);' + (status === 'changed' ? 'if (@n){ order(1); }' : ''))
  Object.assign(source.planner, { team, tables: [['T', 50]], coordination: ['T'] })
  const path = file(status + '.json')
  writeFileSync(path, JSON.stringify(source))
  const out = cli(
    'trace',
    '17',
    path,
    '0',
    'a:0',
    '0',
    status === 'unknown' ? '0' : '10',
    '--signals',
    '--summary',
  )
  const t = out.coordination[0]
  assert.equal(t.status, status)
  evidence.channels[status] = [t.references, t.reads, t.changed]
}
const run = async (signals) => {
  let result
  await trace(
    ['17', file(example), '0', 'a:0'],
    { summary: true, signals },
    false,
    (r) => (result = r),
  )
  return result.hashes
}
evidence.trace = await run(true)
assert(evidence.trace?.state)
assert.deepEqual(evidence.trace, await run(false))

// Independent shorter dispatch, using the mutually exclusive effective predicates.
function compare(a, b, swap = false, slopes = false, perturb = false) {
  const start = (p) =>
    startBattle(17, ...(swap ? [base, p] : [p, base]), undefined, undefined, slopes)
  const x = start(a),
    y = start(b)
  const own = (v) => v.units.filter((u) => u.team === +swap)
  let beats = 0,
    fall = false,
    arrival = null,
    turned = false
  while (!x.result) {
    if (perturb && x.tick === 3)
      for (const v of [x, y]) {
        own(v)[1].hp = 0
        v.mounts[own(v)[36].mount].hp = 0
      }
    const decision = x.tick % 10 === 0
    step(x)
    step(y)
    if (decision) {
      beats++
      assert.deepEqual(x.decisions.at(-1), y.decisions.at(-1))
      assert.deepEqual(
        x.units.map((u) => u.cmd),
        y.units.map((u) => u.cmd),
      )
      if (own(x)[36].fall) fall = true
      if (perturb) {
        const u = own(x)[0]
        if (u.cmd && x.tick > 41 && u.cmd.face !== 0) turned = true
        if (u.cmd && arrival === null && Math.hypot(u.x - u.cmd.x, u.z - u.cmd.z) < 1)
          arrival = x.tick
      }
    }
    assert.deepEqual(x.result, y.result)
  }
  assert.deepEqual(x.events, y.events)
  if (perturb) assert(fall && turned)
  return {
    beats,
    ...(perturb ? { fall, turned, arrival } : {}),
    tick: x.tick,
    result: x.result,
    events: digest(x.events),
    decisions: digest(x.decisions),
  }
}
for (const n of [16, 17, 24, 32, 64]) {
  const rules = [{ ...attack, quota: 1 }, attack, hold]
  const rows = [
    'when (me.slot < 2) order(0);',
    'when (me.slot < 4) orders(0,1);',
    ...Array(n - 3).fill('when (me.slot > 60) order(0);'),
    'when (me.slot == 5) order(1);',
  ]
  const unit = 'if (me.slot == 4) { order(2); } first { ' + rows.join(' ') + ' }'
  const generated = await compile(src(unit, rules))
  const normal = await compile(
    src(
      'if(me.slot<2){order(0);} else if(me.slot<4){orders(0,1);} else if(me.slot==4){order(2);} else if(me.slot==5){order(1);}',
      rules,
    ),
  )
  const first = frame(generated.plan)
    .b.units.slice(0, 7)
    .map((u) => u.cmd?.group ?? null)
  assert.deepEqual(first, [0, null, 1, 1, 2, 1, 1])
  evidence.branches.push({
    n,
    cost: generated.info.cost,
    bytes: Buffer.byteLength(JSON.stringify(generated.plan)),
    ...compare(generated.plan, normal.plan),
  })
}
const one = ['=', 'me.slot', 0],
  move = { group: 'guard', mode: 'move', face: 0, cols: 2, at: [-18, ['if', one, -12, 12]] }
for (const face of [0, 90]) {
  const joint = await compile(src('', [{ ...move, face, if: ['<', 'me.slot', 2] }, attack]))
  const coords = (p) =>
    frame(p)
      .b.units.slice(0, 2)
      .map(({ cmd: c }) => [c.x, c.z])
  const split = await compile(src('', [{ ...move, face, label: 'P', splitSlots: [0, 1] }, attack]))
  assert.deepEqual(
    coords(joint.plan),
    face
      ? [
          [-17.395, -12],
          [-18.605, 12],
        ]
      : [
          [-18, -12.605],
          [-18, 12.605],
        ],
  )
  assert.deepEqual(coords(split.plan), [
    [-18, -12],
    [-18, 12],
  ])
  evidence.positions.push({
    face,
    joint: coords(joint.plan),
    split: coords(split.plan),
    costs: [joint.info.cost, split.info.cost],
    added: split.sourceMap.splits[0].added,
  })
}
const mixed = { ...move, group: '*', face: ['if', ['<', 'time', 2], 0, 90] },
  slots = [0, 1, 36]
const auto = await compile(src('', [{ ...mixed, label: 'P', splitSlots: slots }, attack]))
const manual = await compile(
  src('', [...slots.map((i) => ({ ...mixed, if: ['=', 'me.slot', i] })), attack]),
)
assert.equal(auto.info.id, manual.info.id)
evidence.mixed = [false, true].map((swap) => compare(auto.plan, manual.plan, swap, true, true))
writeFileSync(file('evidence.json'), JSON.stringify(evidence, null, 2) + '\n')
console.log('PASS V36', file('evidence.json'))
