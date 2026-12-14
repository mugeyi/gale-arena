// Check saved M4.2 evidence. League and experiment fingerprints cover
// simulation inputs, not the reports. Re-derive the public tables here.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { plans, presets } from './orders.js'
import { init, finish, report } from './baseline-v23/sim.js'
import { kitPlan } from './riding-display.js'
import { restore } from './replay.js'
import { checkParity } from './ride-parity.js'
import { advance } from './baseline-v23/pose-scenes.js'
import { bowDrill } from './baseline-v23/bow-scenes.js'
const out = 'bows-v23/'
const file = (f) => JSON.parse(readFileSync(f + '.json'))
const read = (f) => file(out + f)
const sha = (x) => createHash('sha256').update(x).digest('hex')
const hash = (x) => sha(JSON.stringify(x))
const add = (rows, key) => rows.reduce((v, x) => v + x[key], 0)
const two = ['bow', 'rider']
const table = (keys, value) => Object.fromEntries(keys.map((k) => [k, value(k)]))
const count = (a, f) => a.filter(f).length
const wdl = (rows, side = 0) => [side, -1, 1 - side].map((w) => count(rows, (r) => r.winner === w))
const reasons = (rows) =>
  table(['commander', 'both', 'timeout'], (k) => count(rows, (r) => r.reason === k))
const inputs = [
  'sim',
  'orders',
  'conditions',
  'cavalry',
  'local',
  'program',
  'terrain',
  'classic',
  'arena',
  'riding-display',
  'bow-study',
]
const modes = {
  before: [7, 144],
  foot: [15, 144],
  horse: [23, 144],
  after: [31, 144],
  fresh: [31, 288],
  policy: [31, 288],
  maneuver: [31, 96],
}
const key = ({ field, slopes, seed, i, j, who, pair }) =>
  JSON.stringify([field, slopes, seed, i, j, who, pair])
