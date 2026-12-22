import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { openObject } from '../replay-analysis/index.js'
mkdirSync('.experiments', { recursive: true })
const dir = mkdtempSync(resolve('.experiments/v32-check-'))
console.log(dir)
const kit = process.argv.includes('--kit'),
  cwd = kit ? join(dir, 'kit') : process.cwd()
const zip = resolve('Gale-Strategy-Kit-v32-CombatV2-r1.zip')
if (kit) {
  mkdirSync(cwd)
  execFileSync('tar.exe', ['-xf', zip, '-C', cwd])
}
const load = (file) => import(pathToFileURL(join(cwd, file + '.js')))
const { creditStep, emptyCredit, recordCredit } = await load('combat-v2/credit')
const { environment, sha, digest } = await load('strategy/session')
const { compile } = await load('strategy/compiler')
const { startBattle, step, finish, report } = await load('sim')
const { archive, restore } = await load('replay')
const { currentCup, expandedCup } = await load('combat-v2/version')
const { tournament, prepare, inspectPlan } = await load('arena')
const { insights } = await load('strategy/insights')
const { trace } = await load('strategy/trace')
const env = environment()
const evidence = { env, zip: kit ? sha(readFileSync(zip)) : null }
const units = [{ idx: 4 }, { idx: 2 }, { idx: 0 }]
function split(list, hp) {
  const result = []
  creditStep(
    list,
    units,
    () => hp,
    (r) => result.push(r),
  )
  return result.sort((a, b) => a.id - b.id).map((r) => [r.loss, r.hits])
}
const hit = (id, n) => [10, 'arrow', id, 2, n]
for (const events of [
  [hit(0, 29), hit(1, 16)],
  [hit(1, 16), hit(0, 29)],
])
  assert.deepEqual(split(events, 32), [
    [21, 1],
    [11, 1],
  ])
assert.deepEqual(split([hit(0, 1), hit(1, 1)], 1), [
  [0, 1],
  [1, 1],
])
assert.deepEqual(split([hit(0, 1), hit(0, 1), hit(1, 1)], 1), [
  [1, 2],
  [0, 1],
])
assert.deepEqual(split([hit(0, 17)], 3), [[3, 1]])
assert.deepEqual(split([hit(0, 0)], 3), [[0, 1]])
const scene = {
  units: [
    { hp: 0, idx: 0 },
    { hp: 10, mount: 0 },
  ],
  mounts: [{ hp: 5 }],
  credit: [emptyCredit(), emptyCredit()],
}
recordCredit(scene, [[9, 'fire', 0, 1]])
assert.deepEqual(scene.credit[0], emptyCredit())
recordCredit(scene, [[11, 'arrow-mount', 0, 1, 0, null, null, 9]])
assert.deepEqual(scene.credit[0], { lastHits: 1, lastHorseDamage: 5, lastDamage: 0 })
const base = { name: '观测对照', rules: [{ group: '*', mode: 'attack' }] }
const fields = Object.keys(emptyCredit())
const p = {
  ...base,
  planner: { feedback: true, unit: fields.map((f, i) => ['set', 'u' + i, 'me.' + f]) },
}
for (const f of fields) {
  await assert.rejects(inspectPlan({ ...p, planner: { unit: [['set', 'u0', 'me.' + f]] } }))
  await assert.rejects(
    inspectPlan({ ...p, planner: { feedback: true, team: [['set', '@x', 'me.' + f]] } }),
  )
  await assert.rejects(inspectPlan({ ...p, rules: [{ ...base.rules[0], score: 'it.' + f }] }))
  for (const roster of ['enemies', 'allies'])
    await assert.rejects(
      inspectPlan({
        ...p,
        planner: { feedback: true, team: [['each', '@v', roster, [['set', '@x', '@v.' + f]]]] },
      }),
    )
}
await assert.rejects(inspectPlan({ ...p, planner: { feedback: false } }))
const spec = {
  ...expandedCup,
  fields: ['standard'],
  seeds: [17],
  slopes: false,
  entries: [p, base],
}
await assert.rejects(prepare(spec), /反馈/)
const { plan } = await compile(JSON.parse(readFileSync(join(cwd, 'strategy/feedback.source.json'))))
assert.equal(plan.planner.feedback, true)
const combined = {
  ...plan,
  planner: { ...plan.planner, capacity: 'expanded', coordination: [], tables: [['state', 32768]] },
}
const combinedSave = archive(startBattle(17, combined, base))
assert.equal(combinedSave.version, 17)
assert.equal((await inspectPlan(combined)).budget, 2097152)
assert.deepEqual(archive(restore(combinedSave).b), combinedSave)
assert.equal((await openObject(combinedSave)).query('export').saved.tables[0][0].length, 32768)
const quick = { name: '直取', rules: [{ group: '*', mode: 'attack', target: 'lord', ignore: 0 }] }
const legacy = archive(startBattle(17, { ...base, planner: { capacity: 'expanded' } }, base))
assert.equal(legacy.version, 16)
assert.equal(legacy.api, expandedCup.api)
assert.ok(!('credit' in legacy))
assert.deepEqual(archive(restore(legacy).b), legacy)
console.log('PASS privacy, rounding, duplicate source, dead archer, horse, admission, old report')
const b = startBattle(17, p, p)
const offline = insights(
  b,
  b.units.map((u) => u.id),
  0,
)
const sums = () => [b.units, b.mounts].map((xs) => xs.reduce((s, u) => s + u.hp, 0))
let start = sums(),
  hits = 0,
  beats = 0,
  mid,
  after,
  total = 0,
  horse = 0,
  late = 0,
  fullShots = 0
