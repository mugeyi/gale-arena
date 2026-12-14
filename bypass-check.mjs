import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { archive, restore } from './replay.js'
import { report, step } from './sim.js'
import { run, cases } from './bypass-trial.js'
import { state, tests, start } from './rank-trial.js'
import { controls, sha } from './bypass-controls.js'
import * as turn from './turn-trial.js'
import * as passage from './passage-trial.js'
const read = (name) => JSON.parse(readFileSync(name, 'utf8'))
const prior = read('bypass-before.json'),
  review = read('m42-review.json').probes
const out = { cases: {}, archives: [], turn: [], rank: {}, passage: [] }
const replay = (file) => {
  const { b } = restore(file)
  assert.deepEqual(archive(b), file)
  out.archives.push(sha(file))
}
for (const file of Object.values(read('rank-before.json').fixtures)) replay(file)
const mirrored = (b, side) => JSON.stringify([state(b, side), state(b, 1 - side)])
function sample(name, side, before, slots) {
  const path = createHash('sha256'),
    digest = createHash('sha256')
  const { b, data } = run(name, side, before, (b, team) => {
    const tick = b.tick
    assert.equal(tick > 0, true)
    path.update(mirrored(b, side))
    digest.update(
      JSON.stringify(
        team.map((u) => [
          u.idx,
          u.x * u.sign,
          u.z * u.sign,
          u.hp,
          u.jam,
          u.cmd.x * u.sign,
          u.cmd.z * u.sign,
          u.cmd.group,
        ]),
      ),
    )
    if (tick % 10 === 1) {
      const cmd = JSON.stringify(
        team.map((u) => [
          u.idx,
          u.cmd.group,
          u.cmd.mode,
          u.cmd.x * u.sign,
          u.cmd.z * u.sign,
          u.cmd.face,
        ]),
      )
      slots[tick] ??= cmd
      assert.equal(slots[tick], cmd)
    }
    if (name === 'pass3' && !side && (before || tick <= 44)) {
      const u = team[3],
        row = prior.trace[tick - 1]
      assert.deepEqual(
        [u.x, u.z, u.passId, u.passSide, u.passUntil, u.path, u.jam],
        [row[1], row[2], row[3], row[6], row[7], row[13], row[14]],
      )
      assert.deepEqual(
        team.slice(0, 3).map((v) => [v.x, v.z, v.jam]),
        row[15],
      )
    }
  })
  const hash = sha(report(b)),
    trace = digest.digest('hex')
  if (before) {
    if (!side) assert.equal(hash, prior.cases[name].report)
    if (review[name]) {
      assert.deepEqual(b.plans[side].rules, review[name].rules)
      assert.equal(trace, review[name].digest)
    }
  }
  if (['pass3', 'forward'].includes(name)) {
    const file = archive(b)
    assert.equal(!!file.bypass, !before)
    replay(file)
    if (before && !side) assert.deepEqual(file, prior.cases[name].file)
    if (!before) {
      const { bypass, ...missing } = file
      assert.throws(() => restore(missing))
      assert.throws(() => restore({ ...file, bypass: false }))
    }
  }
  assert.equal(b.tick, 2399)
  step(b)
  path.update(mirrored(b, side))
  assert.equal(b.result.reason, 'timeout')
  return { data, hash, trace, path: path.digest('hex'), terminal: sha(report(b)), used: !!b.bypass }
}
for (const name of Object.keys(cases)) {
  const slots = {}
  const [before, current] = [true, false].map((flag) => {
    const a = sample(name, 0, flag, slots),
      b = sample(name, 1, flag, slots)
    assert.equal(a.path, b.path)
    assert.deepEqual(a.data, b.data)
    return { ...a, blueHash: b.hash, blueTerminal: b.terminal }
  })
  const d = current.data,
    p = d.stats.at(-1)
  if (['pass1', 'pass2', 'pass4', 'wait', 'open', 'gap', 'sealed', 'manual'].includes(name)) {
    assert(!current.used)
    assert.equal(current.path, before.path)
    assert.equal(current.hash, before.hash)
    if (name === 'sealed') assert.equal(d.stable, null)
    else assert.ok(d.stable <= 185 && d.stable !== null)
  } else if (name === 'forward') {
    assert.deepEqual(
      before.data.stats.filter((s) => !s.stable).map((s) => s.idx),
      [6, 8, 9],
    )
    assert(d.stable && d.stable < 600)
    assert.equal(before.hash, read('rank-results.json').cases.forward.current.hash)
  } else if (name === 'redirect') {
    assert.equal(p.routes.at(-1)[0], 61)
    assert(d.stable > 61 && d.stable < 150)
  } else {
    assert(current.used)
    assert(d.stable && d.stable < 210)
    assert.equal(d.guardStable, 1)
    assert(d.guardRest && d.guardRest < 100)
    assert(d.minSep >= 0.87999)
    assert(p.path < 22 && p.distance < 0.16 && p.turn < 16)
    assert(d.stats.slice(0, -1).every((s) => s.peak < 0.5 && s.jam < 20))
    assert.equal(p.routes.filter((v) => v[1] === null).length, 1)
  }
  if (name === 'pass3') {
    assert.equal(before.data.stats[1].lateJam, 1374)
    assert.equal(before.data.stats[3].jam, 0)
    assert.equal(d.firstTouch, 12)
    assert.equal(d.clear, 94)
    assert.equal(p.stable, 150)
    assert.equal(p.first, 150)
  }
  out.cases[name] = { before, current }
  console.log(name, d.stable, current.used)
}
for (const [a, b] of [
  ['left', 'right'],
  ['slightL', 'slightR'],
]) {
  const p = out.cases[a].current.data.stats.at(-1),
    q = out.cases[b].current.data.stats.at(-1)
  assert.equal(p.stable, q.stable)
  assert.equal(p.path, q.path)
  assert.equal(p.routes[0][1][1][1], -q.routes[0][1][1][1])
}
for (const [name, sign] of [
  ['edgeL', 1],
  ['edgeR', -1],
]) {
  const [, points] = out.cases[name].current.data.stats.at(-1).routes[0]
  assert((points[1][1] - points[0][1]) * sign > 0)
}
// Test the live kernel independently of the historical B viewer.
const ranks = read('rank-results.json').cases
for (const name of Object.keys(tests)) {
  if (name === 'forward') continue
  const ref = ranks[name].current
  for (const side of [0, 1]) {
    const b = start(name, side)
    const path = createHash('sha256')
    for (let t = 1; t <= 2400; t++) {
      step(b)
      path.update(mirrored(b, side))
      if (t === 2399) assert.equal(sha(report(b)), side ? ref.blueHash : ref.hash)
    }
    assert.equal(path.digest('hex'), ref.path)
    assert.equal(sha(report(b)), side ? ref.blueTerminal : ref.terminal)
  }
  out.rank[name] = ref.path
}
for (const [i, config] of turn.cases.entries()) {
  const { data, b } = turn.trial(config)
  assert.deepEqual(
    data.map((d) => [d.settled, d.jam]),
    config.map((n) => [n === 7 ? 51 : 81, 0]),
  )
  assert.equal(sha(report(b)), read('turn-results.json').after[i].state)
  out.turn.push([config, sha(report(b))])
}
for (const cfg of read('passage-results.json').results) {
  const { b, stats } = passage.trial(cfg, false, false, null, false)
  assert.equal(sha(report(b)), cfg.after.state600)
  for (const [k, v] of Object.entries(stats)) assert.deepEqual(v, cfg.after[k])
  out.passage.push([cfg.seed, cfg.slopes, stats.ready, stats.jam, stats.army, cfg.after.state600])
}
out.controls = controls()
assert.deepEqual(out.controls, prior.controls)
writeFileSync('bypass-results.json', JSON.stringify(out, null, 2) + '\n')
console.log('PASS old/new archives, mirrored movement, fixed goals, all controls and regressions')
