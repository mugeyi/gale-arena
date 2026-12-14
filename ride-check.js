// Fast audit of the evidence bundle. Long-running producers remain separate.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { report, init, step, finish } from './baseline-v22/sim.js'
import { checkParity } from './ride-parity.js'
import * as v22 from './baseline-v22/sim.js'
import { queueReplays } from './ride-compare.js'
import * as beforeLane from './ride-v22/experiments/pre-lane/sim.js'
import { plans, presets } from './baseline-v22/orders.js'
import { mirror } from './baseline-v22/arena.js'
import { kitPlan } from './baseline-v22/riding-display.js'
import { archive, restore } from './baseline-v22/replay.js'
import { compare } from './ride-league.js'
import { advance } from './baseline-v22/pose-scenes.js'
import { practice, chapters } from './baseline-v22/ride-scenes.js'
import { report as priorReport } from './baseline-v21/sim.js'
import * as prior from './baseline-v21/pose-scenes.js'
const parse = (path) => JSON.parse(readFileSync(path + '.json', 'utf8'))
const read = (name) => parse('ride-v22/' + name)
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const first = read('browser'),
  film = read('film'),
  stage = read('stage'),
  story = read('story'),
  cup = read('cup-browser')
for (const data of [first, film, stage, story, cup]) assert.deepEqual(data.errors, [])
function same(row, b) {
  const state = report(b)
  assert.equal(row.events, hash(state.events))
  assert.equal(row.state, hash(state))
  assert.equal(row.count, state.events.length)
  assert.deepEqual(row.result, b.result)
}
const b = finish(init(17)),
  reverse = finish(init(17, plans[1], plans[0]))
mirror(b, reverse)
const saved = read('replay-17')
assert.deepEqual(archive(b), saved)
const restored = restore(saved)
same(first.matches[0], b)
same(first.matches[1], reverse)
same(first.matches[2], restored.b)
const other = finish(
  init(
    143,
    kitPlan(plans[1], 'preferPrimary'),
    kitPlan(plans[1], 'preferSidearm'),
    presets.mounted,
    presets.mounted,
    false,
    false,
    true,
    true,
    true,
  ),
)
same(first.matches[3], other)
assert(first.matches[0].paused > 0)
assert.deepEqual(
  first.matches[0].commanders.map((x) => x.winner),
  [1, 0, -1],
)
const replay = restore(read('second-run'))
assert.deepEqual(report(replay.b), report(finish(init(17, plans[1], plans[9]))))
assert.equal(story.state, hash(report(replay.b)))
assert.equal(story.events, hash(replay.b.events))
for (const c of [story.start, ...story.choices])
  assert.equal(c.hash, hash(report(replay.tape.seek(c.tick))))
assert.equal(story.choices.length, 12)
assert.equal(story.rider, 91)
const repeat = read('again')
assert.deepEqual(repeat.errors, [])
assert.equal(repeat.rider, 39)
assert.equal(repeat.choices.length, 13)
assert.equal(repeat.state, hash(report(b)))
assert.equal(repeat.events, hash(b.events))
for (const c of [repeat.start, ...repeat.choices])
  assert.equal(c.hash, hash(report(restored.tape.seek(c.tick))))
