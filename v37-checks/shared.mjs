// Use only the V34 organizer's published handoff. This is not cup verification.
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { sha } from '../kit-manifest.mjs'
const dir = resolve('.experiments/ai-evaluation/v34/2026-12-24-r1/shared')
const inputs = {}
function read(key) {
  const bytes = readFileSync(join(dir, key))
  inputs[key] = sha(bytes)
  return bytes.toString('utf8')
}
const table = read('TABLES.md').split('## 五稿')[0]
const scores = [...table.matchAll(/\| [A-F] \| (\d+)\/(\d+)\/(\d+) \| (\d+) \|/g)]
assert.equal(scores.length, 6)
let games = 0,
  draws = 0,
  points = 0
for (const [, w, d, l, p] of scores) {
  assert.equal(+w + +d + +l, 360)
  assert.equal(+w * 3 + +d, +p)
  games += 180
  draws += d / 2
  points += +p
}
assert.deepEqual([games, draws, points], [1080, 204, 3036])
assert.match(read('UPGRADES.md'), /超时 202 与双亡 2 分开，孤帅超时为零/)
assert.equal(202 + 2, draws)
const metrics = JSON.parse(read('metrics.json'))
let ready = 0,
  issued = 0
const near = {}
for (const v of Object.values(metrics)) {
  assert.equal(v.firstLast.length, 2)
  for (const x of v.firstLast) {
    ready += x.ready
    issued += x.issued
  }
  assert.equal(
    v.firstLast[0].steps + v.firstLast[1].steps,
    Object.values(v.near).reduce((a, b) => a + b, 0),
  )
  for (const [reason, n] of Object.entries(v.near)) near[reason] = (near[reason] ?? 0) + n
}
const steps = Object.values(near).reduce((a, b) => a + b, 0)
assert.equal(ready, issued)
assert.deepEqual([steps, near.cooldown, near.move], [561129, 285338, 88])
assert.match(read('TRACE.md'), /首末签 360 组/)
const { sides, records } = JSON.parse(read('cases.json'))
const pairs = Object.groupBy(sides, (x) => x.sample)
assert.equal(Object.keys(pairs).length, 17)
for (const [a, b] of Object.values(pairs)) {
  assert.equal(a.side, b.opponent)
  assert.equal(b.side, a.opponent)
  assert.equal(a.end, b.end)
}
const [start, shot, hit, next] = records.Xdaa56b8
assert.deepEqual(
  [
    start.t,
    start.actual,
    shot.events[0],
    hit.events[0],
    hit.execution.target,
    next.t,
    next.feedback.lastDamage,
  ],
  [519, 49, [534, 'fire', 76, 49], [552, 'arrow', 76, 49, 14], 7, 560, 14],
)
const mounted = JSON.parse(read('mounted.json'))
assert.equal(new Set(mounted.map((m) => m.sample)).size, 6)
for (const m of mounted) {
  assert.equal(m.t, 443)
  assert.deepEqual(m.events[0].slice(0, 5), [446, 'charge', 30, 99, 43])
}
assert.deepEqual(
  records.X3ee867b.slice(0, 4).map((x) => [x.t, x.why]),
  [
    [667, 'move'],
    [668, 'move'],
    [669, 'move'],
    [670, 'started'],
  ],
)
const timeouts = ['Xae1b2d6', 'Xc5ff2a6'].map((k) =>
  pairs[k].map((x) => [x.end, x.alive, x.starts]),
)
assert.deepEqual(timeouts, [
  [
    [2400, 4, 22],
    [2400, 32, 7],
  ],
  [
    [2400, 8, 0],
    [2400, 26, 0],
  ],
])
const evidence = {
  inputs,
  all: { games, draws, points, reported: { timeout: 202, both: 2, soloTimeout: 0 } },
  firstLast: { games: 360, ready, issued, steps, near },
  extracts: {
    pairs: 17,
    mounted: 6,
    timeouts,
    shot: [519, 534, 552, 560],
    charge: [443, 446],
    move: [667, 670],
  },
}
mkdirSync('.work', { recursive: true })
const root = mkdtempSync(resolve('.work/v37-shared-'))
writeFileSync(join(root, 'shared.json'), JSON.stringify(evidence, null, 2) + '\n')
console.log('PASS', root)
