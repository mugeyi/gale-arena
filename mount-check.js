import { existsSync as hasSeal } from 'node:fs'
if (!hasSeal('.sealed-v24')) throw Error('Historical audit: node audit-run.mjs mount')
// Release audit. No random inputs, external services, or rendering inside the model.
// Validate saved evidence; --save explicitly replaces only the derived overview.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { checkParity } from './ride-parity.js'
import { plans, presets, roles } from './orders.js'
import { mountRules, bowRules, lanceRules } from './cavalry.js'
import { horseLife } from './mounts.js'
import { init, step, finish, report } from './sim.js'
import { recording, restore } from './replay.js'
import { standings, prepare, mirror, replayMatch } from './arena.js'
import { kitPlan } from './riding-display.js'
import { previewMatches } from './mount-ui.js'
import { advance } from './pose-scenes.js'
import { mountDrill } from './mount-scenes.js'

const dir = 'mounts-v24/'
const decode = (path) => JSON.parse(readFileSync(path + '.json'))
const get = (key) => decode(dir + key)
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const hash = (x) => sha(JSON.stringify(x))
const file = (f) => sha(readFileSync(f))
const fixed = (x, n = 3) => +x.toFixed(n)
const sum = (list, f) => list.reduce((a, r) => a + f(r), 0)
const total = (list, key) => sum(list, (r) => r[key])
const mean = (values) => sum(values, (x) => x) / values.length
const count = (list, f) => list.filter(f).length
const partition = (list, by, f) =>
  Object.fromEntries(Array.from(Map.groupBy(list, by), ([k, v]) => [k, f(v)]))
