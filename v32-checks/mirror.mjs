// Inspect every interval including killed shooters. A smaller asymmetric
// formation exercises the mapping from roster slots to global IDs.
import assert from 'node:assert/strict'
import { startBattle, step } from '../sim.js'
import { mirror } from '../arena.js'
import { compile } from '../strategy/compiler.js'
import { readFileSync } from 'node:fs'
import { creditStep } from '../combat-v2/credit.js'

const a = (await compile(JSON.parse(readFileSync('strategy/feedback.source.json')))).plan
const b = {
  name: '自检',
  planner: {
    capacity: 'expanded',
    feedback: true,
    coordination: [],
    unit: [['for', '@i', 2, [['set', 'u0', ['+', 'u0', 'me.lastDamage']]]]],
  },
  rules: [{ group: '*', mode: 'attack', target: 'lord', ignore: 0 }],
}
const left = [3, 2, 6, 4, 1],
  right = [3, 3, 3, 1, 5]
const forward = startBattle(19, a, b, left, right, true),
  reverse = startBattle(19, b, a, right, left, true)
const mapping = forward.units.map(
  (u) => reverse.units.find((v) => v.team !== u.team && v.idx === u.idx).id,
)
let hits = 0
while (!forward.result) {
  assert.ok(!reverse.result)
  step(forward)
  step(reverse)
  for (const [id, j] of mapping.entries()) {
    assert.deepEqual(forward.credit[id], reverse.credit[j])
    if (forward.tick % 10 === 0) hits += forward.credit[id].lastHits
  }
}
assert.ok(hits > 0)
mirror(forward, reverse)
console.log('PASS every mirrored credit row', forward.tick, hits)
// All 3-source integer contributions in [0, 6] against 1..18 remaining HP.
let checks = 0
for (let x = 0; x <= 6; x++)
  for (let y = 0; y <= 6; y++)
    for (let z = 0; z <= 6; z++)
      for (let hp = 1; hp <= 18; hp++) {
        const list = [x, y, z].map((n, id) => [1, 'brace', id, 3, n])
        function run(events) {
          const values = []
          creditStep(
            events,
            [{ idx: 2 }, { idx: 0 }, { idx: 1 }],
            () => hp,
            (r) => {
              assert.ok(r.loss >= 0 && Number.isInteger(r.loss) && r.loss <= r.amount)
              values[r.id] = r.loss
            },
          )
          assert.equal(
            values.reduce((a, b) => a + b, 0),
            Math.min(hp, x + y + z),
          )
          return values
        }
        assert.deepEqual(run(list), run([...list].reverse()))
        checks++
      }
console.log('PASS integer conservation and reversal', checks)
