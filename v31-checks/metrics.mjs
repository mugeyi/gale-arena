// Synthetic observation stream only. No tournament input or simulation state is changed.
import assert from 'node:assert/strict'
import { insights } from '../strategy/insights.js'

const unit = (id, team, k, x) => ({ id, team, k, x, z: 0, hp: 100 })
const b = {
  units: [unit(0, 0, 5, 0), unit(1, 1, 5, 20), unit(2, 1, 3, 9), unit(3, 0, 1, 1)],
  plans: [{ rules: [{}, {}] }],
  tick: 1,
}
const analysis = insights(b, [0], 0)
analysis.settle([])
const side = analysis.output.sides[0]
assert.equal(side.firstBreach, null)
assert.equal(side.soloSteps, 0)
b.units[2].x = 8
b.tick = 2
b.units[0].hp = 88
analysis.settle([[2, 'arrow', 2, 0, 12]])
assert.equal(side.firstBreach.tick, 2)
assert.equal(side.nearbyAllies, 1)
assert.equal(side.firstHit.loss, 12)
b.units[2].x = 5
b.units[3].hp = 0
for (b.tick = 3; b.tick <= 72; b.tick++) analysis.settle([])
assert.equal(side.soloSteps, 70)
assert.equal(side.soloClose, 70)
assert.equal(side.lastHit.tick, 2)
for (const [ordered, target] of [
  [null, 1],
  [1, 1],
  [1, 2],
]) {
  analysis.observe({
    team: 0,
    id: 0,
    execution: {
      ordered,
      target,
      changed: ordered !== null && ordered !== target,
      override: 'ignore',
    },
  })
}
const a = analysis.output.actors[0]
assert.deepEqual([a.moves, a.ordered, a.changed, a.changedBy.ignore], [3, 2, 1, 1])
console.log('PASS range boundaries, surviving allies, solo pressure and actual retargets')