const counts = (list, by) => partition(list, by, (a) => a.length)
const wdl = (list, side = 0) => [side, -1, 1 - side].map((w) => count(list, (r) => r.winner === w))
const totals = (list, keys) => Object.fromEntries(keys.split(' ').map((k) => [k, total(list, k)]))
const checkInputs = (inputs) => {
  assert(Object.keys(inputs).length >= 10)
  for (const [k, v] of Object.entries(inputs))
    assert.equal(file(k + '.js'), v, k + ' is newer than the measurement')
}
const packet = (s) => ({ state: hash(s), events: hash(s.events) })
const noErrors = (key) => {
  const data = get(key)
  assert.deepEqual(data.errors, [], key)
  return data
}
const overview = { rules: mountRules, hp: horseLife }
const studyKey = (r) => [r.field, r.slopes, r.seed, r.i, r.j, r.k, r.variant].join('/')
function loadStudy(tag, n) {
  const { info, rows } = get(tag)
  assert.deepEqual([info.tag, info.version, info.hp, rows.length], [tag, mountRules, horseLife, n])
  checkInputs(info.inputs)
  assert.equal(new Set(rows.map(studyKey)).size, n)
  for (const [index, r] of rows.entries()) {
    assert.equal(r.index, index)
    assert.deepEqual(
      r.winner === -1 ? ['both', 'timeout'].includes(r.reason) : r.reason === 'commander',
      true,
    )
    assert.equal(r.hashes.length, 2)
    for (const { state, events, count } of r.hashes) {
      for (const s of [state, events]) assert.match(s, /^[0-9a-f]{64}$/)
      assert(count > 0)
    }
    assert.equal(r.hashes[0].count, r.hashes[1].count)
    for (const [team, s] of r.sides.entries()) {
      if (r.reason !== 'timeout') assert.equal(s.lord > 0, r.winner === team)
      if (!r.crews) continue
      const own = r.crews.filter((c) => c.team === team)
      assert.equal(s.total, own.length)
      assert.equal(s.total, s.lost + s.loose + s.riding)
      assert.equal(s.lost, s.joint + s.fallen)
      assert.equal(s.fallen, s.recovered + s.interrupted + s.stillDown)
      for (const [k, label] of [
        ['fall', 'fallen'],
        ['up', 'recovered'],
        ['first', 'fought'],
        ['lost', 'lost'],
        ['loose', 'loose'],
      ])
        assert.equal(
          count(own, (c) => c[k]),
          s[label],
        )
      assert.equal(
        sum(own, (c) => c.blade + c.fire + c.spear + c.lord),
        s.footActions,
      )
      assert.equal(
        s.horseDamage,
        sum(
          r.crews.filter((c) => c.team !== team),
          (c) => horseLife - c.mhp,
        ),
      )
      for (const c of own) {
        if (c.up) assert(c.fall && c.up >= c.fall + 30 && c.up <= c.fall + 40)
        if (c.first) assert(c.up && c.first.t >= c.up && c.first.t <= r.tick)
        assert(!(c.up && c.died && c.died < c.up))
      }
    }
  }
  return rows
}
function account(rows) {
  const people = rows.flatMap((r) => r.crews)
  const grouped = partition(
    people,
    (c) => roles[c.k],
    (list) => ({
      riders: list.length,
      lost: count(list, (c) => c.lost),
      survivors: count(list, (c) => c.fall),
      rose: count(list, (c) => c.up),
      fought: count(list, (c) => c.first),
      changed: count(list, (c) => c.handovers),
      cancelled: count(list, (c) => c.interrupted),
      fired: count(list, (c) => c.fire),
      sword: count(list, (c) => c.blade),
      spear: count(list, (c) => c.spear),
      hitByLord: count(list, (c) => c.lord),
    }),
  )
  return {
    pairs: rows.length,
    reasons: counts(rows, (r) => r.reason),
    seconds: fixed(total(rows, 'tick') / (20 * rows.length)),
    all: totals(
      rows.flatMap((r) => r.sides),
      'total lost loose joint riding fallen recovered interrupted stillDown fought footAlive footActions footFire footSpear footBlade footLord footSwaps horseDamage damage',
    ),
    grouped,
  }
}
function compare() {
  const old = decode('bows-v23/after').rows
  const after = loadStudy('after', 144)
  const fresh = loadStudy('fresh', 288)
  assert.deepEqual(after.map(studyKey), old.map(studyKey))
  assert(!after.some((a) => fresh.some((f) => f.seed === a.seed)))
  overview.after = {
    ...account(after),
    changed: count(after, (r, i) => r.winner !== old[i].winner),
    beforeSeconds: fixed(total(old, 'tick') / (20 * old.length)),
    beforeReasons: counts(old, (r) => r.reason),
  }
  overview.fresh = account(fresh)
  for (const [name, n] of [
    ['orders', 144],
    ['reserves', 288],
  ]) {
    const rows = loadStudy(name, n)
    assert(rows.every((r) => r.i === r.j))
    overview[name] = {
      wdl: wdl(rows),
      byPlan: partition(
        rows,
        (r) => plans[r.i].name,
        (a) => wdl(a),
      ),
      byRoster: partition(
        rows,
        (r) => r.field,
        (a) => wdl(a),
      ),
      ...account(rows),
    }
  }
  const balance = loadStudy('balance', 1056)
  const metrics =
    'n close risk survived noSwordDeath lateWindow late readyAtPress drew stopped sword returning noContact resumed returned shot cut cutDamage cutHorse strike charge blocks activeLoss personDamage mountDamage aliveK'
  overview.balance = partition(
    balance,
    (r) => roles[r.k] + '/' + r.variant,
    (list) => {
      assert.equal(list.length, 96)
      const keys = metrics
        .split(' ')
        .filter((k) => k in list[0].sides[0])
        .join(' ')
      return {
        wdl: wdl(list),
        reasons: counts(list, (r) => r.reason),
        sides: [0, 1].map((i) =>
          totals(
            list.map((r) => r.sides[i]),
            keys,
          ),
        ),
      }
    },
  )
  assert.equal(Object.keys(overview.balance).length, 11)
  console.log(
    'PASS 864 full matched comparisons and 1056 equipment comparisons',
    overview.orders.wdl,
    overview.reserves.wdl,
  )
}
function league() {
  checkParity(24)
  const matches = get('league')
  const table = plans.map(({ name }, i) => ({ i, name, win: 0, draw: 0, loss: 0, final: {}, causes: {} }))
  const distinct = []
  for (const { i, j, counts, log } of matches) {
    assert.deepEqual(
      counts,
      [-1, 0, 1].map((w) => count(log, (r) => r.winner === w)),
    )
    for (const r of log) {
      assert.deepEqual(r.swap, {
        winner: r.winner === -1 ? -1 : 1 - r.winner,
        tick: r.tick,
        reason: r.reason,
      })
      if (i === j) {
        assert.equal(r.winner, -1)
        continue
      }
      distinct.push(r)
      const pair = [table[i], table[j]]
      if (r.winner === -1) {
        for (const p of pair) p.draw++
        continue
      }
      assert(r.final?.length > 0)
      pair[r.winner].win++
      const loser = pair[1 - r.winner]
      loser.loss++
      const cause = r.final.length === 1 ? roles[r.final[0][0]] : 'multiple'
      const kind = r.final.length === 1 ? r.final[0][1] : 'multiple'
      loser.final[kind] = (loser.final[kind] ?? 0) + 1
      loser.causes[cause] = (loser.causes[cause] ?? 0) + 1
    }
  }
  assert.equal(distinct.length, 792)
  for (const p of table) assert.equal(p.win + p.draw + p.loss, 132)
  overview.league = {
    pairs: distinct.length,
    reasons: counts(distinct, (r) => r.reason),
    last: counts(
      distinct.filter((r) => r.winner !== -1),
      (r) => (r.final.length === 1 ? r.final[0][1] : 'multiple'),
    ),
    byRole: counts(
      distinct.filter((r) => r.winner !== -1),
      (r) => (r.final.length === 1 ? roles[r.final[0][0]] : 'multiple'),
    ),
    seconds: fixed(total(distinct, 'tick') / (20 * distinct.length)),
    table,
  }
}
function smallScenarios() {
  const { stamp, pairs, ranged, seeds, line } = get('lab')
  checkInputs(stamp)
  assert.deepEqual([pairs.length, ranged.length, seeds.length, line.length], [105, 4608, 24, 2])
  assert.deepEqual(line[0].levelled, line[1].levelled)
  assert.deepEqual(
    line.map((r) => r.first.kind),
    ['checked', 'charge'],
  )
  assert.equal(line[0].first.tick, line[1].first.tick)
  assert.equal(line[0].first.speed, line[1].first.speed)
  assert(
    line[0].first.damage < line[1].first.damage && line[0].fall > 0 && line[0].up > 0 && !line[1].fall,
  )
  const group = partition(
    ranged,
    (r) => [roles[r.k], roles[r.other], r.mode, r.d, r.variant].join('/'),
    (list) => {
      assert.deepEqual(
        list.map((r) => r.seed),
        seeds,
      )
      return {
        outcomes: counts(list, (r) => r.result),
        meanDamage: fixed(total(list, 'damage') / list.length),
        mountedDamage: fixed(total(list, 'horseDamage') / list.length),
        shots: total(list, 'shots'),
        cuts: total(list, 'cuts'),
      }
    },
  )
  assert.equal(Object.keys(group).length, 192)
  overview.lab = { line, variants: pairs.length, scenarios: ranged.length, group }
  const tracks = get('tracks')
  for (const tr of tracks.after) {
    const before = tracks.before.find((b) => b.kind === tr.kind && b.k === tr.k)
    assert.deepEqual(tr.track.slice(0, tr.first?.tick), before.track.slice(0, tr.first?.tick))
  }
  overview.courses = tracks.after.map(
    ({ kind, k, track, times, cruise, min, turnMean, to80, first }) => ({
      kind,
      k,
      times,
      cruise,
      min,
      turnMean,
      to80,
      first,
      level: track.find((r) => r.level === 11),
    }),
  )
  const speed = get('pace-active')
  assert.equal(speed.records.length, 288)
  overview.pace = {}
  for (const tag of ['v23', 'v24']) {
    const runs = speed.records.filter((r) => r.tag === tag)
    assert.deepEqual(
      runs.map((r) => r.index),
      Array.from({ length: 144 }, (_, i) => i),
    )
    const early = speed.data.filter((r) => r.tag === tag)
    for (const stat of early) {
      const people = runs.flatMap((r) => r.crew.filter((x) => x.k === stat.k))
      assert.equal(stat.n, people.length)
      assert.equal(stat.meanPace, fixed((total(people, 'freePath') * 20) / total(people, 'freeTime')))
      assert.equal(
        stat.early,
        count(people, (r) => r.ended),
      )
    }
    const phases = {}
    for (const name of new Set(runs.flatMap((r) => Object.keys(r.phases)))) {
      const cases = runs.map((r) => r.phases[name]).filter(Boolean)
      const n = total(cases, 'steps')
      phases[name] = {
        n,
        mean: fixed((total(cases, 'distance') * 20) / n),
        forward: fixed((total(cases, 'progress') * 20) / n),
        wanted: fixed((total(cases, 'desired') * 20) / n),
        ...Object.fromEntries(
          ['waiting', 'blocked', 'fast', 'levelled'].map((k) => [
            k,
            fixed((total(cases, k) * 100) / n, 2),
          ]),
        ),
      }
    }
    assert(phases['3-approach'].levelled > 80)
    overview.pace[tag] = { early, phases }
  }
  console.log('PASS mirrored short encounters, speed on eleven courses and 288 complete rounds')
}
async function competitions() {
  const results = {}
  for (const [key, n] of [
    ['sample', 12],
    ['choices', 144],
  ]) {
    const cup = get(key)
    const { jobs, players } = await prepare(cup.spec)
    assert.deepEqual(players, cup.players)
    assert.equal(jobs.length, n)
    assert.equal(cup.rows.length, n)
    assert.deepEqual(standings(players, cup.rows), cup.table)
    if (key === 'choices') {
      assert.deepEqual(get('plans/schedule'), cup.spec)
      for (const [i, slug] of ['standard', 'preference', 'advance', 'guard'].entries())
        assert.deepEqual(get('plans/' + slug), cup.spec.entries[i])
      const copy = structuredClone(cup.spec.entries[3].rules)
      copy[0].mode = 'attack'
      assert.deepEqual(copy, cup.spec.entries[2].rules)
    }
    for (const [index, row] of cup.rows.entries()) {
      for (const k of ['i', 'j', 'field', 'seed']) assert.equal(row[k], jobs[index][k])
      for (const h of row.hashes) for (const v of [h.state, h.events]) assert.match(v, /^[0-9a-f]{64}$/)
    }
    const web = noErrors(key === 'sample' ? 'cup-browser' : 'choices-browser')
    assert.equal(web.fresh, hash(cup))
    const hold = decode('bows-v23/kit-sample')
    if (key === 'sample') assert.equal(web.holdout, hash(hold))
    assert.equal(web.runs.length, key === 'sample' ? 8 : 5)
    for (const run of web.runs) {
      const input = run.name === 'cup-6' ? hold : cup
      const row = input.rows[run.index]
      assert.deepEqual(row.hashes[run.swap], run.packet)
      assert.equal(run.field, row.field)
      const match = restore(await replayMatch(input, run.index, !!run.swap))
      assert.deepEqual(packet(report(match.b)), run.packet)
      assert.equal(hash(report(match.tape.seek(run.tick))), run.intermediate)
    }
    results[key] = {
      table: cup.table.map(({ name, win, draw, loss }) => ({ name, win, draw, loss })),
      webJumps: web.runs.length,
      pairs: partition(
        cup.rows,
        (r) => r.i + '/' + r.j,
        (list) => ({
          wdl: wdl(list),
          fields: partition(
            list,
            (r) => r.field,
            (a) => wdl(a),
          ),
        }),
      ),
    }
  }
  const sample = get('sample')
  assert.deepEqual(get('sample-game'), await replayMatch(sample, 0, true))
  const kit = get('kit-check')
  assert.equal(kit.kit, file('Gale-Strategy-Kit.zip'))
  for (const [name, h] of Object.entries(kit.files)) assert.equal(file(name), h, name)
  assert.equal(kit.names.length, 6)
  overview.competitions = results
  overview.kit = { size: Object.keys(kit.files).length, names: kit.names, checksum: kit.kit }
  console.log('PASS public cups (156 pairs), 13 browser event jumps and standalone kit')
}
function web() {
  const data = noErrors('browser')
  const red = finish(init(17))
  const blue = finish(init(17, plans[1], plans[0]))
  mirror(red, blue)
  const expected = report(red)
  const saved = get('replay-17')
  assert.equal(saved.version, 10)
  assert.equal(hash(report(restore(saved).b)), hash(expected))
  const left = kitPlan(plans[1], { lance: 'preferPrimary', bow: 'preferSidearm', rider: 'preferPrimary' })
  const right = kitPlan(plans[1], {
    lance: 'preferSidearm',
    bow: 'preferPrimary',
    rider: 'preferSidearm',
  })
  const own = finish(
    init(143, left, right, presets.mounted, presets.mounted, false, false, true, true, true),
  )
  const series = [expected, report(blue), expected, report(own)]
  assert.equal(data.matches.length, series.length)
  for (const [i, r] of data.matches.entries()) {
    assert.deepEqual({ state: r.state, events: r.events }, packet(series[i]))
    assert.equal(r.count, series[i].events.length)
    assert.equal(r.units, 100)
    assert.deepEqual(r.result, series[i].result)
  }
  assert(data.matches[0].paused > 0)
  overview.browser = { ...packet(expected), eventsCount: expected.events.length, result: expected.result }
  const stories = []
  const tapes = new Map()
  for (const [anchor, [i, j, id, trigger, lead]] of Object.entries(previewMatches)) {
    const slug = anchor.slice(1)
    const rule = ['ride', 'again'].includes(slug)
      ? lanceRules
      : ['bow', 'rider'].includes(slug)
        ? bowRules
        : mountRules
    const key = [i, j, rule].join('-')
    if (!tapes.has(key)) {
      const b = init(17, plans[i], plans[j], undefined, undefined, false, false, true, true, false, rule)
      const tape = recording(b)
      while (!b.result) {
        step(b)
        tape.save(b)
      }
      tapes.set(key, { b, tape })
    }
    const { b, tape } = tapes.get(key)
    const sample = noErrors('story/' + slug)
    assert.equal(sample.rider, id)
    assert.equal(
      sample.start.tick + lead,
      b.events.find((e) => e[2] === id && e[1].startsWith(trigger))[0],
    )
    assert.equal(hash(report(b)), sample.state)
    assert.equal(hash(b.events), sample.events)
    assert.equal(sample.scrub.length, rule === mountRules ? 10 : 0)
    for (const frame of [sample.start, ...sample.choices, ...sample.scrub])
      assert.equal(hash(report(tape.seek(frame.tick))), frame.hash)
    stories.push({
      slug,
      id,
      start: sample.start.tick,
      choices: sample.choices.length,
      scrub: sample.scrub.length,
    })
  }
  const stage = noErrors('stage/summary')
  const menu = noErrors('menu')
  assert.deepEqual(
    [stage.items.length, menu.links.length, menu.rows.length, menu.sizes.length],
    [75, 17, 14, 7],
  )
  assert(menu.rows.every((r) => r.overflow === 0))
  overview.stories = stories
  console.log('PASS full browser games, red/blue swap, replay v10 and archived and current chapters')
}
function visual() {
  const poses = get('pose')
  assert.equal(poses.length, 22)
  assert(poses.every((p) => p.seekError === 0 && p.frames > 0))
  const peaks = Object.fromEntries(
    Object.keys(poses[0].peak).map((k) => [
      k,
      Math.max(...poses.filter((r) => k in r.peak).map((r) => r.peak[k][0])),
    ]),
  )
  const floors = Object.fromEntries(
    Object.keys(poses[0].floor).map((k) => [k, Math.min(...poses.map((r) => r.floor[k][0]))]),
  )
  assert(peaks.joint < 0.00002 && peaks.grip < 0.00002 && peaks.bladeEnd < 0.26)
  assert(
    floors.lowHoof > -0.012 &&
      floors.lowBoot > -0.012 &&
      floors.rim > 0 &&
      floors.bladeFloor > 0 &&
      floors.kitFloor > 0,
  )
  overview.pose = { frames: total(poses, 'frames'), samples: poses.length, peaks, floors }
  const sight = noErrors('sight')
  assert.equal(sight.rows.length, 22)
  function visible(rows, key) {
    const list = rows.flatMap((r) =>
      r.shots.filter((x) => x.t >= r.hit - 6 && x.t <= (r.up || r.dead) + 6).map((x) => x[key]),
    )
    const ratios = list.map((r) => r.seen / r.pixels)
    return {
      n: ratios.length,
      average: fixed(mean(ratios) * 100, 2),
      clearOfPanel: fixed(mean(list.map((r) => r.above / r.pixels)) * 100, 2),
      low: count(ratios, (x) => x < 0.4),
      blocked: count(ratios, (x) => x < 0.1),
    }
  }
  const subsets = [sight.rows.slice(0, 6), sight.rows.slice(6, 12), sight.rows.slice(12), sight.rows]
  for (const [i, set] of subsets.entries()) {
    const { old, follow } = sight.stats[i]
    assert.deepEqual(visible(set, 'data'), old)
    assert.deepEqual(visible(set, 'follow'), follow)
    assert(old.average < follow.average && old.blocked > follow.blocked)
  }
  overview.visibility = sight.stats
  const film = noErrors('film')
  assert.equal(file(dir + 'ride-and-rejoin.mp4'), film.checksum)
  const { codec_name, width, height, r_frame_rate, nb_frames } = film.video
  assert.deepEqual(
    [codec_name, width, height, r_frame_rate, Number(nb_frames)],
    ['h264', 1920, 1080, '60/1', 3834],
  )
  let frameCount = 0,
    stillCount = 0,
    states = 0
  for (const s of film.record) {
    const actors =
      s.id == null
        ? [mountDrill(s.name), ...(s.pair ? [mountDrill(s.pair)] : [])]
        : [init(17, plans[0], plans[s.other])]
    assert.equal(s.first, frameCount)
    frameCount += s.frames
    for (const e of s.evidence) {
      assert.equal(e.tick, s.from + (e.frame * 20 * s.rate) / 60)
      assert.equal(file(dir + e.file), e.image)
      assert.deepEqual(
        e.hashes,
        actors.map((b, i) => hash(report(advance(b, e.tick + (i ? s.delay : 0))))),
      )
      states += actors.length
      stillCount++
    }
  }
  assert.deepEqual([frameCount, stillCount, states], [3834, 78, 98])
  overview.film = { frameCount, stillCount, states, checksum: film.checksum }
  console.log('PASS poses, 22 follow-camera tests, 78 movie stills with 98 simulation states')
}
function timing() {
  const ranges = {
    hundred: [220, 286],
    battle: [220, 520],
    crowd: [370, 475],
    handover: [698, 821],
    exits: [270, 350],
    whole: [220, 929],
  }
  overview.timing = []
  for (const [folder, sync] of [
    ['', false],
    ['', true],
    ['close/', true],
    ['close/', false],
  ]) {
    const data = noErrors(folder + 'performance' + (sync ? '-sync' : ''))
    const { hardware: h, matches } = data
    assert(h.headed && h.width === 1920 && h.height === 1080 && h.syncPixel === sync)
    assert.equal(matches.length, 2)
    overview.hardware ??= h
    for (const [i, r] of matches.entries()) {
      const tier = i ? 'low' : 'high'
      assert.equal(r.method, '1x-' + tier)
      assert.deepEqual(r.viewport, [1920, 1080])
      assert.equal(r.state, overview.browser.state)
      assert.equal(r.events, overview.browser.events)
      const raw = get(folder + 'frames-' + (sync ? 'sync-' : '') + tier)
      assert.equal(raw.length, r.whole.frames)
      assert(raw.every((x) => x[0] >= 0 && x[4] && x[7] > 0 && x[8] > 0 && (!folder || x[6] === 43)))
      for (const [key, [a, b]] of Object.entries(ranges)) {
        const list = raw.filter((x) => a <= x[1] && x[1] < b)
        const times = list.map((x) => x[0]).sort((x, y) => x - y)
        const n = times.length
        const ms = mean(times)
        const worst = times.slice(-Math.ceil(0.01 * n))
        const sample = {
          from: a,
          until: b,
          frames: n,
          alive: [list[0][2], list.at(-1)[2]],
          leastAlive: Math.min(...list.map((x) => x[2])),
          avgMs: fixed(ms),
          fps: fixed(1000 / ms),
          p95: fixed(times[Math.ceil(n * 0.95) - 1]),
          p99: fixed(times[Math.ceil(n * 0.99) - 1]),
          low1: fixed(1000 / mean(worst)),
          drawMs: fixed(mean(list.map((x) => x[3]))),
          calls: Math.round(mean(list.map((x) => x[7]))),
          triangles: Math.round(mean(list.map((x) => x[8]))),
          visible: count(list, (x) => x[4]),
          focused: count(list, (x) => x[5]),
          over100: count(times, (t) => t > 100),
        }
        assert.deepEqual(sample, r[key], folder + tier + ' ' + key)
      }
      assert.equal(r.hundred.leastAlive, 100)
      const { hundred, battle, whole, handover } = r
      overview.timing.push({ sync, tier, follow: r.tracked, hundred, battle, handover, whole })
    }
  }
  console.log('PASS eight full 1080p matches and 48 time windows against raw frames')
}
league()
compare()
smallScenarios()
web()
visual()
timing()
await competitions()
const output = JSON.parse(JSON.stringify(overview))
if (process.argv.includes('--save'))
  writeFileSync(dir + 'summary.json', JSON.stringify(output, null, 2) + '\n')
else assert.deepEqual(output, get('summary'))
console.log('PASS M4.3 release evidence')