console.log(
  'PASS current engine vs archived states, events, mirrors, browser samples and personal timeline',
)
const queued = beforeLane.finish(beforeLane.init(17))
assert.equal(hash(beforeLane.report(queued)), hash(report(queued)))
const captures = [
  ['', ''],
  ['', '-sync'],
  ['run1/', ''],
  ['run1/', '-sync'],
  ['close/', '-sync'],
  ['experiments/pre-lane/', ''],
  ['experiments/pre-lane/', '-sync'],
  ['experiments/pre-lane/close/', '-sync'],
]
for (const [folder, mode] of captures) {
  const bench = read(folder + 'performance' + mode)
  assert.deepEqual(bench.errors, [])
  assert.equal(bench.hardware.width, 1920)
  assert.equal(bench.hardware.height, 1080)
  assert.equal(bench.hardware.syncPixel, !!mode)
  for (const row of bench.matches) {
    const previous = folder.startsWith('experiments/') || folder.startsWith('run1/')
    const trace = previous ? queued : b
    same(row, trace)
    const quality = row.method.split('-')[1]
    const frames = read(folder + 'frames' + mode + '-' + quality)
    if (folder.endsWith('close/')) {
      assert.equal(row.tracked, previous ? 88 : 39)
      assert.deepEqual(row.viewport, [1920, 1080])
      assert(frames.every((v) => v[6] === row.tracked && v[7] > 0 && v[8] > 0))
    }
    for (const window of [row.hundred, row.battle, row.crowd]) {
      const list = frames.filter((a) => a[1] >= window.from && a[1] < window.until)
      assert.equal(list.length, window.frames)
      assert(list.every((v) => v[4] === 1))
      assert.equal(Math.min(...list.map((a) => a[2])), window.leastAlive)
      const times = list.map((a) => a[0]).sort((x, y) => x - y)
      const avg = times.reduce((s, v) => s + v) / times.length
      assert.equal(window.avgMs, +avg.toFixed(3))
      assert.equal(window.fps, +(1000 / avg).toFixed(3))
      assert.equal(window.p95, +times[Math.ceil(times.length * 0.95) - 1].toFixed(3))
    }
    assert.equal(row.hundred.from, trace.events.find((e) => e[4])[0])
    assert.equal(row.hundred.until, trace.events.find((e) => e[1] === 'death')[0])
    assert.equal(row.hundred.leastAlive, 100)
  }
}
console.log('PASS sixteen full-match checks and forty-eight combat windows re-calculated from raw frames')
assert.equal(stage.results.length, 12)
assert.equal(stage.sizes.length, 7)
const menu = read('menu')
assert.deepEqual(menu.errors, [])
assert.deepEqual(
  menu.rows.map((r) => r.url),
  ['moves.html#charge', '#ride', '#again'],
)
assert(menu.rows.every((r) => !r.overflow))
assert.equal(menu.sizes.length, 7)
for (const { width, height, info, visible } of menu.sizes) {
  assert(visible && !info.horizontal && info.link.b <= height && info.exit.b <= height)
  if (width >= 1024 && height >= 600) assert.equal(info.scroll, 0)
}
assert.equal(
  stage.results.reduce((n, s) => n + s.screenshots, 0),
  82,
)
assert.equal(film.record.length, 8)
assert.equal(film.video.nb_frames, '2606')
assert.equal(
  film.record.reduce((n, r) => n + r.frames, 0),
  +film.video.nb_frames,
)
for (const shot of film.record) {
  if (shot.queue) {
    const q = queueReplays(v22)
    assert.equal(shot.id, q.id)
    assert.equal(shot.checks.length, 4)
    for (const check of shot.checks) {
      q.at(check.tick)
      assert.deepEqual([hash(report(q.current)), hash(report(q.old))], check.hashes)
      if (check.tick === q.origin) assert.equal(check.hashes[0], check.hashes[1])
      if (check.tick === 220) {
        const speed = (b) => Math.hypot(b.units[q.id].vx, b.units[q.id].vz).toFixed(2)
        assert.deepEqual([speed(q.old), speed(q.current)], ['0.12', '4.41'])
      }
    }
    continue
  }
  const scene = chapters.find((c) => c.name === shot.name)
  const cur = shot.group ? init(17) : practice(scene)
  const old = shot.compare ? prior.duel(scene) : null
  assert.equal(shot.checks.length, 4)
  for (const check of shot.checks) {
    const marks = [hash(report(advance(cur, check.tick)))]
    if (old) marks.push(hash(priorReport(prior.advance(old, check.tick))))
    assert.deepEqual(marks, check.hashes)
  }
}
const motion = read('motion'),
  gait = read('gait'),
  field = read('field')
