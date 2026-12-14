// A policy-only holdout, separate from the 144 design pairs and release seeds.
// Both entries derive from the same orders. The only difference is the
// requested role's preference. Formation order, target and quotas stay fixed.
import { Worker, workerData, isMainThread, parentPort } from 'node:worker_threads'
import assert from 'node:assert/strict'
import { writeFileSync, readFileSync } from 'node:fs'
import { kitPlan } from './riding-display.js'
import { plans, presets } from './orders.js'
import { api, rules, format, prepare, pair, standings } from './baseline-v23/arena.js'
const riding = process.argv.includes('--rider')
const role = riding ? 'rider' : 'bow'
const prefix = 'bows-v23/' + (riding ? 'rider-' : '')
const ids = [0, 1, 2, 6, 9, 11]
const seeds = [727, 1387, 22003, 50923]
const sets = ids.flatMap((id) => [false, true].map((slopes) => ({ id, slopes })))
const fieldNames = Object.keys(presets)
const specFor = ({ id, slopes }) => {
  const p = plans[id]
  const q = kitPlan(p, { [role]: 'preferSidearm' })
  assert.equal(p.rules.length, q.rules.length)
  const copy = structuredClone(q.rules)
  for (const r of copy) {
    if (r.group === role) delete r.kitPolicy
    delete r.kitByRole
  }
  assert.deepEqual(copy, p.rules)
  return { format, api, rules, entries: [p, q], seeds, fields: fieldNames, slopes }
}
const filename = ({ id, slopes }) => prefix + 'holdout-' + id + (slopes ? '-hill' : '') + '.json'
if (!isMainThread) {
  for (const task of workerData) {
    const { spec, players, jobs } = await prepare(specFor(task))
    const rows = []
    for (const job of jobs) rows.push(await pair(spec, job))
    const cup = { spec, players, rows, table: standings(players, rows) }
    writeFileSync(filename(task), JSON.stringify(cup, null, 2) + '\n')
    parentPort.postMessage(task)
  }
} else {
  if (!process.argv.includes('--check'))
    await Promise.all(
      Array.from(
        { length: 3 },
        (_, idx) =>
          new Promise((ok, fail) => {
            const w = new Worker(new URL(import.meta.url), {
              argv: riding ? ['--rider'] : [],
              workerData: sets.filter((_, i) => i % 3 === idx),
            })
            w.on('message', (v) => console.log(filename(v)))
            w.on('error', fail)
            w.on('exit', (c) => (c ? fail(Error('worker ' + c)) : ok()))
          }),
      ),
    )
  const all = []
  for (const task of sets) {
    const cup = JSON.parse(readFileSync(filename(task)))
    const { spec, players, jobs } = await prepare(specFor(task))
    assert.deepEqual(spec, cup.spec)
    assert.deepEqual(players, cup.players)
    assert.deepEqual(standings(players, cup.rows), cup.table)
    assert.deepEqual(
      jobs,
      cup.rows.map(({ i, j, seed, field }) => ({ i, j, seed, field })),
    )
    for (const r of cup.rows) all.push({ ...task, ...r })
  }
  function score(rows) {
    const w = [1, -1, 0].map((x) => rows.filter((r) => r.winner === x).length)
    return {
      games: rows.length,
      earlyWDL: w,
      cuts: [0, 1].map((s) => rows.reduce((n, r) => n + r.sides[s].bows[role].hits, 0)),
      both: rows.filter((r) => r.reason === 'both').length,
      timeout: rows.filter((r) => r.reason === 'timeout').length,
    }
  }
  const result = {
    seeds,
    whole: score(all),
    plans: ids.map((id) => ({ id, ...score(all.filter((r) => r.id === id)) })),
    fields: fieldNames.map((field) => ({ field, ...score(all.filter((r) => r.field === field)) })),
  }
  console.log(result.whole)
  assert.equal(all.length, 288)
  const f = prefix + 'preference-holdout.json'
  if (process.argv.includes('--check')) assert.deepEqual(result, JSON.parse(readFileSync(f)))
  else writeFileSync(f, JSON.stringify(result, null, 2) + '\n')
}
