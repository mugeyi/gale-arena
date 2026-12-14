// Compare matched seeds, counting a side swap only once.
// "Final contributors" describes just the last tick, not causal attribution.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { plans } from './orders.js'
const read = (name) => JSON.parse(readFileSync('ride-v22/' + name + '.json', 'utf8'))
const count = (o, k, n = 1) => (o[k] = (o[k] ?? 0) + n)
function summarize(list, version) {
  const games = new Map(),
    repeated = new Set()
  const outcomes = { commander: 0, both: 0, timeout: 0 }
  const self = { commander: 0, both: 0, timeout: 0 }
  const roles = ['guard', 'pike', 'bow', 'lance', 'rider', 'commander']
  const terminal = {},
    contributors = {},
    actions = {}
  const table = plans.map(({ name }, i) => ({
    i,
    name,
    win: 0,
    draw: 0,
    loss: 0,
    points: 0,
    charges: 0,
    draws: 0,
    returns: 0,
    cuts: 0,
    terminal: {},
  }))
  let duration = 0
  for (const pair of list) {
    const { i, j, log } = pair
    assert.equal(pair.version, version)
    assert(i >= 0 && i <= j && j < plans.length)
    assert.deepEqual(
      log.map((r) => r.seed),
      Array.from({ length: 12 }, (_, i) => i + 1),
    )
    for (const row of log) {
      const { winner, reason, tick, seed, riders, swap } = row
      const id = [i, j, seed].join('/')
      assert(!repeated.has(id))
      repeated.add(id)
      assert.deepEqual(swap, { winner: winner < 0 ? -1 : 1 - winner, reason, tick })
      assert.equal(winner < 0, reason !== 'commander')
      assert(Object.hasOwn(outcomes, reason))
      if (i === j) {
        assert.equal(winner, -1)
        self[reason]++
        continue
      }
      outcomes[reason]++
      games.set(id, row)
      duration += tick
      for (const [side, index] of [i, j].entries()) {
        const team = table[index]
        team[winner < 0 ? 'draw' : winner === side ? 'win' : 'loss']++
        team.points += winner < 0 ? 1 : winner === side ? 3 : 0
        for (const [k, n] of Object.entries(riders[side])) {
          team[k] += n
          count(actions, k, n)
        }
      }
      if (reason === 'commander') {
        assert(row.final?.length)
        const involved = new Set(row.final.map(([k]) => roles[k]))
        const label = involved.size > 1 ? 'mixed' : [...involved][0]
        count(terminal, label)
        for (const role of involved) count(contributors, role)
        count(table[winner === 0 ? j : i].terminal, label)
      }
    }
  }
  const unique = games.size
  const runs = unique * 2 + self.both + self.timeout
  assert.equal(unique, 792)
  assert.equal(runs, 1728)
  for (const team of table) assert.equal(team.win + team.loss + team.draw, 132)
  assert.equal(
    Object.values(terminal).reduce((a, b) => a + b),
    outcomes.commander,
  )
  return {
    games,
    report: {
      version,
      runs,
      unique,
      outcomes,
      self,
      terminal,
      contributors,
      actions,
      avgTime: +(duration / (20 * unique)).toFixed(3),
      table,
    },
  }
}
export function compare() {
  const a = summarize(read('league-v21'), 21),
    b = summarize(read('league'), 22)
  const changed = [],
    pairs = {}
  for (const [id, g] of a.games) {
    const next = b.games.get(id)
    const [i, j] = id.split('/').map(Number)
    const key = i + '/' + j
    const row = (pairs[key] ??= { i, j, from: [0, 0, 0], to: [0, 0, 0], flipped: 0, changed: 0 })
    const index = (g) => (g.winner === 0 ? 0 : g.winner === 1 ? 2 : 1)
    row.from[index(g)]++
    row.to[index(next)]++
    if (g.winner === next.winner) continue
    row.changed++
    const flipped = g.winner >= 0 && next.winner >= 0
    if (flipped) row.flipped++
    changed.push({ id, from: g.winner, to: next.winner, flipped })
  }
  return {
    before: a.report,
    after: b.report,
    changed: changed.length,
    flipped: changed.filter((r) => r.flipped).length,
    pairs: Object.values(pairs).sort((a, b) => b.changed - a.changed),
    different: changed,
  }
}
if (import.meta.main) {
  const stats = compare()
  console.table(
    stats.after.table.map(({ terminal, ...v }, i) => ({ ...v, oldWin: stats.before.table[i].win })),
  )
  for (const { table, ...metrics } of [stats.before, stats.after]) console.log(metrics)
  console.log(stats.changed, stats.flipped)
  writeFileSync('ride-v22/league-summary.json', JSON.stringify(stats, null, 2) + '\n')
}
