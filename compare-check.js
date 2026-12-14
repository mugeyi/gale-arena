// Rebuild the trials behind the saved browser checks in plain Node. This test
// does not launch a browser, write data, sample frames or accept a saved world.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { plans, presets } from './orders.js'
import { init, finish, report } from './sim.js'
import { recording, restore } from './replay.js'
import { inspectPlan, mirror } from './arena.js'
import { compareTrack, diffMoments, firstDifference, verifySwap } from './compare-track.js'
import { prepareComparison, sampleInput } from './compare-setup.js'
import { playExample } from './wheel-cases.js'
const get = (file) => JSON.parse(readFileSync('mounts-v24/' + file + '.json'))
const read = (file) => get('compare/' + file)
const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const mark = (s) => ({ state: digest(s), events: digest(s.events) })
const packet = (b) => mark(report(b))
const ui = read('web'),
  match = read('match-web')
const make = ({ seed, slopes, field }, a, b) =>
  init(seed, a, b, presets[field], presets[field], false, false, true, true, slopes)
let seen = 0
const imports = []
for (const label of ['example', 'same', 'imported', 'names']) {
  const scenarios = ui.checks.filter((e) => e.label === label)
  assert.equal(scenarios.length, 2)
  const trials = []
  for (const [i, row] of scenarios.entries()) {
    const { camp, input, summary } = row
    const spec = await prepareComparison(input)
    assert.equal(camp, spec.camp)
    assert.equal(row.mirrorStatus, i ? '两场对称' : '')
    assert.deepEqual(
      row.costs,
      spec.details.map((z) => z.cost),
    )
    if (label === 'imported' && !camp) imports.push(row)
    if (label === 'names') {
      assert.equal(spec.details[0].name, spec.details[1].name)
      assert.notEqual(spec.details[0].id, spec.details[1].id)
    }
    const pair = [0, 1].map((side) => {
      const a = spec.entries[side],
        foe = spec.entries[2]
      const b = camp ? make(input, foe, a) : make(input, a, foe)
      const track = compareTrack(b, recording, side, camp)
      while (!track.advance()) {}
      assert.deepEqual(summary[side], { tick: b.tick, result: b.result, events: b.events.length })
      assert.equal(b.units.length, 100)
      return track
    })
    assert.deepEqual(
      pair.map((t) => packet(t.b)),
      row.expected,
    )
    assert.equal(firstDifference(pair), row.suggested)
    const visited = new Set()
    for (const { who, t, hashes } of row.seen) {
      assert.equal(pair[0].b.units[who].team, camp)
      visited.add(pair[0].b.units[who].k)
      assert(Number.isInteger(t) && t >= 0)
      assert.deepEqual(
        pair.map((q) => packet(q.tape.seek(t))),
        hashes,
      )
      seen++
    }
    assert.equal(visited.size, 6)
    if (label === 'same') {
      assert.deepEqual(row.expected[0], row.expected[1])
      for (const id of pair[0].people.keys()) assert.equal(diffMoments(pair, id).areas.length, 0)
    }
    if (label === 'example') {
      const focus = row.suggested
      const m = diffMoments(pair, focus)
      assert.deepEqual(m.areas, [
        { from: 221, to: 224 },
        { from: 239, to: 242 },
      ])
      assert.equal(m.hit, 210)
      for (const q of pair) {
        assert.equal(q.b.units[focus].dead, 300)
        const at = (kind) => q.b.events.find((e) => e[1] === kind && e[2] === focus)[0]
        assert.equal(at('unseated'), 261)
        assert.equal(at('on-foot'), 291)
      }
    }
    trials.push(pair)
  }
  assert.notEqual(scenarios[0].camp, scenarios[1].camp)
  assert.deepEqual({ ...scenarios[0].input, camp: 0 }, { ...scenarios[1].input, camp: 0 })
  assert.equal(scenarios[0].suggested % 50, scenarios[1].suggested % 50)
  verifySwap(trials[0], trials[1])
  console.log(
    'PASS',
    label,
    scenarios.map((q) => q.summary.map((t) => t.tick)),
  )
}
assert.equal(ui.checks.length, 8)
assert.equal(ui.rejects.length, 7)
assert.equal(ui.sizes.length, 33)
for (const profile of ui.sizes) {
  assert(!profile.dx && !profile.dy && !profile.dialogX && !profile.dialogY && !profile.clips.length)
  assert(profile.canvases.every(([w, h]) => w > 0 && h > 0))
}
assert.equal(ui.errors.length, 0)
assert.equal(imports.length, 1)
const entries = []
for (const [i, n] of ['A', 'B'].entries()) {
  const plan = read('export-' + n)
  const restored = restore(read('replay-' + n)).b
  assert.deepEqual(imports[0].input.entries[i], plan)
  assert.deepEqual(restored.plans[0], plan)
  assert.deepEqual(imports[0].expected[i], packet(restored))
  assert.deepEqual(match.archives[i], { n, ...packet(restored) })
  assert.deepEqual(match.scores[i], await inspectPlan(plan))
  entries.push(plan)
}
const direct = [0, 1].map((swap) => {
  const b = finish(make(imports[0].input, entries[swap], entries[1 - swap]))
  assert.deepEqual(match.matches[swap], {
    swap,
    ...packet(b),
    tick: b.tick,
    result: b.result,
    count: b.events.length,
  })
  return b
})
mirror(...direct)
assert.equal(match.denials.length, 9)
assert.equal(match.missing.length, 3)
for (const entry of match.missing) assert.deepEqual(entry, packet(init(17, plans[0], plans[1])))
assert.equal(match.resultSizes.length, 10)
assert.equal(match.navigation.length, 25)
for (const entry of match.navigation) assert(entry.reachable && !entry.overlap)
assert.equal(match.sizes.length, 10)
assert.equal(match.errors.length, 0)
assert.equal(match.narrow.length, 2)
for (const row of match.narrow) assert.deepEqual(row.covered, [])
for (const size of match.sizes) {
  assert.equal(size.dx, 0)
  assert.equal(size.clipped.length, 0)
  assert(size.overlap <= 1 && size.bottom > 0)
  if (size.width >= 390) assert(size.kit >= 110)
}
for (const size of match.resultSizes) {
  assert.deepEqual(size.hits, [true, true, true, true, true])
  assert.equal(size.phase, 0)
  assert.deepEqual(size.covered, [])
  assert.equal(size.summaryReturns, 2)
  assert(size.buttons >= -0.5 && size.boundary >= 0 && !size.dx)
}
console.log(
  'PASS',
  seen,
  'browser snapshot pairs, 16 terminal states and streams, 2 exported strategies, 2 full reversed games, 2 imported reports and 3 unavailable sessions',
)
const cache = get('wheel/cache'),
  fixed = get('wheel/web'),
  bars = get('control/bars')
