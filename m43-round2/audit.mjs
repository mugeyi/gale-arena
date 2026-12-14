// Offline file audit only. No imports of simulation or strategy execution.
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const dir = 'm43-round2/'
const read = (f) => JSON.parse(readFileSync(dir + f))
const sha = (v) => createHash('sha256').update(v).digest('hex')
const digest = (f) => sha(readFileSync(dir + f))
const hash = (v) => sha(JSON.stringify(v))
const m = read('manifest.json'),
  pin = digest('manifest.json')
for (const [file, h] of Object.entries({ ...m.engine, ...m.code }))
  assert.equal(sha(readFileSync(file)), h, file)
assert.equal(hash(m.engine), m.engineHash)
const plans = {}
for (const [k, p] of Object.entries(m.files)) {
  assert.equal(digest(p.file), p.sha256)
  assert(p.cost <= p.budget)
  plans[k] = read(p.file)
}
for (const k of ['G0', 'GP', 'GS']) {
  const p = structuredClone(plans[k])
  p.name = plans.D4.name
  p.rules[3] = plans.D4.rules[3]
  assert.deepEqual(p, plans.D4)
}
for (const k of ['A', 'B', 'C', 'D']) {
  const p = structuredClone(plans[k])
  for (const j of [1, 2, 4, 5, 6, 7, 8, 9, 10, 11]) assert.deepEqual(p.rules[j], plans.A.rules[j])
  assert.deepEqual(p.program, plans.D4.program)
  for (const j of [0, 3]) {
    assert.deepEqual(p.rules[j].slice, [10, 14])
    if (k === 'D') {
      assert.equal(p.rules[j].kitPolicy, 'preferSidearm')
      delete p.rules[j].kitPolicy
    }
  }
  if (k === 'D') assert.deepEqual(p.rules, plans.C.rules)
}
const rows = read('screen.json').concat(existsSync(dir + 'slope.json') ? read('slope.json') : [])
const log = readFileSync(dir + 'starts.ndjson', 'utf8')
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))
let n = 0,
  archives = 0
const summary = {}
assert([12, 14].includes(rows.length))
for (const [i, r] of rows.entries()) {
  const b = m.blocks[i]
  assert(r.mirror && r.id === b.id)
  const common = Math.min(...Object.values(r.forward).map((v) => v.tick))
  for (const swap of [false, true]) {
    const games = swap ? r.swap : r.forward
    assert.deepEqual(Object.keys(games), Object.keys(b.cases))
    for (const [key, field] of Object.entries(b.cases)) {
      const ids = [key, b.opponent],
        fields = [field, b.right]
      if (swap) {
        ids.reverse()
        fields.reverse()
      }
      const g = games[key],
        f = r.forward[key]
      assert.deepEqual(log[n], {
        n: n + 1,
        commit: log[0].commit,
        pin,
        block: b.id,
        key,
        swap,
        ids,
        fields,
      })
      n++
      assert.equal(g.traceHash, digest(g.file))
      const tr = read(g.file)
      assert.deepEqual(tr.snapshots.at(-1), g.end)
      assert.deepEqual(
        tr.snapshots.find((s) => s.tick === common),
        g.common,
      )
      assert.equal(g.tick, g.end.tick)
      assert.equal(g.reason, f.reason)
      assert.equal(g.winner, swap && f.winner >= 0 ? 1 - f.winner : f.winner)
      for (const [t, list] of tr.initial.entries()) {
        const roster = m.roster[t ? b.right : field]
        assert.deepEqual(
          list.map((x) => x[1]),
          [...roster, 1].flatMap((v, j) => Array(v).fill(j)),
        )
      }
      if (swap) {
        const orig = read(f.file)
        for (const k of ['initial', 'opening', 'guard', 'snapshots', 'orders', 'avoid', 'cross'])
          assert.deepEqual(tr[k], orig[k], r.id + key + k)
        continue
      }
      const group = b.topic + '-' + key
      const s = (summary[group] ??= { win: 0, loss: 0, both: 0, timeout: 0, points: 0 })
      s[g.winner < 0 ? g.reason : g.winner ? 'loss' : 'win']++
      s.points += g.winner < 0 ? 1 : g.winner ? 0 : 3
      if (m.archiveForward.includes(r.id)) {
        assert.equal(g.archiveHash, digest(g.archive))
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
        } = read(g.archive)
        assert.deepEqual([seed, version, movementVersion, slopes], [b.seed, 10, 1, b.slopes])
        assert.deepEqual(
          counts,
          fields.map((q) => m.roster[q]),
        )
        assert.deepEqual(
          actual,
          ids.map((k) => plans[k]),
        )
        assert.equal(hash(state), g.report)
        assert.equal(hash(state.events), g.events)
        archives++
      }
    }
  }
}
assert.equal(n, log.length)
assert.equal(archives, 7)
console.log({ pin, commit: log[0].commit, n, pairs: n / 2, archives })
console.table(summary)
