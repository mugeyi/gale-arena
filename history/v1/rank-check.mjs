// Read the frozen inputs and expectations. Only the new evidence is written.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { archive, restore } from './replay.js'
import { report, step } from './sim.js'
import * as turn from './turn-trial.js'
import * as passage from './passage-trial.js'
import { state, tests, trial, end } from './rank-trial.js'
const read = (f) => JSON.parse(readFileSync(f, 'utf8'))
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const { fixtures, baselines } = read('rank-before.json')
baselines.straight = read('rank-straight-before.json')
const prior = read('m42-review.json').probes
const evidence = { archives: {}, cases: {}, turns: [], passage: [] }
for (const [name, file] of Object.entries(fixtures)) {
  const { b } = restore(file)
  assert.deepEqual(archive(b), file)
  evidence.archives[name] = sha(file)
}
assert.throws(() => restore({ ...fixtures.old10, rankReturn: true }))
assert.throws(() => restore({ ...fixtures.v10, rankReturn: false }))
assert.throws(() => restore({ ...fixtures.v10, rankReturn: true }))
// Count strict intersections of direct segments, not physical collisions.
function crossings(team) {
  const cross = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)
  const pairs = []
  for (const u of team)
    for (const v of team) {
      if (u.idx >= v.idx) continue
      const a = { x: u.px, z: u.pz },
        b = u.cmd,
        c = { x: v.px, z: v.pz },
        d = v.cmd
      if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0)
        pairs.push([u.idx, v.idx])
    }
  return pairs
}
function input(name, before, side, grids) {
  const review = createHash('sha256'),
    path = createHash('sha256')
  const details = {}
  const { b, data } = trial(name, side, before, (b, team) => {
    const t = b.tick
    assert.equal(team.length, 14)
    assert.ok(team.every((u) => u.hp && !u.wind && !u.contact))
    // Use precisely the original review's normalized row layout.
    review.update(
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
    path.update(JSON.stringify([state(b, side), state(b, 1 - side)]))
    if (t % 10 === 1) {
      const grid = JSON.stringify(
        team
          .map(({ sign, cmd: c }) => [c.x * sign, c.z * sign, c.ox, c.oz, c.group, c.mode, c.face])
          .sort(),
      )
      grids[t] ??= grid
      assert.equal(grid, grids[t])
    }
    if (name === 'return-30' && !side) {
      if (t === 100) details.positions100 = team.map((u) => [u.idx, u.x, u.z, u.cmd.x, u.cmd.z])
      if (t === 101) details.crossings = crossings(team)
      if (t >= 101 && t <= 600 && (!details.touch || !details.jam)) {
        for (const [i, j] of details.crossings) {
          const u = team[i],
            v = team[j]
          if (Math.hypot(u.x - v.x, u.z - v.z) > u.r + v.r + 1e-6) continue
          details.touch ??= [t, i, j]
          if (u.jam || v.jam) details.jam ??= [t, i, j]
        }
      }
      if ([101, 111, 131].includes(t)) details[t] = team.map((u) => [u.idx, u.cmd.x, u.cmd.z])
    }
  })
  const baseline = baselines[name],
    hash = sha(report(b)),
    digest = review.digest('hex')
  if (before) {
    if (!side) assert.equal(hash, baseline.hash)
    assert.deepEqual(data, baseline.data)
    if (prior[name]) {
      assert.deepEqual(tests[name], prior[name].rules)
      assert.equal(digest, prior[name].digest)
    }
    if (name === 'return-30' && !side) assert.deepEqual(archive(b), fixtures.v10)
  }
  if (!side) {
    const file = archive(b)
    assert.deepEqual(report(restore(file).b), report(b))
    if (!before && name === 'return-30') {
      assert.equal(file.rankReturn, true)
      const { rankReturn, ...unmarked } = file
      assert.throws(() => restore(unmarked))
    }
  }
  assert.equal(b.tick, end)
  step(b)
  path.update(JSON.stringify([state(b, side), state(b, 1 - side)]))
  assert.equal(b.tick, 2400)
  assert.equal(b.result.reason, 'timeout')
  return {
    data,
    hash,
    digest,
    path: path.digest('hex'),
    details,
    terminal: sha(report(b)),
    result: b.result,
    used: !!b.rankReturn,
  }
}
for (const name of Object.keys(tests)) {
  const grids = {}
  const [before, current] = [true, false].map((flag) => {
    const left = input(name, flag, 0, grids),
      right = input(name, flag, 1, grids)
    assert.equal(left.path, right.path, name)
    assert.deepEqual(left.data, right.data)
    assert.deepEqual(left.result, right.result)
    return { ...left, blueHash: right.hash, blueTerminal: right.terminal }
  })
  const stage = current.data.stages.at(-1)
  if (['single', 'wheel', 'chain90', 'straight', 'forward', 'same'].includes(name)) {
    assert.equal(current.hash, before.hash)
    assert.equal(current.path, before.path)
    assert(!current.used)
  } else {
    assert.equal(current.used, true)
    assert.ok(stage.stable && stage.stable < 600)
    assert.deepEqual(stage.off, [])
  }
  if (['return-30', 'seed73', 'round'].includes(name))
    for (const s of current.data.stages) assert(s.stable && s.stable <= s.end)
  if (name === 'return-30') {
    assert.deepEqual(before.data.stages.at(-1).off, [7, 10, 11])
    assert.deepEqual(current.data.stages[0], before.data.stages[0])
    assert.deepEqual(before.details.positions100, current.details.positions100)
    assert.deepEqual(before.details.touch, [127, 11, 12])
    assert.deepEqual(before.details.jam, [235, 7, 8])
    assert.equal(stage.jam, 1)
    assert.equal(stage.stable, 211)
  }
  evidence.cases[name] = { before, current }
  console.log(name, stage.stable, stage.jam, stage.off)
}
for (const [i, c] of turn.cases.entries()) {
  const { b, data } = turn.trial(c)
  const old = read('turn-results.json').after[i]
  assert.deepEqual(data, old.data)
  assert.equal(sha(report(b)), old.state)
  assert.deepEqual(
    data.map((d) => [d.settled, d.jam]),
    c.map((cols) => [cols === 7 ? 51 : 81, 0]),
  )
  evidence.turns.push([c, old.state])
}
for (const cfg of read('passage-results.json').results) {
  const { b, stats } = passage.trial(cfg, false, false, null, false)
  assert.equal(sha(report(b)), cfg.after.state600)
  for (const [k, v] of Object.entries(stats)) assert.deepEqual(v, cfg.after[k])
  assert.equal(stats.off.length, 0)
  if (cfg.seed === 30251 && cfg.slopes) {
    assert.deepEqual([stats.ready, stats.jam, stats.army], [468, 49, 119])
    assert(archive(b).rankMerge)
    assert.deepEqual(report(restore(archive(b)).b), report(b))
  }
  evidence.passage.push([
    cfg.seed,
    cfg.slopes,
    stats.ready,
    stats.jam,
    stats.army,
    cfg.after.state600,
  ])
}
writeFileSync('rank-results.json', JSON.stringify(evidence, null, 2) + '\n')
console.log(
  'PASS old and new archives, input digests, mirrored movement, grids, turns and 8 passage reports',
)