assert.equal(cache.length, 10)
for (const [i, q] of cache.entries()) {
  assert.equal(q.right, Boolean(i % 2))
  assert.deepEqual({ state: q.end, events: q.events }, fixed.checks[i >> 1].actual[i % 2])
}
for (const [key, n] of Object.entries({ states: 13225, samples: 122051, jumps: 438 }))
  assert.equal(
    cache.reduce((s, q) => s + q[key], 0),
    n,
  )
assert.equal(bars.errors.length, 0)
const corrected = bars.rows.filter((s) => !s.old)
assert.equal(corrected.length, 12)
for (const r of corrected)
  for (const x of r.data) {
    assert(x.commanderGap > 0 && x.textOverflow === 0 && x.clearBottom >= 0)
  }
console.log(
  'PASS 33 comparison layouts, 10 draft and 10 result layouts, 12 army panels and playback summaries',
)
const live = read('live')
assert.deepEqual([live.route, live.camp, live.errors], ['kit-ridge', 1, []])
const sample = await prepareComparison({ ...sampleInput(live.route), camp: live.camp })
const kit = read('kit-web').rows.find((q) => q.slug === live.route).camps[live.camp]
assert.deepEqual([live.subject, live.first], [kit.who, kit.gear])
assert.deepEqual(live.final, kit.final)
for (const i of [0, 1]) {
  const b = playExample(sample, Boolean(i))
  if (i) assert.equal(packet(b).state, live.t0)
  finish(b)
  assert.deepEqual({ ...packet(b), count: b.events.length }, live.final[i])
  if (i) {
    assert.deepEqual(b.result, live.result)
    assert.deepEqual([b.tick - 100, false], live.replay)
  }
}
console.log('PASS 25 navigation widths, return to summary, and local launch through swapped B')