function studies(mode) {
  const { info, rows } = read(mode)
  const [mask, length] = modes[mode]
  assert.equal(rows.length, length)
  assert.equal(new Set(rows.map(key)).size, length)
  assert.deepEqual([info.mode, info.mask], [mode, mask])
  const folder = mode === 'before' ? 'baseline-v22/' : 'baseline-v23/'
  assert.deepEqual(
    info.inputs,
    table(inputs, (n) => sha(readFileSync((n === 'bow-study' ? 'baseline-v23/' : folder) + n + '.js'))),
    'stale ' + mode,
  )
  const seeds = mode === 'fresh' ? [2221, 3109, 4481, 7001] : [17, 53, 901, 2027]
  const fields = mode === 'fresh' ? Object.keys(presets) : ['standard', 'mounted', 'bows']
  const policy = mode === 'policy' || mode === 'maneuver'
  for (const [index, r] of rows.entries()) {
    assert.equal(index, r.index)
    assert(seeds.includes(r.seed) && fields.includes(r.field) && typeof r.slopes === 'boolean')
    if (policy) {
      const allowed =
        mode === 'policy'
          ? ['auto/preferPrimary', 'auto/preferSidearm', 'preferPrimary/preferSidearm']
          : ['attack/kite']
      assert(
        r.i === r.j && [0, 1].includes(r.i) && two.includes(r.who) && allowed.includes(r.pair.join('/')),
      )
    } else assert(r.i < r.j && [r.i, r.j].every((k) => [0, 1, 9, 11].includes(k)))
    assert.equal(r.hashes.length, 2)
    for (const p of r.hashes) {
      for (const v of [p.state, p.events]) assert.match(v, /^[a-f\d]{64}$/)
      assert(p.count > 0 && p.count === r.hashes[0].count)
    }
    assert(r.tick > 0 && r.tick <= 2400)
    assert((r.winner === -1 ? ['both', 'timeout'] : ['commander']).includes(r.reason))
    assert.equal(r.data.length, 2)
    for (const side of r.data)
      for (const who of two) {
        const x = side[who]
        for (const n of Object.values(x)) assert(Number.isSafeInteger(n) && n >= 0)
        assert.equal(x.people, presets[r.field][who === 'bow' ? 2 : 4])
        assert.equal(
          x.draw + x.exit,
          x.drawReady + x.exitReady + x.cancelDraw + x.cancelExit + x.changingAtEnd,
        )
        assert(
          x.short <= x.exit &&
            x.exit <= x.drawReady &&
            x.resumed <= x.exitReady &&
            x.personsReady <= x.people,
        )
        assert(
          x.alive3s <= x.observed3s &&
            x.observed3s <= x.sustained &&
            x.atClose <= x.nearShots &&
            x.nearShots <= x.fired,
        )
        if (!(mask & (who === 'bow' ? 8 : 16))) assert.equal(x.draw + x.cutHits + x.blocks, 0)
        if (who === 'bow') assert.equal(x.blocks, 0)
      }
  }
  console.log('PASS', mode, length, 'paired inputs and outcome rows')
  return rows
}
const runs = table(Object.keys(modes), studies)
function totals(rows, role, side) {
  const list = rows.flatMap((r) => (side == null ? r.data : [r.data[side]])).map((x) => x[role])
  return table(Object.keys(list[0]), (key) => add(list, key))
}
function outcomes(rows) {
  const contests = {}
  for (const r of rows) (contests[r.i + '-' + r.j] ??= []).push(r)
  return {
    n: rows.length,
    reasons: reasons(rows),
    wdl: table(Object.keys(contests), (s) => wdl(contests[s])),
    ...table(two, (role) => totals(rows, role)),
  }
}
const batch = table(['before', 'foot', 'horse', 'after', 'fresh'], (tag) => outcomes(runs[tag]))
for (const tag of ['foot', 'horse', 'after']) {
  const rows = runs[tag]
  assert.deepEqual(rows.map(key), runs.before.map(key))
  batch[tag].changed = count(rows, (r) => r.winner !== runs.before[r.index].winner)
  batch[tag].tickChanged = count(rows, (r) => r.tick !== runs.before[r.index].tick)
}
function variants(rows) {
  const labels = [...new Set(rows.map((x) => x.pair.join('/')))]
  return table(two, (role) =>
    table(labels, (label) => {
      const subset = rows.filter((r) => r.who === role && r.pair.join('/') === label)
      assert.equal(subset.length, 48)
      const both = [0, 1].map((side) => totals(subset, role, side))
      return {
        wdl: wdl(subset),
        reason: reasons(subset),
        ...table(
          [
            'fired',
            'arrowHP',
            'cutHits',
            'cutHP',
            'drawReady',
            'resumed',
            'blocks',
            'survived',
            'atClose',
          ],
          (k) => both.map((v) => v[k]),
        ),
      }
    }),
  )
}
function pressure(prefix) {
  const all = read(prefix + 'pressure')
  const after = read(prefix + 'after').rows
  const early = all.filter((x) => x.short)
  const ready = all.filter((x) => x.ready)
  const data = outcomes(after)
  assert.equal(all.length, data.bow.draw + data.rider.draw)
  assert.equal(ready.length, data.bow.drawReady + data.rider.drawReady)
  assert.equal(early.length, data.bow.short + data.rider.short)
  return {
    changes: all.length,
    ready: ready.length,
    short: early.length,
    shortKite: count(early, (r) => r.mode === 'kite'),
    shortByRole: [2, 4].map((k) => count(early, (r) => r.k === k)),
  }
}
function league(prefix) {
  const book = file(prefix + 'league')
  const scores = plans.map((p, i) => ({ i, name: p.name, wdl: [0, 0, 0] }))
  const games = []
  let self = 0
  for (const { i, j, log } of book) {
    for (const r of log) {
      assert.deepEqual(r.swap, {
        winner: r.winner < 0 ? -1 : 1 - r.winner,
        reason: r.reason,
        tick: r.tick,
      })
      if (i === j) {
        assert.equal(r.winner, -1)
        self++
        continue
      }
      games.push(r)
      for (const [c, id] of [i, j].entries()) {
        const s = scores[id]
        s.wdl[r.winner < 0 ? 1 : r.winner === c ? 0 : 2]++
      }
    }
  }
  assert.equal(self, 144)
  assert.equal(games.length, 792)
  const decided = games.filter((r) => r.reason === 'commander')
  assert(decided.every((r) => r.final?.length))
  const roles = [0, 1, 2, 3, 4, 5]
  const only = table(roles, (k) => count(decided, (r) => r.final.every(([id]) => id === k)))
  const mixed = decided.length - Object.values(only).reduce((a, b) => a + b)
  return {
    scores,
    reason: reasons(games),
    self,
    only,
    mixed,
    withBowCuts: count(decided, (r) => r.final.some(([k, m]) => [2, 4].includes(k) && m === 'cut')),
  }
}
checkParity(23)
const data = {
  batch,
  policy: variants(runs.policy),
  movement: variants(runs.maneuver),
  first: pressure('experiments/first/'),
  pressure: pressure(''),
  old: league('ride-v22/'),
  league: league(out),
}

