// Live movement trials run under V2. Historical report hashes belong to
// the old engine and are checked by test:legacy:m42 in a separate tree.
import assert from 'node:assert/strict'
import control from './combat-checks/movement.json' with { type: 'json' }
import { examples, trial as passage } from './passage-trial.js'
import { cases, trial } from './turn-trial.js'
import { scenarios, exercise } from './resume-trial.js'
import { archive, restore } from './replay.js'
import { report } from './sim.js'

for (const config of cases) {
  const { b, data } = trial(config)
  assert.equal(b.combatVersion, 2)
  assert.deepEqual(
    data.map((d) => [d.settled, d.jam]),
    config.map((n) => [n === 7 ? 51 : 81, 0]),
  )
  assert.deepEqual(report(restore(archive(b)).b), report(b))
}
assert.throws(() => archive(trial(cases[0], true).b), /不可导出/)
for (const spec of examples) {
  for (const swap of [false, true]) {
    const changes = []
    let guard
    passage(
      spec,
      false,
      swap,
      (b) => {
        if (b.tick < 370) return
        const next = b.units.find((u) => u.team === +swap && u.idx === 18).cmd.group
        if (guard !== undefined && guard !== next) changes.push([b.tick, next])
        guard = next
      },
      false,
    )
    assert.deepEqual(
      changes,
      [
        [spec.join, 9],
        [spec.split, 3],
      ].sort(([a], [b]) => a - b),
    )
  }
}
let total = 0
for (const name of Object.keys(scenarios)) {
  const forward = await exercise(name, 0)
  const reverse = await exercise(name, 1)
  assert.deepEqual(forward.arrival, reverse.arrival)
  assert.deepEqual(forward.trigger, reverse.trigger)
  for (const run of [forward, reverse]) {
    const ref = control.runs.find((r) => r.name === name && r.side === run.side)
    assert.deepEqual(run.arrival, { first: ref.first, stable: ref.stable, off: ref.off })
    // rankTurns is a plan flag already present at tick zero. The original
    // control sampled flags only after stepping the battle.
    const { rankTurns, ...observed } = ref.flags
    if (rankTurns) observed.rankTurns = 0
    assert.deepEqual(run.trigger, observed)
    assert.equal(run.baseline.archive, ref.hash)
    for (const t of scenarios[name].cuts) {
      const branch = run.cuts[t]
      assert(branch.same && branch.history && branch.restored && branch.version === 1)
      assert.equal(branch.final.archive, run.baseline.archive)
      total++
    }
  }
  console.log('PASS', name, forward.arrival.stable, forward.trigger)
}
console.log('PASS V2 movement and replay', cases.length, 'turns,', total, 'continuations')