assert(motion.rows.every((c) => !c.cross && !c.quality && !c.bind && !c.left))
assert.equal(motion.comparison[0].flat, 0)
assert.equal(motion.comparison[1].fastFrames, motion.comparison[1].flat)
assert(gait.live.concat(gait.constant).every((c) => c.before.stanceSpeed.mean > c.after.stanceSpeed.mean))
assert.equal(gait.replay.length, 18)
assert(
  field.every((c) => c.posture.quickFlat / c.posture.quick > 0.9 && c.results[3].data.drift.max < 1e-5),
)
assert.equal(field[1].hash, hash(report(b)))
console.log('PASS film checkpoints, posture, gait, near/far alignment, stage coverage')
const matches = read('matches'),
  policies = read('policies')
assert.equal(matches.pairsChecked, matches.rows.length + matches.policyRows.length)
assert.equal(matches.matches, 336)
assert.equal(matches.results.both.quick, 0)
assert.equal(matches.results.both.riders, 432)
assert.equal(policies.probes.flatMap((p) => p.trials).length, 480)
for (const [list, totals] of [
  [matches.policyRows, matches.policyTotals],
  [policies.rows, policies.totals],
]) {
  for (const item of totals) {
    const rows = list.filter(
      (x) => (x.a ?? x.left) === (item.a ?? item.left) && (x.b ?? x.right) === (item.b ?? item.right),
    )
    assert.deepEqual(
      [0, -1, 1].map((v) => rows.filter((x) => x.result.winner === v).length),
      [item.win, item.draw, item.loss],
    )
    assert.equal(rows.filter((x) => x.result.reason === 'timeout').length, item.timeout)
  }
}
for (const label of ['v21', 'v22']) {
  const times = parse('research/speed-' + label)
  const traffic = read('traffic-' + label)
  assert.equal(times.games, 24)
  assert.equal(traffic.records.approach.speed, times.samples['lance.approach'].mean)
  assert.equal(traffic.records.open.speed, times.samples['lance.open'].mean)
  assert.equal(traffic.records.attack.stalled, 0)
  for (const row of traffic.rows) {
    const match = matches.rows.find(
      (r) =>
        r.name === (label === 'v22' ? 'both' : label) &&
        r.seed === row.seed &&
        r.i === row.i &&
        r.j === row.j &&
        r.field === row.field,
    )
    assert.deepEqual(match.result, row.result)
  }
}
const pace = read('pace')
for (const d of [pace.before, pace.after]) {
  const samples = parse('research/speed-' + d.version).samples
  const actions = Object.values(d.phases)
  assert.equal(d.all, samples['lance.all'].n)
  assert.equal(
    d.all,
    actions.reduce((n, r) => n + r.n, 0),
  )
  assert.equal(d.phases.crowd.n, samples['lance.crowd'].n)
  assert.equal(d.phases.near.n + d.phases.crowd.n, samples['lance.close'].n)
  assert.equal(d.fast, samples['lance.all'].atPace)
  assert.equal(+d.mean.toFixed(3), samples['lance.all'].mean)
  assert.equal(d.firsts.length, d.follow.count)
  assert.equal(d.games.length, 24)
  assert.equal(
    new Set(d.firsts.map((r) => [r.seed, r.i, r.j, r.field, r.id].join('/'))).size,
    d.firsts.length,
  )
  for (const k of ['death', 'finish', 'observed', 'all']) {
    const set = d.firsts.filter((r) => k === 'all' || r.end === k)
    assert.deepEqual(d.follow[k], {
      n: set.length,
      clear: set.filter((r) => r.clear).length,
      fast: set.filter((r) => r.fast).length,
    })
  }
  for (const r of d.firsts) {
    assert(r.until - r.at <= 200 && r.until >= r.at)
    if (r.fast) assert(r.clear && r.clear <= r.fast && r.fast <= r.until)
  }
}
assert(Math.abs(pace.after.mean - pace.before.mean - pace.split.time - pace.split.speed) < 1e-10)
console.log('PASS individual post-crowd follow-up and disjoint movement phases')
const queues = read('queues')
assert.equal(queues.length, 4)
for (const reserve of [false, true]) {
  const set = queues.filter((t) => t.reserve === reserve)
  assert.deepEqual(
    set.map((t) => t.summary.trial),
    ['before', 'after'],
  )
  const [first, second] = set
  for (const s of set) {
    assert.equal(s.games.length, 24)
    for (const k of ['waiting', 'holding', 'steps', 'total', 'farQueue', 'long', 'under', 'intersect']) {
      assert.equal(
        s.summary[k],
        s.games.reduce((n, r) => n + r.m[k], 0),
      )
    }
    for (const k of ['peak', 'worst']) assert.equal(s.summary[k], Math.max(...s.games.map((g) => g.m[k])))
    assert.equal(s.summary.under, 0)
    assert.equal(s.summary.farQueue, 0)
  }
  for (let n = 0; n < 24; n++) {
    const identity = (g) => [g.seed, g.i, g.j, g.field]
    assert.deepEqual(identity(first.games[n]), identity(second.games[n]))
    if (!reserve) assert.deepEqual(second.games[n].result, pace.after.games[n].result)
  }
  assert(second.summary.waiting / second.summary.total < first.summary.waiting / first.summary.total)
  assert(second.summary.long / second.summary.total < first.summary.long / first.summary.total)
  assert(second.summary.peak < first.summary.peak)
}
assert.equal(queues[1].summary.total, pace.after.all)
console.log('PASS 96 matched close-queue checks, alternate thresholds, movement and collision control')
const event = read('tournament')
assert.deepEqual(event.rows, read('tournament-browser-rows'))
assert.equal(event.rows.length, 36)
for (const team of event.table) {
  assert.equal(team.win + team.draw + team.loss, 18)
  assert.equal(team.win * 3 + team.draw, team.points)
}
console.log('PASS matched speed and traffic traces, tactical probes, policy totals and tournament')
if (!process.argv.includes('--short')) {
  const intervention = read('initiative')
  const tournament = read('initiative-cup')
  const demo = parse('ride-initiative')
  const web = read('initiative-browser')
  assert.deepEqual(web.errors, [])
  assert.match(web.notice, /全部换边/)
  assert.equal(web.results.length, 4)
  for (const { who, field, wins, losses } of web.results) {
    const rows = tournament.rows.filter(
      (r) => r.i === Math.min(who, 1) && r.j === Math.max(who, 1) && r.field === field,
    )
    const side = who === 2 ? 1 : 0
    assert.equal(rows.length, 6)
    assert.equal(rows.filter((r) => r.winner === side).length, wins)
    assert.equal(rows.filter((r) => r.winner === 1 - side).length, losses)
  }
  assert.equal(
    web.hash,
    tournament.rows.find((r) => r.i === 1 && r.j === 2 && r.field === 'mounted').hashes[1].state,
  )
  const audit = read('lockstep')
  assert.equal(audit.angle, 0.1375326)
  const test = init(1, plans[1], demo, presets.mounted)
  while (!test.result) {
    step(test)
    assert.equal(hash(test), audit.ticks[test.tick - 1], 'recorded Edge state differs at ' + test.tick)
  }
  assert.equal(test.tick, audit.ticks.length)
  const expected = tournament.rows.find(
    (r) => r.i === 0 && r.j === 2 && r.field === 'mounted' && r.seed === 1,
  )
  assert.deepEqual({ state: audit.state, events: audit.events }, expected.hashes[0])
  assert.deepEqual({ state: hash(report(test)), events: hash(test.events) }, expected.hashes[0])
  console.log('PASS initiative cup import, four filters and every frame of the rounding regression')
  const base = structuredClone(demo)
  base.name = plans[1].name
  delete base.rules[2].if
  assert.deepEqual(base, plans[1])
  assert.equal(intervention.rows.length, 72)
  assert.equal(tournament.rows.length, 36)
  for (const batch of intervention.totals) {
    const games = intervention.rows.filter(
      (r) => r.j === batch.j && r.field === batch.field && r.early === batch.early,
    )
    assert.equal(games.length, 6)
    assert.equal(
      games.reduce((s, v) => s + v.charges, 0),
      batch.charges,
    )
    assert.deepEqual(
      [batch.w, batch.d, batch.l],
      [0, -1, 1].map((k) => games.filter((g) => g.result.winner === k).length),
    )
    if (batch.j !== 9) continue
    for (const g of games) {
      const { winner, reason, tick } = g.result
      const check = tournament.rows.find(
        (p) =>
          p.i === (g.early ? 1 : 0) &&
          p.j === (g.early ? 2 : 1) &&
          p.field === g.field &&
          p.seed === g.seed,
      )
      assert.deepEqual(
        [check.winner, check.tick, check.reason],
        [g.early && winner >= 0 ? 1 - winner : winner, tick, reason],
      )
    }
  }
  console.log('PASS the timing-only variant, order samples and independently generated cup')
  const panel = read('rosters')
  assert.equal(panel.focus, 1)
  assert.equal(panel.fields.length, 6)
  assert.equal(panel.opponents.length, 11)
  assert.equal(panel.seeds.length, 4)
  assert.equal(panel.rows.length, 264)
  assert.equal(panel.totals.length, panel.fields.length)
  for (const { field, counts, result, stats, matchups } of panel.totals) {
    const games = panel.rows.filter((g) => g.field === field)
    assert.deepEqual(counts, presets[field])
    assert.equal(games.length, 44)
    for (const g of games) {
      assert.equal(g.result.tick, g.swap.tick)
      assert.equal(g.result.reason, g.swap.reason)
      assert.equal(g.swap.winner, g.result.winner < 0 ? -1 : 1 - g.result.winner)
    }
    const totalsOf = (set) => [0, -1, 1].map((w) => set.filter((g) => g.result.winner === w).length)
    assert.deepEqual(totalsOf(games), result)
    for (const x of matchups) {
      const sub = games.filter((g) => g.opp === x.opp)
      assert.deepEqual(
        sub.map((g) => g.seed),
        panel.seeds,
      )
      assert.deepEqual(totalsOf(sub), x.result)
    }
    for (let t = 0; t < 2; t++) {
      const side = stats[t]
      assert.equal(side.total, counts[3] * games.length)
      for (const k of ['total', 'charges', 'lost25'])
        assert.equal(
          side[k],
          games.reduce((a, g) => a + g.sides[t][k], 0),
        )
      assert.equal(side.final, games.filter((g) => g.sides[t].last.includes(3)).length)
      const damage = side.byRole.reduce((a, b) => a + b, 0)
      assert.equal(+((side.byRole[3] * 100) / damage).toFixed(2), side.lanceShare)
    }
  }
  console.log('PASS 6 formations, 528 full matches, both orientations and stats')
  const result = compare()
  assert.deepEqual(result, read('league-summary'))
  checkParity(22)
  const again = read('run1/league')
  const primary = read('experiments/pre-lane/league')
  const check = read('experiments/pre-lane/parity').rows
  assert.equal(primary.length, 78)
  assert.equal(check.length, 78)
  for (const [i, p] of primary.entries()) {
    const old = again[i]
    assert.deepEqual([p.i, p.j], [check[i].i, check[i].j])
    assert.deepEqual(
      p.log.map((g) => g.hashes),
      check[i].log.map((g) => g.hashes),
    )
    assert.equal(old.i, p.i)
    assert.equal(old.j, p.j)
    // Review repeated results without relying on the newly-added counters.
    assert.deepEqual(
      p.log.map(({ riders, hashes, ...row }) => row),
      old.log,
    )
  }
  const { rows, runs, totals } = read('contrasts')
  assert.equal(runs, 480)
  assert.equal(rows.length * 2, runs)
  for (const x of totals) {
    const games = rows.filter((r) => r.cohort === x.cohort && r.j === x.j && r.mask === x.mask)
    assert.equal(games.length, 12)
    assert.deepEqual(
      x.results,
      [0, -1, 1].map((v) => games.filter((g) => g.result.winner === v).length),
    )
    if (!x.cohort && (x.mask === 0 || x.mask === 7)) {
      const row = result.pairs.find((p) => p.i === 1 && p.j === x.j)
      assert.deepEqual(x.results, x.mask ? row.to : row.from)
    }
  }
  console.log('PASS pre-routing first round vs audited run, and matched contrasts on two sets of seeds')
  console.log(
    'PASS 12-plan control and current round robins',
    result.before.runs + result.after.runs,
    'matches',
  )
}
