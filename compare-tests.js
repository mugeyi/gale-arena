// Custom spectator settings go through the same validator and simulator.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { init, step, report, finish } from './sim.js'
import { plans, presets } from './orders.js'
import { inspectPlan, mirror } from './arena.js'
import { prepareComparison } from './compare-setup.js'
import {
  compareTrack,
  diffMoments,
  verifySwap,
  firstDifference,
  personTag,
  gearTag,
  commandTag,
} from './compare-track.js'
import { playExample } from './wheel-cases.js'
import { screenRecording } from './wheel-frames.js'
import { kitPlan } from './riding-display.js'
import { recording } from './replay.js'
const read = (f) => JSON.parse(readFileSync(f + '.json'))
const base = {
  seed: 173,
  field: 'standard',
  slopes: false,
  entries: [plans[1], plans[1], plans[4]],
  prefs: [{}, {}],
}
for (const change of [
  { camp: '1' },
  { camp: null },
  { camp: -1 },
  { camp: 2 },
  { seed: -1 },
  { seed: 1.5 },
  { seed: 2 ** 32 },
  { seed: '7' },
  { field: '__proto__' },
  { field: 'dune' },
  { slopes: 1 },
  { result: {} },
  { entries: [plans[1]] },
  { prefs: [{ guard: 'preferPrimary' }, {}] },
  { prefs: [{}, { lance: 'skip' }] },
  { prefs: [{}, null] },
  { prefs: [{ rider: true }, {}] },
  ...[
    { ...plans[0], name: '\u202e隐蔽' },
    { ...plans[0], role: 'red' },
    { ...plans[1], rules: new Array(129).fill(plans[1].rules[0]) },
    { name: '拒绝', rules: [{ group: '*', mode: 'attack', if: ['>', 'it.horse', 0] }] },
    { name: '拒绝', rules: [{ group: '*', mode: 'attack', score: 'it.cmd' }] },
  ].map((p) => ({ entries: [p, plans[1], plans[4]] })),
])
  await assert.rejects(() => prepareComparison({ ...base, ...change }))
console.log('PASS setup validation, no hidden inputs or arbitrary programs')
await prepareComparison({...base,entries:[{...plans[1],rules:new Array(35).fill(plans[1].rules[0])},plans[1],plans[4]]})
const fresh = JSON.stringify(base)
const variants = [
  {},
  { prefs: [{}, { lance: 'preferPrimary' }] },
  { seed: 0, entries: [read('mount-plan'), read('wheel-plan'), plans[11]], slopes: true },
  {
    seed: 4294967295,
    entries: [plans[9], plans[2], read('bow-plan')],
    prefs: [{ rider: 'preferSidearm' }, {}],
  },
  {
    seed: 5147,
    entries: [read('wheel-plan'), plans[1], read('ride-plan')],
    prefs: [{}, { bow: 'preferSidearm' }],
  },
  { seed: 7901, slopes: true, entries: [plans[3], plans[1], plans[7]] },
]
for (const [i, change] of variants.entries()) {
  const input = { ...base, field: Object.keys(presets)[i], ...change }
  const entry = await prepareComparison(input)
  const inverse = await prepareComparison({ ...input, camp: 1 })
  assert.equal(entry.camp, 0)
  assert.equal(inverse.camp, 1)
  assert.deepEqual(inverse.entries, entry.entries)
  const [a, b, blue] = entry.entries
  const own = [a, b]
  const tracks = [],
    swapped = []
  for (const side of [0, 1]) {
    const candidate = kitPlan(input.entries[side], input.prefs[side])
    assert.deepEqual(await inspectPlan(candidate), entry.details[side])
    const roster = presets[input.field]
    const test = (red, opponent) =>
      init(input.seed, red, opponent, roster, roster, false, false, true, true, input.slopes)
    const baseline = test(candidate, input.entries[2])
    const q = compareTrack(playExample(entry, !!side), side ? screenRecording : recording, !!side)
    assert.equal(q.people.size, 50)
    while (!baseline.result) {
      step(baseline)
      q.advance()
      assert.equal(q.b.tick, baseline.tick)
    }
    assert.deepEqual(report(q.b), report(baseline))
    assert.deepEqual(report(q.tape.seek(q.b.tick)), report(baseline))
    const reversed = finish(test(blue, own[side]))
    mirror(baseline, reversed)
    const other = compareTrack(playExample(inverse, !!side), screenRecording, !!side, inverse.camp)
    while (!other.advance()) {}
    assert.deepEqual(report(other.b), report(reversed))
    assert.deepEqual(report(other.tape.seek(reversed.tick)), report(reversed))
    assert.equal(other.people.size, 50)
    swapped.push(other)
    for (const [id, r] of q.people) {
      const u = q.b.units[id]
      assert(!u.team)
      assert.equal(r.pace.length, q.b.tick + 1)
      assert.equal(r.pace[0], 0)
      if (u.dead) {
        assert(r.pace.slice(u.dead).every((v) => v == null))
        assert(r.events.some((e) => e.type === 'death' && e.at === u.dead))
      }
      assert.equal(
        r.hits.length,
        q.b.events.filter((e) => e[2] === id && e[1] !== 'end' && (e[4] || e[7])).length,
      )
      for (const tag of [personTag(u), gearTag(u, q.b.tick), commandTag(u)])
        assert(tag && !tag.includes('undefined'))
    }
    tracks.push(q)
  }
  verifySwap(tracks, swapped)
  verifySwap(swapped, tracks)
  const subject = firstDifference(tracks)
  assert.equal(firstDifference(swapped), subject + 50)
  if (i === 0) {
    const altered = swapped[1].people.get(subject + 50)
    altered.flags[3] ^= 1
    assert.throws(() => verifySwap(tracks, swapped), /轨迹不符/)
    altered.flags[3] ^= 1
    const events = swapped[0].b.events
    const last = events.pop()
    assert.throws(() => verifySwap(tracks, swapped), /事件不符/)
    events.push(last)
    verifySwap(tracks, swapped)
  }
  assert(Number.isInteger(subject) && subject >= 0 && subject < 50)
  for (const [id] of tracks[0].people) {
    const moments = diffMoments(tracks, id)
    const { areas, beginning, cutoff, entries } = moments
    const mirrorMoment = diffMoments(swapped, id + 50)
    assert.deepEqual(mirrorMoment.areas, areas)
    assert.deepEqual(mirrorMoment.entries, entries)
    assert.equal(mirrorMoment.beginning, beginning)
    assert(beginning >= 0 && beginning <= cutoff)
    assert.equal(cutoff, Math.max(...tracks.map((q) => q.b.tick)))
    assert.deepEqual(entries.at(-1), ['终局', cutoff])
    assert.deepEqual(entries[0], ['开局', 0])
    for (const [k, e] of entries.entries()) if (k) assert(e[1] > entries[k - 1][1])
    if (!i) assert.equal(areas.length, 0)
    for (const area of areas) {
      assert(area.from < area.to && area.to <= Math.min(...tracks.map((q) => q.b.tick)) + 1)
      for (const q of tracks) assert(!q.b.units[id].dead || q.b.units[id].dead >= area.to)
    }
  }
  if (!i) assert.deepEqual(report(tracks[0].b), report(tracks[1].b))
  const m = diffMoments(tracks, subject)
  console.log(
    'PASS',
    input.field,
    entry.seed,
    subject,
    m.first,
    m.gear,
    tracks.map((q) => q.b.tick),
  )
}
assert.equal(JSON.stringify(base), fresh)
console.log(
  'PASS all rosters, 1200 tracks, duplicate, two-way mirror checks, full terminal states and negative controls',
)
