import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { step, report, init } from './sim.js'
import { plans, presets, retainRanks } from './orders.js'
import { trial, start, end, measure, distance } from './passage-trial.js'
import { archive, restore } from './replay.js'

const frozen = JSON.parse(readFileSync('passage-before.json'))
const source = JSON.parse(readFileSync(frozen.source)).rows
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const round = (n) => +n.toFixed(4)
const keyTicks = [370, 390, 391, 422, 439, 448, 468, 480, 600]
const flip = (id) => (id + 50) % 100
function mirroredEvents(b, swap) {
  return b.events
    .map(([t, k, i, j, ...rest]) =>
      JSON.stringify([
        t,
        k,
        swap ? flip(i) : i,
        swap && Number.isInteger(j) ? flip(j) : j,
        ...rest,
      ]),
    )
    .sort()
}
const results = []
const primary = {}
// Rotate a small grid with unrelated IDs. Test retention, lateral order,
// and fallback before applying the much larger recorded examples.
{
  const rule = { mode: 'hold', cols: 2, at: [3, 2], face: 90 }
  const slots = [
    [1, 0],
    [-1, 0],
    [1, -2],
    [-1, -2],
  ]
  const commands = slots.map(([ox, oz], i) => ({
    id: 10 + i,
    group: 5,
    face: Math.PI / 2,
    ox,
    oz,
    x: 3 + ox,
    z: 2 + oz,
    target: 70 + i,
  }))
  const own = new Map(commands.map((c) => [c.id, { x: c.id, z: 0, cmd: null }]))
  own.get(12).cmd = commands[1]
  own.get(13).cmd = commands[0]
  for (const patch of [
    { mode: 'move' },
    { shape: 'wedge' },
    { wheel: 30 },
    { anchor: 'lord' },
    { at: ['m0', 2] },
  ]) {
    const copy = structuredClone(commands)
    assert.equal(retainRanks(copy, own, { ...rule, ...patch }), false)
    assert.deepEqual(copy, commands)
  }
  const copy = structuredClone(commands)
  assert.ok(retainRanks(copy, own, rule))
  assert.deepEqual(
    copy.map((c) => [c.ox, c.oz]),
    slots.toReversed(),
  )
  assert.deepEqual(
    copy.map((c) => c.target),
    commands.map((c) => c.target),
  )
  own.get(13).cmd = { ...commands[0], ox: 8 }
  assert.equal(retainRanks(commands, own, rule), false)
  assert.deepEqual(
    commands.map((c) => [c.ox, c.oz]),
    slots,
  )
}
function evaluate(spec, before, swap) {
  const team = +swap
  const trace = [],
    grids = [],
    positions = [],
    samples = [],
    assignments = {},
    snapshots = {}
  let stride = 0,
    prev,
    nearest = Infinity
  const run = trial(
    spec,
    before,
    swap,
    (b) => {
      const t = b.tick
      if (t < start) return
      const { members } = measure(b, team)
      const count = members.filter((u) => u.cmd.group === 9).length
      if (t === spec.join) {
        assert.equal(prev, 10)
        assert.equal(count, 16)
      }
      prev = count
      const focus = members.find((u) => u.idx === 31)
      if (t >= spec.join) {
        assert.equal(count, 16)
        for (const u of members) {
          assert.equal(u.cmd.mode, 'hold')
          assert.equal(u.cmd.group, 9)
          stride = Math.max(stride, Math.hypot(u.x - u.px, u.z - u.pz))
        }
        nearest = Math.min(
          nearest,
          ...b.units
            .filter((u) => u.hp && u.team !== team)
            .map((u) => Math.hypot(u.x - focus.x, u.z - focus.z)),
        )
        const grid = members
          .map((u) => [u.cmd.x * u.sign, u.cmd.z * u.sign, u.cmd.face, u.cmd.mode, u.cmd.group])
          .sort()
        grids.push(grid)
        if (t > spec.join)
          assert.deepEqual(
            members.map((u) => [u.cmd.x, u.cmd.z]),
            positions,
          )
        else positions.push(...members.map((u) => [u.cmd.x, u.cmd.z]))
      }
      if (spec.index !== 95) return
      if (keyTicks.includes(t))
        snapshots[t] = { state: hash(report(b)), events: hash(b.events), count: b.events.length }
      if (t === 390 || t === 391)
        assignments[t] = members.map((u) => [
          u.idx,
          u.cmd.group,
          u.cmd.x * u.sign,
          u.cmd.z * u.sign,
        ])
      if (t >= 390) {
        const other = members.find((u) => u.idx === 23)
        samples.push([
          t,
          round(focus.x * focus.sign),
          round(focus.z * focus.sign),
          round(distance(focus)),
          focus.jam,
          round(distance(other)),
          other.jam,
        ])
      }
      trace.push(
        hash(
          b.units.map((_, i) => {
            const u = b.units[swap ? flip(i) : i]
            return [
              u.x * u.sign,
              u.z * u.sign,
              u.k,
              u.hp,
              u.dead,
              u.jam,
              u.cmd?.group,
              u.cmd?.x * u.sign,
              u.cmd?.z * u.sign,
            ]
          }),
        ),
      )
    },
    false,
  )
  const { b, stats } = run
  const state600 = hash(report(b))
  const atEnd = measure(b, team)
    .live.filter((u) => u.jam > 0)
    .map((u) => [u.idx, u.cmd.group, u.jam])
  const events = mirroredEvents(b, swap)
  if (spec.index === 95) {
    if (!swap) {
      const file = archive(b)
      assert.equal(!!file.rankMerge, !before)
      assert.deepEqual(report(restore(file).b), report(b))
    }
    primary[(swap ? 'blue' : 'red') + (before ? 'Before' : 'After')] = {
      snapshots,
      assignments,
      samples,
      stats,
    }
  }
  step(b)
  if (!swap && before) {
    for (const k of ['off', 'ready', 'jam', 'army']) assert.deepEqual(stats[k], spec[k])
    assert.equal(state600, spec.state600)
    assert.equal(hash(report(b)), spec.state601)
  }
  const next = measure(b, team).members.map((u) => [u.cmd.group, u.cmd.mode])
  assert.ok(next.every(([g, mode]) => g !== 9 && mode === 'attack'))
  return {
    stats,
    grids,
    trace,
    events,
    state600,
    next,
    atEnd,
    nearest: round(nearest),
    maxStep: round(stride),
  }
}
for (const spec of frozen.cases.toReversed()) {
  const { index, seed, slopes, join } = spec
  const src = source[index]
  assert.deepEqual(
    [src.i, src.j, src.field, src.seed, src.slopes],
    [9, 11, 'infantry', seed, slopes],
  )
  const [a, b] = [true, false].map((before) => {
    const side = evaluate(spec, before, false)
    if (index === 95 || index === 65 || index === 83) {
      const other = evaluate(spec, before, true)
      for (const k of ['stats', 'grids', 'trace', 'events', 'next'])
        assert.deepEqual(side[k], other[k], k)
    }
    return side
  })
  assert.deepEqual(a.grids, b.grids)
  assert.deepEqual(a.next, b.next)
  assert.ok(b.stats.ready !== null && b.stats.ready <= end - 10)
  assert.ok(b.stats.first <= (a.stats.first ?? end))
  // The designated normal control must also hold the line no later.
  if (index === 65) assert.ok(b.stats.ready <= a.stats.ready && b.stats.jam <= a.stats.jam)
  if (a.stats.ready && b.stats.ready > a.stats.ready)
    console.warn('Later stable arrival', index, a.stats.ready, b.stats.ready)
  assert.equal(b.stats.off.length, 0)
  assert.ok(b.stats.army <= a.stats.army)
  if (index === 95) {
    assert.ok(b.stats.jam < a.stats.jam)
    assert.deepEqual(b.atEnd, [])
    for (const [key, count] of Object.entries(b.stats.byGroup))
      assert.ok(count <= a.stats.byGroup[key])
    assert.deepEqual(
      primary.redAfter.assignments[390].filter((row) => row[1] === 9),
      primary.redAfter.assignments[391].filter((row) => row[0] >= 24),
    )
    assert.ok(primary.redAfter.samples.every((s) => s[3] < 1.2))
    assert.equal(primary.redAfter.snapshots[390].state, primary.redBefore.snapshots[390].state)
  }
  const compact = (r) => ({
    ...r.stats,
    atEnd: r.atEnd,
    nearest: r.nearest,
    maxStep: r.maxStep,
    state600: r.state600,
  })
  results.push({
    index,
    seed,
    slopes,
    join,
    mirror: [95, 65, 83].includes(index),
    before: compact(a),
    after: compact(b),
  })
  console.log(
    index,
    seed,
    slopes,
    join,
    [a, b].map(({ stats: s }) => [s.ready, s.off, s.jam, s.army, s.byGroup]),
  )
}
// Ordinary transit with no returning detachment. Compare the complete reports.
const steady = () => init(4, plans[2], plans[2], presets.standard)
const a = steady(),
  b = steady()
a.legacyRanks = true
for (let t = 1; t <= 601; t++) {
  step(a)
  step(b)
  assert.deepEqual(a.units, b.units)
}
assert.deepEqual(report(a), report(b))
assert.ok(!b.rankMerge)
const control = {
  seed: 4,
  plan: plans[2].name,
  field: 'standard',
  tick: b.tick,
  hash: hash(report(b)),
}
writeFileSync(
  'passage-results.json',
  JSON.stringify(
    {
      control,
      results,
      columns: ['tick', 'x', 'z', 'distance31', 'jam31', 'distance23', 'jam23'],
      primary,
    },
    null,
    2,
  ) + '\n',
)
console.log('PASS baseline, same slots, mirrored passage, archives and ordinary transit')
