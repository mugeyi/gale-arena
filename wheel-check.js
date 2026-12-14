import { existsSync as hasSeal } from 'node:fs'
if (!hasSeal('.sealed-v24')) throw Error('Historical audit: node audit-run.mjs wheel')
// Aggregate complete scenarios, not renderer frames or the swapped halves as extra samples.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { plans, presets } from './orders.js'
import { peel } from './wheel-plan.js'
import { inspectPlan } from './arena.js'
import { mountRules } from './cavalry.js'
import { cases, playExample } from './wheel-cases.js'
import { report } from './sim.js'
import { createTrack, findMoments } from './wheel-tape.js'
const dir = 'mounts-v24/wheel/'
const read = (k) => JSON.parse(readFileSync(dir + k + '.json'))
const stamp = (v) => createHash('sha256').update(v).digest('hex')
const hash = (v) => stamp(JSON.stringify(v))
const packet = (s) => ({ state: hash(s), events: hash(s.events) })
const count = (a, f) => a.filter(f).length
const sum = (a, f) => a.reduce((v, r) => v + f(r), 0)
const keys = (a, fields, f) => Object.fromEntries(fields.split(' ').map((k) => [k, f(a, (r) => r[k])]))
const group = (rows, by, reduce) =>
  Object.fromEntries(Array.from(Map.groupBy(rows, by), ([key, list]) => [key, reduce(list)]))
const n3 = (x) => +x.toFixed(3)
const uniqueKey = (r) => [...r.base.hashes, ...r.slant.hashes].map((h) => h.events).join('/')
const signature = (r) => [r.seed, r.j, r.field, +r.slopes].join('/')
function verify(tag, n) {
  const { rows, info } = read(tag)
  assert.equal(info.tag, tag)
  assert.equal(info.version, mountRules)
  for (const [name, v] of Object.entries(info.inputs)) assert.equal(stamp(readFileSync(name + '.js')), v)
  assert.equal(rows.length, n)
  assert.equal(new Set(rows.map(signature)).size, n)
  for (const [i, r] of rows.entries()) {
    assert.equal(r.index, i)
    assert.equal(r.base.track.length, presets[r.field][3])
    for (const route of ['base', ...info.routes]) {
      const branch = r[route]
      assert.deepEqual(branch.start, r.base.start)
      assert.deepEqual(
        branch.first.map((t) => t.id),
        branch.start?.ids ?? [],
      )
      assert.equal(branch.track.length, r.base.track.length)
      for (const h of branch.hashes) {
        assert.match(h.state, /^[0-9a-f]{64}$/)
        assert.match(h.events, /^[0-9a-f]{64}$/)
      }
      for (const p of branch.first) {
        assert.equal(p.from, branch.start.tick)
        assert.equal(p.end, Math.min(branch.tick, p.from + 200))
        if (p.charge) assert(p.fast && p.fast < p.charge && p.charge <= p.end)
        if (p.fast) assert(p.clear && p.clear <= p.fast && p.fast <= p.end)
        if (p.clear) assert(p.clear >= p.from + 10 && p.clear <= p.end)
      }
      for (const p of branch.track) {
        if (route === 'base') assert(!p.sorties && !p.moving)
        if (p.fast) assert(p.clear && p.clear <= p.fast && p.fast > p.struck[0])
        if (p.qualified) assert(p.fast && p.qualified > p.fast && p.charged.includes(p.qualified))
        if (p.second) assert(p.qualified && p.charged.indexOf(p.second) >= 1)
        if (p.fall) assert(p.struck.every((t) => t <= p.fall))
        assert(p.active >= p.near && p.near >= p.dense)
        assert(p.moving <= p.sorties * 80)
      }
    }
  }
  if (tag !== 'relief') assert.deepEqual(read('original/' + tag).rows, rows)
  return rows
}
function describe(rows, route) {
  const rounds = rows.map((r) => r[route])
  const riders = rounds.flatMap((r) => r.track)
  const cohort = rounds.flatMap((r) => r.first)
  const value = (k) => sum(riders, (r) => r[k])
  const active = value('active')
  return {
    wdl: [0, -1, 1].map((w) => count(rounds, (r) => r.winner === w)),
    causes: group(
      rounds,
      (r) => r.reason,
      (list) => list.length,
    ),
    duration: n3(sum(rounds, (r) => r.tick) / 20 / rounds.length),
    people: riders.length,
    ...keys(riders, 'first clear fast qualified second fall died riding', count),
    charges: sum(riders, (r) => r.charged.length),
    damage: sum(rounds, (r) => r.damage),
    meanSpeed: n3((20 * value('travel')) / active),
    crowdPercent: n3((100 * value('dense')) / active),
    movingPercent: n3((100 * value('moving')) / active),
    initial: { n: cohort.length, ...keys(cohort, 'clear fast charge lost dead censored', count) },
  }
}
function contrast(rows) {
  const flips = count(rows, (r) => r.base.winner !== r.slant.winner)
  const gain = count(rows, (r) => r.base.winner !== 0 && r.slant.winner === 0)
  const loss = count(rows, (r) => r.base.winner === 0 && r.slant.winner !== 0)
  return {
    n: rows.length,
    flips,
    gain,
    loss,
    base: describe(rows, 'base'),
    slant: describe(rows, 'slant'),
  }
}
const screen = verify('screen', 24)
const grid = verify('slant', 192)
const relief = verify('relief', 48)
const original = [...new Map(grid.map((r) => [uniqueKey(r), r])).values()]
assert.equal(original.length, 144)
const duplicates = Map.groupBy(grid, uniqueKey)
for (const list of duplicates.values())
  if (list.length > 1) {
    assert.deepEqual(
      list.map((r) => r.j),
      [9, 11],
    )
    assert.equal(new Set(list.map((r) => [r.seed, r.field, r.slopes].join('/'))).size, 1)
  }