function hashes(b) {
  const x = report(b)
  return { state: hash(x), events: hash(x.events), count: x.events.length }
}
function compare(x, p) {
  assert.deepEqual({ state: x.state, events: x.events, count: x.count }, p)
  assert.equal(x.units, 100)
}
function clean(f) {
  const x = read(f)
  assert.deepEqual(x.errors, [], f)
  return x
}
const sample = read('sample'),
  replay = read('replay-17')
assert.deepEqual(read('kit-sample'), sample)
assert.deepEqual(read('kit-replay-17'), replay)
const reference = runs.after[0].hashes
const browser = clean('browser').matches
assert.equal(browser.length, 4)
for (const i of [0, 1, 2]) compare(browser[i], reference[+(i === 1)])
const rival = [
  ['preferPrimary', 'preferSidearm'],
  ['preferSidearm', 'preferPrimary'],
].map(([lance, bow]) => kitPlan(plans[1], { lance, bow, rider: lance }))
compare(
  browser[3],
  hashes(finish(init(143, ...rival, presets.mounted, presets.mounted, false, false, true, true, true))),
)
assert.deepEqual(
  browser[0].commanders.map((c) => [c.winner, c.reason, c.tick]),
  [
    [1, 'commander', 6],
    [0, 'commander', 6],
    [-1, 'both', 6],
  ],
)
const cup = clean('cup-browser')
assert.equal(hash(sample), cup.fresh)
const hold = read('holdout-0')
assert.equal(hash(hold), cup.holdout)
for (const run of cup.runs)
  assert(
    [...sample.rows, ...hold.rows].some((row) => {
      const p = row.hashes[run.swap]
      return p.state === run.packet.state && p.events === run.packet.events
    }),
  )
assert.equal(replay.version, 9)
let checked = 0
for (const [name, path] of [
  ['archer', out + 'replay-17'],
  ['mounted-bow', out + 'replay-17'],
  ['story', 'ride-v22/second-run'],
  ['again', 'ride-v22/replay-17'],
]) {
  const { b, tape } = restore(file(path)),
    saved = clean(name)
  const actual = hashes(b)
  assert.equal(saved.state, actual.state)
  assert.equal(saved.events, actual.events)
  if (path.startsWith(out)) assert.deepEqual(actual, reference[0])
  for (const point of [saved.start, ...saved.choices])
    assert.equal(hash(report(tape.seek(point.tick))), point.hash)
  checked += saved.choices.length
}
assert.equal(checked, 47)
const guide = clean('menu'),
  stages = clean('stage/summary')
