import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { plans, formations } from './orders.js'
import { init, finish, report } from './sim.js'
import { createHash } from 'node:crypto'
const read = (name) => JSON.parse(readFileSync(name + '.json'))
const key = (r) => [r.strategy, r.a, r.b, r.seed].join('/')
const tables = []
for (const fresh of [false, true]) {
  const suffix = fresh ? '-fresh' : ''
  const base = read('balance' + suffix)
  if (!fresh)
    assert.deepEqual(
      base.map(({ red, blue, ...r }) => r),
      read('baseline-v16/original-control'),
    )
  for (const [variant, bows] of [
    ['', formations.bows],
    ['-line', [14, 12, 18, 3, 2]],
    ['-mixed', [14, 12, 14, 5, 4]],
  ]) {
    const rows = variant ? read('balance' + variant + suffix) : base.filter((r) => r.b === 'bows')
    assert.equal(rows.length, 48)
    assert.equal(new Set(rows.map(key)).size, 48)
    const match = new Set(base.map(key))
    for (const r of rows) {
      assert(match.has(key(r)) && r.b === 'bows')
      assert.deepEqual(r.red, formations[r.a])
      assert.deepEqual(r.blue, bows)
      assert(r.seed >= (fresh ? 1101 : 1001) && r.seed <= (fresh ? 1104 : 1004))
    }
    const wins = rows.filter((r) => r.winner === 'bows')
    tables.push({
      fresh,
      variant,
      win: wins.length,
      draw: rows.filter((r) => !r.winner).length,
      byPlan: [0, 1, 5, 11].map((i) => wins.filter((r) => r.strategy === i).length).join('/'),
    })
  }
}
console.table(tables)
const league = read('league')
assert.equal(league.length, 78)
for (const { i, j, log } of league) {
  assert.equal(log.length, 12)
  for (const r of log) {
    assert.equal(r.winner < 0 ? -1 : 1 - r.winner, r.swap.winner)
    assert.equal(r.tick, r.swap.tick)
    assert.equal(r.reason, r.swap.reason)
  }
}
const perf = read('performance-m1')
assert.equal(perf.runs.length, 2)
assert.equal(perf.info.width, 1920)
assert.equal(perf.info.height, 1080)
const b = report(finish(init(17, plans[0], plans[1])))
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
for (const r of perf.runs) {
  assert.equal(r.stateHash, hash(b))
  assert.equal(r.eventsHash, hash(b.events))
  assert(r.frames100 > 0 && r.firstEvent < 234 && r.fps100 >= 60)
}
const runs = read('m1-browser').results
assert.equal(runs.length, 2)
for (const { a, b, tick, winner, events } of runs) {
  const s = finish(init(901, plans[a], plans[b], undefined, undefined, false, false, true, true, true))
  assert.equal(s.tick, tick)
  assert.equal(s.result.winner, winner)
  assert.equal(s.events.length, events)
}
console.log('PASS M1 saved matchup coverage, league mirrors and local performance report checks')