const fired = new Map()
while (!b.result) {
  const tick = b.tick,
    offset = b.events.length
  let watch
  if (tick % 10 === 0) {
    watch = new Map(b.units.filter((u) => u.hp).map((u) => [u.id, { id: u.id }]))
    start = sums()
    hits = 0
    beats++
  }
  const old = b.credit
  step(b, watch)
  if (watch)
    for (const [id, row] of watch) {
      assert.deepEqual(row.feedback, old[id])
      if (!tick) assert.deepEqual(row.feedback, emptyCredit())
      const u = b.units[id]
      assert.deepEqual(
        b.tactics[u.team][u.k][u.j].memory.slice(0, 3),
        fields.map((f) => old[id][f]),
      )
    }
  const events = b.events.slice(offset)
  offline.settle(events)
  for (const [t, kind, id, , n, , , m] of events) {
    if (kind === 'fire') fired.set(id, t)
    if (
      kind.startsWith('arrow') &&
      fired.has(id) &&
      Math.floor((fired.get(id) - 1) / 10) < Math.floor((t - 1) / 10)
    )
      late++
    if (n > 0 || m > 0) hits++
  }
  const hp = sums()
  for (const [i, f] of fields.entries())
    assert.equal(
      b.credit.reduce((s, r) => s + r[f], 0),
      i === 2 ? hits : start[i] - hp[i],
      f + ' tick ' + b.tick,
    )
  if (b.tick % 10 === 0 || b.result) {
    total += start[0] - hp[0]
    horse += start[1] - hp[1]
    fullShots += hits
  }
  if (b.tick === 1153) mid = archive(b)
  if (b.tick === 1171) after = archive(b)
}
assert.equal(total, 8028)
assert.ok(late > 0 && horse > 0)
const actors = Object.values(offline.output.actors)
assert.equal(
  actors.reduce((n, a) => n + a.credit.damage, 0),
  total,
)
assert.equal(
  actors.reduce((n, a) => n + a.credit.horse, 0),
  horse,
)
assert.equal(
  actors.reduce((n, a) => n + a.credit.hits, 0),
  fullShots,
)
assert.equal(mid.version, 17)
const restored = restore(mid)
assert.deepEqual(archive(restored.tape.seek(1153)), mid)
while (restored.b.tick < 1171) step(restored.b)
assert.deepEqual(archive(restored.b), after)
const wrong = structuredClone(mid)
wrong.credit[0].lastDamage++
assert.throws(() => restore(wrong), /credit/)
assert.throws(() => restore({ ...mid, version: 16, api: expandedCup.api }), /版本/)
assert.deepEqual((await openObject(mid)).query('export').saved.credit, mid.credit)
const plain = report(finish(startBattle(17, p, p)))
assert.deepEqual(plain, report(b))
const { credit, tactics, tables, memory, ...same } = plain
const { memory: unused, ...old } = report(finish(startBattle(17, base, base)))
assert.deepEqual(same, old)
evidence.battle = {
  total,
  horse,
  fullShots,
  late,
  beats,
  tick: b.tick,
  state: digest(plain),
  events: digest(plain.events),
}
console.log(
  'PASS all ticks, interval boundaries, personal registers, offline, v17, continuation',
  evidence.battle,
)
const cup = await tournament({ ...spec, ...currentCup, entries: [plan, quick] })
assert.equal((await openObject(cup)).query().info.api, currentCup.api)
const path = join(dir, 'cup.json')
writeFileSync(path, JSON.stringify(cup))
for (const swap of [false, true]) {
  let r
  await trace([path, '1', 'a:*'], { summary: true, explain: true, swap }, true, (x) => (r = x))
  assert.deepEqual(r.hashes, cup.rows[0].hashes[Number(swap)])
  assert.ok(r.analysis.coverage[Number(swap)].filter((x) => x.wins).length > 1)
}
evidence.pair = cup.rows[0].hashes
writeFileSync(join(dir, 'evidence.json'), JSON.stringify(evidence, null, 2))
console.log('PASS feedback-dependent dispatch, mirror, traced replay, cup/11')
