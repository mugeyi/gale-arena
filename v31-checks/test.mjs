import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
const dir = mkdtempSync(resolve('.experiments/v31-'))
console.log(dir)
const kit = process.argv.includes('--kit'),
  cwd = kit ? join(dir, 'kit') : process.cwd()
const zip = resolve('Gale-Strategy-Kit-v31-CombatV2-r1.zip')
if (kit) {
  mkdirSync(cwd)
  execFileSync('tar.exe', ['-xf', zip, '-C', cwd])
}
const load = (f) => import(pathToFileURL(join(cwd, f + '.js')))
const { trace } = await load('strategy/trace')
const { diagnose } = await load('strategy/diagnose')
const { compile } = await load('strategy/compiler')
const { startBattle, step, finish, report } = await load('sim')
const { digest } = await load('strategy/session')
const { presets } = await load('orders')
function cli(...args) {
  return execFileSync(process.execPath, ['strategy.js', ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 8 << 20,
  })
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x))
}
const env = cli('doctor')[0]
// Keep the original V31 engine pinned when using its archived ZIP.
if (env.version.startsWith('31.'))
  assert.equal(env.engine, 'ae4b795efbdad7bf3125975e52ef66d850e9cbd8bc442e18e89980104057029d')
else {
  assert.equal(env.version, JSON.parse(readFileSync('package.json')).version)
  assert.equal(env.engine, (await import('../kit-manifest.mjs')).manifest.engine)
}
const base = { name: '观测对照', rules: [{ group: '*', mode: 'attack' }] }
function save(name, p) {
  const file = join(dir, name + '.json')
  writeFileSync(file, JSON.stringify(p))
  return file
}
const src = (unit) => ({ source: 'gale-source/2', ...base, planner: { unit } })
const chain = await compile(
  src('if(me.role==0){order(0);}else if(me.role==1){order(0);}else{order(-1);}'),
)
const nested = await compile(
  src('if(me.role==0){order(0);}else{if(me.role==1){order(0);}else{order(-1);}}'),
)
assert.deepEqual(chain, nested)
await assert.rejects(() => compile(src('if(1){}' + 'else if(1){}'.repeat(20))), /嵌套/)
for (const [v, pattern] of [
  ['@center', /先使用后定义.*team\[1\]/],
  ['@typo', /检查拼写/],
]) {
  const p = {
    ...base,
    planner: {
      team: [
        ['set', '@v', v],
        ['set', '@center', 0],
      ],
    },
  }
  assert.match((await diagnose(p)).error, pattern)
  await assert.rejects(() => compile({ ...p, source: 'gale-source/2' }), pattern)
}
const narrow = { group: 'guard', mode: 'attack', quota: 1 }
const normal = { ...base, rules: [narrow, ...base.rules] }
const single = { ...normal, planner: { unit: [['order', 0]] } }
const choices = { ...normal, planner: { coordination: [], unit: [['orders', 0, 1]] } }
assert.equal((await diagnose(single)).warnings[0].code, 'single-quota')
const dynamic = {
  ...base,
  rules: [...base.rules, ...base.rules],
  planner: { unit: [['order', 1]] },
}
assert.equal((await diagnose(dynamic)).warnings[0].code, 'possible-shadow')
function probe(p, id = 1) {
  const b = startBattle(17, p, base, presets.standard, presets.standard, false)
  const rows = []
  while (b.tick < 11) {
    const r = { id },
      tick = b.tick
    step(b, r)
    if (tick % 10 === 0) rows.push(r)
  }
  return rows
}
assert.equal(probe(dynamic)[0].winner, 1)
const direct = {
  ...base,
  planner: {
    coordination: ['表'],
    tables: [['表', 50]],
    team: [['set', '@n', ['get', '表', 1]]],
    unit: [['publish', '表', 7]],
  },
}
assert.deepEqual(
  probe(direct).map((r) => r.planner.team['@n']),
  [0, 7],
)
const preferred = [true, false].map(
  (on) =>
    probe(
      {
        ...base,
        rules: [{ group: 'bow', mode: 'kite', range: 15 }, ...base.rules],
        planner: { coordination: [], ...(on ? { unit: [['prefer', 49]] } : {}) },
      },
      26,
    )[0].issued.target,
)
assert.deepEqual(preferred, [99, 61])
const claims = [true, false].map(
  (on) =>
    probe(
      {
        ...base,
        rules: [
          { group: 'guard', mode: 'attack', target: 'lord', ...(on ? { targetLimit: 50 } : {}) },
          { group: 'pike', mode: 'attack', target: 'lord', score: 'it.claims' },
          ...base.rules,
        ],
      },
      14,
    )[0].pool[0].score,
)
assert.deepEqual(claims, [14, 0])
const file = save('base', base)
async function summary(a, selector, last) {
  let result
  await trace(
    ['17', a, file, selector, '0', last],
    { summary: true, explain: true },
    false,
    (x) => (result = x),
  )
  return result
}
const counts = []
for (const [name, p] of Object.entries({ single, choices, normal })) {
  const r = await summary(save(name, p), 'a:*', '0')
  counts.push(r.firstDecision.commands)
  if (p === choices) assert.equal(r.analysis.coverage[0][1].rounds[2], 49)
}
assert.deepEqual(counts, [1, 50, 50])
const bounds = await summary(
  save('bounds', {
    ...base,
    planner: { tables: [['表', 1]], team: [['set', '@n', ['get', '表', 3]]] },
  }),
  'a:*',
  '0',
)
assert.equal(bounds.analysis.bounds.length, 1)
assert.equal(bounds.analysis.bounds[0].samples[0].index, 3)
console.log('PASS compiler, warnings, dispatch, claims, preference, bounds, publish')
const full = await summary(file, 'a:*,b:*', '2399')
const sum = (obj, k) => Object.values(obj).reduce((n, x) => n + x[k], 0)
assert.equal(sum(full.stats, 'damage'), 8606)
assert.equal(sum(full.analysis.actors, 'damage'), 8028)
assert.equal(sum(full.analysis.actors, 'excess'), 578)
const plain = startBattle(17, base, base, presets.standard, presets.standard, false)
const start = plain.mounts.reduce((s, m) => s + m.hp, 0)
const final = report(finish(plain))
assert.equal(sum(full.analysis.actors, 'horse'), start - plain.mounts.reduce((s, m) => s + m.hp, 0))
assert.deepEqual(full.hashes, { state: digest(final), events: digest(final.events) })
const partial = cli('trace', '17', file, file, '64', '1152', '1152', '--explain')
assert.deepEqual(
  partial[1].settled.map((h) => h.loss),
  [29, 3],
)
assert.equal(partial.at(-1).analysis.actors[64].damage, 0)
console.log('PASS terminal state, event order, overkill and partial trace')
const run = join(dir, 'run')
const weak = save('weak', { ...base, planner: { unit: [['order', -1]] } })
const strike = save('strike', {
  name: 'test',
  rules: [{ group: '*', mode: 'attack', target: 'lord', ignore: 0 }],
})
cli('test', weak, run, '--against', '0', '--against', strike, '--seeds', '17', '--stop-after', '1')
assert.deepEqual(cli('failures', run)[0].pending, [2])
cli('resume', run)
const indexed = cli('failures', run)[0]
assert.equal(indexed.pending.length, 0)
assert.equal(indexed.draws.length, 1)
assert.equal(indexed.losses.length, 1)
const failure = indexed.losses[0]
assert.equal(cli(...failure.review).at(-1).analysis.sides[0].firstHit.tick, failure.sides[0].first)
assert.equal(cli(...failure.terminal).at(-1).end.tick, failure.tick)
for (const swap of [false, true]) {
  const r = cli(
    'review',
    run,
    String(failure.number),
    'a:*',
    '--summary',
    '--explain',
    ...(swap ? ['--swap'] : []),
  )[0]
  assert.deepEqual(r.hashes, r.expected)
  assert.equal(r.analysis.sides[Number(swap)].hp, 0)
}
const damaged = join(run, 'pair-1.json')
writeFileSync(damaged, '{}')
await assert.rejects(() => load('strategy/evaluate').then((m) => m.failures(run)), /校验失败/)
const evidence = {
  env,
  zip: kit ? createHash('sha256').update(readFileSync(zip)).digest('hex') : null,
  counts,
  preferred,
  claims,
  hashes: full.hashes,
  sides: full.analysis.sides,
  losses: indexed.losses.length,
}
save('evidence', evidence)
console.log('PASS failure index, resume, both directions, bad cache', JSON.stringify(evidence))
