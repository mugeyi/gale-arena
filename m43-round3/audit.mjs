// Artifact-only checks. This script does not import the engine.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
const dir = 'm43-round3/'
const read = (f) => JSON.parse(fs.readFileSync(f))
const digest = (b) => createHash('sha256').update(b).digest('hex')
const hash = (v) => digest(JSON.stringify(v))
const sha = (f) => digest(fs.readFileSync(f))
const m = read(dir + 'manifest.json'),
  pin = sha(dir + 'manifest.json')
assert.equal(hash(m.engine), m.engineHash)
for (const [f, h] of Object.entries({ ...m.engine, ...m.pins })) assert.equal(sha(f), h, f)
const p = {}
for (const [k, v] of Object.entries(m.files)) {
  assert.equal(sha(v.path), v.sha256)
  p[k] = read(v.path)
  assert(v.cost <= v.budget)
}
const q = structuredClone(p.Q)
assert.equal(q.rules.splice(4, 1)[0].mode, 'move')
assert.equal(q.program.pop()[0], 'm1')
assert.deepEqual([q.rules, q.program], [p.P1.rules, p.P1.program])
const w = structuredClone(p.K)
assert.equal(w.rules.splice(12, 1)[0].mode, 'kite')
assert.deepEqual([w.rules, w.program], [p.W.rules, p.W.program])
for (const k of ['RE', 'RL', 'FE', 'FL']) {
  const v = structuredClone(k[0] === 'R' ? p.B : p.C)
  delete v.rules[0].if
  v.rules[0].until = k[1] === 'E' ? 8.5 : 27.5
  assert.deepEqual([v.rules, v.program], [p[k].rules, p[k].program])
}
const starts = fs
  .readFileSync(dir + 'starts.ndjson', 'utf8')
  .trim()
  .split('\n')
  .map((x) => JSON.parse(x))
const rows = read(dir + 'results.json')
assert.equal(rows.length, 10)
let n = 0,
  archives = 0
const score = {}
for (const [i, b] of m.blocks.entries()) {
  const row = rows[i]
  assert(row.id === b.id && row.mirror)
  if (b.topic === 'A') assert.deepEqual(row.diff, row.reverseDiff)
  const t = Math.min(...Object.values(row.forward).map((g) => g.tick))
  for (const swap of [false, true])
    for (const [key, [l, r, field]] of Object.entries(b.cases)) {
      const ids = [l, r],
        fields = [field, 'S']
      if (swap) {
        ids.reverse()
        fields.reverse()
      }
      assert.deepEqual(starts[n], {
        n: n + 1,
        commit: starts[0].commit,
        pin,
        block: b.id,
        key,
        swap,
        ids,
        fields,
      })
      n++
      const f = row.forward[key],
        g = (swap ? row.swap : row.forward)[key]
      assert.equal(sha(dir + g.file), g.sha)
      const tr = read(dir + g.file)
      assert.deepEqual(tr.snapshots.at(-1), g.end)
      assert.deepEqual(
        tr.snapshots.find((v) => v.t === t),
        g.common,
      )
      assert.equal(g.tick, g.end.t)
      for (const a of [g.end.focal, g.end.core, g.end.rider]) {
        assert(a.resumeOnce <= a.bow && a.afterBow >= a.resumeOnce && a.shots >= a.afterBow)
      }
      if (swap) {
        assert.equal(g.winner, f.winner < 0 ? -1 : 1 - f.winner)
        assert.equal(g.reason, f.reason)
        const orig = read(dir + f.file)
        for (const k of ['initial', 'threat', 'guard', 'release', 'route', 'snapshots'])
          assert.deepEqual(tr[k], orig[k], row.id + key + k)
        for (const k of ['opening', 'actions'])
          assert.deepEqual(tr[k].sort(), orig[k].sort(), row.id + key + k)
        continue
      }
      const s = (score[b.topic + '-' + key] ??= { W: 0, L: 0, both: 0, timeout: 0, points: 0 })
      s[g.winner === 0 ? 'W' : g.winner === 1 ? 'L' : g.reason]++
      s.points += g.winner === 0 ? 3 : g.winner === 1 ? 0 : 1
      if (b.save.includes(key)) {
        const file = dir + g.archive
        assert.equal(sha(file), g.archiveSha)
        const {
          version,
          movementVersion,
          plans,
          counts,
          seed,
          slopes,
          rankTurns,
          rankMerge,
          rankReturn,
          bypass,
          ...report
        } = read(file)
        assert.deepEqual(
          [version, movementVersion, plans, counts, seed, slopes],
          [10, 1, ids.map((k) => p[k]), fields.map((k) => m.fields[k]), b.seed, false],
        )
        assert.equal(hash(report), g.report)
        assert.equal(hash(report.events), g.events)
        if (b.topic === 'A' && key === 'P1') assert.deepEqual(read(file), read(m.old))
        archives++
      }
    }
}
assert.deepEqual([n, starts.length, archives], [56, 56, 6])
console.log({ commit: starts[0].commit, pin, n, archives })
console.table(score)
