// Pair like-for-like *settings*. The two runs have different command inputs.
// Count the swapped game as a control, never as a second statistical sample.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { roles, plans } from './orders.js'
import { samples, sampleInput, prepareComparison } from './compare-setup.js'
import { kitPlan } from './riding-display.js'
const dir = 'mounts-v24/'
const data = (key) => JSON.parse(readFileSync(dir + key + '.json'))
const summary = data('summary').balance
const { rows } = data('balance')
const reports = data('compare/kit-web')
const source = (q) => [q.i, q.field, q.slopes, q.seed].join('/')
const index = (winner) => (winner === -1 ? 1 : winner * 2)
const totals = (group) =>
  group.reduce(
    (s, q) => {
      s[index(q.winner)]++
      return s
    },
    [0, 0, 0],
  )
function causes(group) {
  const result = {}
  for (const q of group)
    if (q.winner === 1) {
      const hits = q.sides[0].deathFrom
      assert(hits.length)
      const name = hits.length > 1 ? 'multiple' : roles[hits[0][0]]
      result[name] = (result[name] ?? 0) + 1
    }
  return result
}
function difference(set, changeSlope = false) {
  const compare = {
    matrix: [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ],
    unchanged: 0,
    changed: 0,
    primaryWinsOnly: 0,
    sidearmWinsOnly: 0,
  }
  for (const [a, b] of set) {
    if (changeSlope) {
      assert.equal(a.slopes, false)
      assert.equal(b.slopes, true)
      assert.equal(a.variant, b.variant)
      assert.equal(source({ ...a, slopes: true }), source(b))
    } else {
      assert.equal(source(a), source(b))
      assert.equal(a.variant, 'preferPrimary')
      assert.equal(b.variant, 'preferSidearm')
    }
    compare.matrix[index(a.winner)][index(b.winner)]++
    if (a.winner === b.winner) compare.unchanged++
    else compare.changed++
    if (a.winner === 0 && b.winner === 1) compare.primaryWinsOnly++
    if (a.winner === 1 && b.winner === 0) compare.sidearmWinsOnly++
  }
  return compare
}
function report(set) {
  const out = { wdl: totals(set), lossCauses: causes(set) }
  const split = Map.groupBy(set, (q) => q.field)
  out.byRoster = Object.fromEntries(
    [...split].map(([field, rows]) => {
      assert.equal(rows.length, 16)
      return [field, totals(rows)]
    }),
  )
  for (const c of [0, 1]) {
    const s = {}
    for (const q of set)
      for (const [key, value] of Object.entries(q.sides[c])) {
        if (key === 'deathFrom') continue
        if (!Number.isFinite(value)) throw Error(key)
        s[key] = (s[key] ?? 0) + value
      }
    const ref = summary[roles[set[0].k] + '/' + set[0].variant]
    assert.deepEqual(ref.wdl, out.wdl)
    for (const [key, n] of Object.entries(ref.sides[c])) assert.equal(n, s[key])
    assert(s.survived <= s.risk && s.risk <= s.close && s.late <= s.lateWindow)
    s.survivalPct = +((100 * s.survived) / s.risk).toFixed(2)
    s.noContactPct = +((100 * s.noContact) / s.returning).toFixed(2)
    s.resumePct = +((100 * s.resumed) / s.returned).toFixed(2)
    out[c ? 'automatic' : 'candidate'] = s
  }
  return out
}
const rolesTested = {}
for (const k of [2, 3, 4]) {
  const find = (variant) => rows.filter((q) => q.k === k && q.variant === variant)
  const one = find('preferPrimary')
  const two = find('preferSidearm')
  const primary = new Map(one.map((q) => [source(q), q]))
  const sidearm = new Map(two.map((q) => [source(q), q]))
  assert.equal(primary.size, 96)
  assert.equal(sidearm.size, 96)
  const pairs = Array.from(primary, ([key, q]) => [q, sidearm.get(key)])
  const paired = difference(pairs)
  const bySlope = [false, true].map((slopes) => difference(pairs.filter(([x]) => x.slopes === slopes)))
  const bySeed = Object.fromEntries(
    [9817, 13127].map((seed) => [seed, difference(pairs.filter(([x]) => x.seed === seed))]),
  )
  const transitions = pairs
    .filter(([q]) => !q.slopes)
    .map(([x, y]) => {
      const key = source({ ...x, slopes: true })
      return [
        [x, y],
        [primary.get(key), sidearm.get(key)],
      ]
    })
  const slopeEffects = {
    primary: difference(
      transitions.map(([a, b]) => [a[0], b[0]]),
      true,
    ).matrix,
    sidearm: difference(
      transitions.map(([a, b]) => [a[1], b[1]]),
      true,
    ).matrix,
    bothReversed: transitions
      .filter(
        ([[x, y], [u, v]]) =>
          x.winner >= 0 && y.winner === 1 - x.winner && u.winner === y.winner && v.winner === x.winner,
      )
      .map(([[a, b], [u, v]]) => [a.index, b.index, u.index, v.index]),
  }
  rolesTested[roles[k]] = {
    paired,
    bySlope,
    bySeed,
    slopeEffects,
    primary: report(one),
    sidearm: report(two),
  }
  console.log(roles[k], paired, 'slope reversals', slopeEffects.bothReversed.length)
}
const bookmarks = []
assert.deepEqual(reports.errors, [])
assert.equal(reports.rows.length, samples.length)
for (const info of samples) {
  const input = sampleInput(info.slug)
  const d = await prepareComparison(input)
  const sample = reports.rows.find((row) => row.slug === info.slug)
  const k = roles.indexOf(info.role)
  assert.equal(d.input.entries.length, 3)
  const matches = ['preferPrimary', 'preferSidearm'].map((variant, i) => {
    const row = rows.find(
      (q) =>
        q.i === 1 &&
        q.k === k &&
        q.variant === variant &&
        q.seed === d.seed &&
        q.field === d.field &&
        q.slopes === d.slopes,
    )
    const fixed = kitPlan(plans[row.i], { [info.role]: 'auto' })
    assert.deepEqual(d.entries[2], fixed)
    assert.deepEqual(d.entries[i], kitPlan(fixed, { [info.role]: variant }))
    for (const t of [0, 1]) {
      assert.deepEqual(sample.camps[t].final[i], row.hashes[t])
      assert.deepEqual(sample.camps[t].reloaded[i], row.hashes[t])
      assert.equal(sample.camps[t].tick[i], row.tick)
      assert.equal(sample.camps[t].winners[i], row.winner < 0 ? -1 : row.winner ^ t)
    }
    return { index: row.index, tick: row.tick, winner: row.winner, events: row.hashes[0].count }
  })
  assert.equal(sample.camps[0].who + 50, sample.camps[1].who)
  assert.equal(sample.camps[0].gear, sample.camps[1].gear)
  bookmarks.push({ slug: info.slug, k, who: sample.camps[0].who, gear: sample.camps[0].gear, matches })
}
const result = { rolesTested, bookmarks }
if (process.argv.includes('--save'))
  writeFileSync(dir + 'compare/paired.json', JSON.stringify(result, null, 2) + '\n')
else assert.deepEqual(result, data('compare/paired'))
console.log(
  'PASS all 288 matched inputs, 576 equipment changes, 4 bookmarked inputs and full mirror results',
)