const different = [...grid.filter((r) => r.j !== 11), ...relief]
assert.equal(new Set(different.map(uniqueKey)).size, different.length)
assert(!different.some((v) => screen.some((r) => r.seed === v.seed)))
const routes = ['base', 'rear', 'outer', 'slant']
const policies = {}
for (const r of routes) {
  const plan = peel(r)
  assert.deepEqual(read(r + '-plan'), plan)
  if (r === 'slant') assert.deepEqual(JSON.parse(readFileSync('wheel-plan.json')), plan)
  if (r !== 'base') assert.deepEqual(plan.rules.toSpliced(4, 8), plans[1].rules)
  policies[r] = await inspectPlan(plan)
}
const stats = {
  policies,
  screen: Object.fromEntries(routes.map((k) => [k, describe(screen, k)])),
  original: contrast(grid),
  deduplicated: contrast(grid.filter((r) => r.j !== 11)),
  extra: contrast(relief),
  distinct: contrast(different),
  opponents: group(different, (r) => plans[r.j].name, contrast),
  formations: group(different, (r) => r.field, contrast),
  slopes: group(different, (r) => r.slopes, contrast),
}
console.log('PASS 24 training, 192 original, 48 additional. Unique scenarios', different.length)
console.log(JSON.stringify(stats.distinct, null, 2))
const web = read('web')
assert.deepEqual(web.errors, [])
assert.equal(web.checks.length, cases.length)
assert.equal(web.sizes.length, 8)
assert(web.sizes.every((s) => !s.w && !s.h && !s.clipped.length))
assert.deepEqual(web.author, policies.slant)
assert.equal(web.launch, hash(report(playExample(cases[0], true))))
let snapshots = 0
for (const [i, c] of cases.entries()) {
  const record = web.checks[i]
  const scenario = [...screen, ...grid].find((r) => signature(r) === signature(c))
  assert.deepEqual([record.name, record.id], [c.slug, c.id])
  assert.deepEqual(record.actual, [scenario.base.hashes[0], scenario.slant.hashes[0]])
  const pair = [false, true].map((variant) => createTrack(c, variant))
  for (const tr of pair) while (!tr.advance()) {}
  assert.deepEqual(
    pair.map((tr) => packet(report(tr.b))),
    record.actual,
  )
  const times = findMoments(pair, c.id)
  assert.deepEqual(times.entries, record.choices)
  assert.equal(times.first, scenario.slant.start.tick + 1)
  for (const item of record.phases) {
    assert.deepEqual(
      pair.map((tr) => packet(report(tr.tape.seek(item.tick)))),
      item.hashes,
    )
    snapshots++
  }
}
stats.web = { snapshots, edge: web.edge, examples: cases.length }
const data = JSON.parse(JSON.stringify(stats))
if (process.argv.includes('--save'))
  writeFileSync(dir + 'summary.json', JSON.stringify(data, null, 2) + '\n')
else assert.deepEqual(read('summary'), data)
console.log('PASS public strategy, sample replays and', snapshots, 'paired browser observations')