assert.equal(guide.links.length, 9)
assert.equal(stages.items.length, 37)
assert(stages.sizes.every((r) => r.overflow === 0))
console.log(
  'PASS kit, current and archived replays,',
  checked,
  'Edge seeks, match controls, stage and tournament checks',
)
const round = (n) => +n.toFixed(3)
const avg = (a) => a.reduce((x, y) => x + y) / a.length
const perf = {}
for (const f of ['performance', 'performance-sync', 'close/performance-sync']) {
  const { hardware, matches } = clean(f)
  assert.equal(hardware.headed, true)
  assert.equal(matches.length, 2)
  assert.equal(hardware.syncPixel, f.endsWith('-sync'))
  const sub = f.includes('/') ? 'close/' : ''
  for (const [index, level] of ['high', 'low'].entries()) {
    const result = matches[index]
    compare(result, reference[0])
    assert.deepEqual(result.viewport, [1920, 1080])
    assert.equal(result.tracked, sub ? 43 : null)
    const series = read(sub + 'frames-' + (hardware.syncPixel ? 'sync-' : '') + level)
    for (const k of ['hundred', 'battle', 'crowd', 'handover']) {
      const window = result[k]
      const rows = series.filter((r) => r[1] >= window.from && r[1] < window.until)
      const t = rows.map((r) => r[0]).sort((x, y) => x - y)
      assert(rows.every((r) => r[4] && r[5] && r[6] === (sub ? 43 : -1) && r[7] > 0 && r[8] > 0))
      assert.equal(rows.length, window.frames)
      assert.equal(round(1000 / avg(t)), window.fps)
      assert.equal(round(avg(t)), window.avgMs)
      assert.equal(round(t[Math.ceil(0.95 * t.length) - 1]), window.p95)
      assert.equal(Math.min(...rows.map((r) => r[2])), window.leastAlive)
      if (k === 'hundred') assert.equal(window.leastAlive, 100)
    }
    perf[f + '-' + level] = ['hundred', sub ? 'handover' : 'battle'].map((k) => {
      const { from, until, alive, frames, fps, avgMs, p95 } = result[k]
      return { from, until, alive, frames, fps, avgMs, p95 }
    })
  }
}
console.log('PASS all six 1x runs and raw in-combat frame windows')
const pose = read('pose'),
  crowd = read('crowd').result,
  look = read('look').results
for (const x of pose) {
  assert(x.frames > 1000 && x.max.degreessword < 9)
  assert(x.contacts.every((e) => e.gap < 0.04 && !e.depth))
  for (const k of ['quality', 'bladeGrip', 'bowGrip', 'joint', 'upperError', 'lowerError', 'penetration'])
    assert.equal(x.max[k], 0)
}
assert(read('continuity').summary.every((x) => x.max < 0.08))
assert(!crowd.deep && crowd.near >= crowd.blocked * 0.99)
assert(!look.sudden && look.max120Hz[1] < 9 && look.actual.max < 2)
console.log('PASS motion, grip and contact evidence')
function film() {
  const { video, checksum, record } = clean('film')
  assert.equal(sha(readFileSync(out + 'draw-and-return.mp4')), checksum)
  assert.deepEqual([video.width, video.height, video.r_frame_rate], [1920, 1080, '60/1'])
  let frame = 0,
    n = 0
  assert.equal(record.length, 7)
  for (const shot of record) {
    const inputs =
      shot.id == null
        ? [bowDrill(2), bowDrill(4)]
        : [shot.wheel ? init(17, plans[2], plans[2], presets.mounted, presets.mounted) : init(17)]
    assert.equal(shot.first, frame)
    for (const still of shot.evidence) {
      assert.equal(still.tick, shot.from + (still.frame * 20 * shot.rate) / 60)
      assert.equal(sha(readFileSync(out + still.file)), still.image)
      assert.deepEqual(
        still.hashes,
        inputs.map((b) => hash(report(advance(b, still.tick)))),
      )
      n++
    }
    frame += shot.frames
  }
  assert.equal(frame, +video.nb_frames)
  assert.equal(frame / 60, +video.duration)
  assert.equal(n, 46)
  console.log('PASS film', frame, 'frames,', n, 'sampled frames with recomputed state hashes')
}
film()
data.performance = perf
if (process.argv.includes('--save'))
  writeFileSync(out + 'summary.json', JSON.stringify(data, null, 2) + '\n')
else assert.deepEqual(read('summary'), data)
console.log('PASS v23 report totals')
