// Read-only artifact verification. No engine import and no simulation.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
const dir = 'm43-round1/'
const read = (f) => JSON.parse(readFileSync(dir + f))
const hash = (x) => createHash('sha256').update(x).digest('hex')
const digest = (f) => hash(readFileSync(f))
const json = (x) => hash(JSON.stringify(x))
const manifest = read('manifest.json'),
  fp = digest(dir + 'manifest.json')
const { files, blocks, engines, historyInputs, code } = manifest
for (const [f, h] of Object.entries({ ...engines, ...historyInputs, ...code }))
  assert.equal(digest(f), h, f)
assert.equal(json(engines), manifest.engine)
const plans = {}
for (const [key, p] of Object.entries(files)) {
  assert.equal(digest(p.path), p.sha256)
  plans[key] = JSON.parse(readFileSync(p.path))
  assert(p.cost <= p.budget)
}
for (const id of [0, 3, 4, 8, 9, 10]) {
  const expected = structuredClone(plans['O' + id])
  if (id === 3) expected.rules[1].if = 0
  else expected.rules[0].group = ['guard', 'pike', 'bow', 'lance', 'rider']
  assert.deepEqual(plans['D' + id], expected)
}
const { rules: r, program: p } = structuredClone(plans.E4)
assert.equal(p.pop()[0], 'm12')
r[2].at = [-19, 0]
assert.deepEqual([r, p], [plans.D4.rules, plans.D4.program])
const chase = structuredClone(plans.P1)
chase.rules[4].target = 'nearest'
assert.deepEqual(chase.rules, plans.O1.rules)
assert.deepEqual(chase.program, plans.O1.program)
const ledger = readFileSync(dir + 'ledger.ndjson', 'utf8')
  .trim()
  .split('\n')
  .map((x) => JSON.parse(x))
const rows = read('main.json').concat(read('extra.json'))
assert.equal(rows.length, 17)
const splits = { late: [], probe: [] }
let count = 0,
  reports = 0
const summary = {}
for (const [i, row] of rows.entries()) {
  const b = blocks[i]
  assert.equal(row.id, b.id)
  assert(row.mirror)
  const group = b.id.split('-')[0]
  for (const swap of [false, true]) {
    const variants = swap ? row.swap : row.forward
    const diffs = swap ? row.reverseComparisons : row.comparisons
    assert.deepEqual(Object.keys(diffs), b.contrasts)
    for (const d of Object.values(diffs)) {
      assert(d.prefixOK && d.command === d.state && d.prefixThrough === d.command - 1)
      assert(!d.event || d.event >= d.command)
      assert.equal(d.first.ordinaryAction.length + d.first.ordinaryMotion.length, 0)
      splits[group === 'late' ? 'late' : 'probe'].push(d)
    }
    assert.deepEqual(Object.keys(variants), Object.keys(b.cases))
    for (const [k, g] of Object.entries(variants)) {
      const ids = b.cases[k].slice()
      if (swap) ids.reverse()
      assert.deepEqual(ledger[count], { n: count + 1, block: b.id, variant: k, swap, ids, manifest: fp })
      count++
      assert.deepEqual(
        g.sides.map((v) => v.key),
        ids,
      )
      const last = g.samples.at(-1)
      if (group === 'late') {
        for (const side of g.sides) {
          const cut = read('history.json').cut[Number(side.key.slice(1))]
          assert.equal(side.late, side.key.startsWith('O') ? cut.after * manifest.hz + 1 : null)
        }
      }
      assert.equal(last.tick, g.tick)
      assert.equal(
        g.reason,
        g.winner >= 0 ? 'commander' : last.teams.every((u) => !u.lord) ? 'both' : 'timeout',
      )
      if (g.reason === 'timeout') assert.equal(g.tick, manifest.limit)
      if (swap) {
        const a = row.forward[k]
        assert.equal(g.tick, a.tick)
        assert.equal(g.reason, a.reason)
        assert.equal(g.winner, a.winner < 0 ? -1 : 1 - a.winner)
        continue
      }
      const key = group + '-' + k
      const s = (summary[key] ??= { wins: 0, losses: 0, both: 0, timeout: 0, points: 0 })
      s[g.winner < 0 ? g.reason : g.winner ? 'losses' : 'wins']++
      s.points += g.winner < 0 ? 1 : g.winner ? 0 : 3
      const path = dir + 'main/' + row.id + '-' + k + '.json'
      if (existsSync(path)) {
        const {
          seed,
          plans: actual,
          version,
          movementVersion,
          counts,
          slopes,
          rankTurns,
          rankReturn,
          rankMerge,
          bypass,
          ...state
        } = JSON.parse(readFileSync(path))
        assert.equal(seed, b.seed)
        assert.deepEqual(
          actual,
          ids.map((id) => plans[id]),
        )
        assert.deepEqual(counts, [manifest.fields[b.field], manifest.fields[b.field]])
        assert.deepEqual([version, movementVersion, slopes], [10, 1, false])
        assert.equal(json(state), g.report)
        assert.equal(json(state.events), g.events)
        reports++
      }
    }
  }
}
assert.equal(ledger.length, count)
assert.equal(reports, 4)
assert.equal(count, 90)
for (const [kind, ds] of Object.entries(splits))
  console.log(kind, {
    pairs: ds.length,
    action: ds.filter((d) => d.action === d.command).length,
    ordinaryRaw: ds.filter((d) => d.first.ordinaryRaw.length).length,
  })
const { pins, runs, swap } = read('repeat-input.json')
for (const [f, h] of Object.entries(pins)) assert.equal(digest(dir + f), h, f)
const repeats = read('repeat-results.json')
const starts = readFileSync(dir + 'repeat.ndjson', 'utf8')
  .trim()
  .split('\n')
  .map((x) => JSON.parse(x))
assert.deepEqual([runs.length, repeats.length, starts.length, swap], [8, 8, 8, false])
for (const [i, { id, k, state, events }] of runs.entries()) {
  assert.deepEqual(starts[i], { n: count + i + 1, id, k, swap, manifest: fp })
  const g = rows.find((r) => r.id === id).forward[k]
  assert.deepEqual([g.report, g.events], [state, events])
  const v = repeats[i]
  assert.deepEqual(
    [v.id, v.k, v.matched, v.terminal],
    [id, k, true, { winner: g.winner, reason: g.reason, tick: g.tick }],
  )
}
console.log({
  runs: count,
  groups: count / 2,
  reports,
  repeats: starts.length,
  total: count + starts.length,
  manifest: fp,
})
console.table(summary)
