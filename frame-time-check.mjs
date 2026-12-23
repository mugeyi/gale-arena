import assert from 'node:assert/strict'
import { Group } from 'three'
import { skinBatches } from './skin-batches.js'
import { startBattle } from './sim.js'
import { gripSpace } from './pike-grip.js'
import { pikeRank } from './combat-clips.js'
import { currentGrip, rankAt, stepView, trailSample, seekView } from './view-motion.js'
import { recording } from './replay.js'

// No cavalry required. The warmup must never leak into the displayed
// frame, even on a failed draw or a later switch to high quality.
{
  const scene = new Group(), grass = new Group(), patch = new Group()
  scene.add(grass)
  grass.add(patch)
  patch.count = 5340
  patch.visible = grass.visible = false
  const draw = skinBatches(scene, null, null, grass)
  let attempts = 0
  const renderer = {
    autoClear: true,
    render(target) {
      assert.equal(patch.parent, grass)
      if (target === scene) {
        assert(!patch.visible && patch.frustumCulled && patch.count === 5340)
        return
      }
      assert(target.children.includes(patch) && patch.visible && !patch.frustumCulled && patch.count === 1)
      if (++attempts === 1) throw Error('test interrupted warmup')
    },
  }
  draw(renderer)
  grass.visible = true
  assert.throws(() => draw(renderer), /interrupted warmup/)
  assert(!patch.visible && patch.frustumCulled && patch.count === 5340)
  draw(renderer)
  draw(renderer)
  assert.equal(attempts, 2)
  console.log('PASS grass warmup, restoration and retry')
}

// Reference the uncached formation routines. Compare the interpolated rank
// and the history actually consumed by later weapon and contact corrections.
let grips = 0, contacts = 0
function check(b) {
  const tick = b.tick
  const refs = []
  for (const u of b.units) {
    if (u.dead) continue
    const notes = b.notes.filter(n => n.id === u.id && (n.hit || n.code === 'yield'))
    contacts += notes.length
    const ref = { u, notes }
    refs.push(ref)
    if (u.k !== 1) continue
    ref.grip = gripSpace(u, b.units)
    ref.rank = pikeRank(u, b.units, +!!u.braced || Math.min(1, (u.setTicks || 0) / 6))
    for (const f of [0, 0.4375, 1]) {
      let weight = 0, rear = 0
      for (let n = 0; n <= 4; n++) {
        const h = n && trailSample(u, tick - n)
        const rank = h ? h.rank : ref.rank
        if (!rank) continue
        const w = rank.weight * (n === 0 ? f : n === 4 ? 1 - f : 1) / 4
        weight += w
        rear += rank.rear * w
      }
      assert.deepEqual(rankAt(b, u, f), weight > 0.00001 ? { weight, rear: rear / weight } : null)
      assert.deepEqual(currentGrip(b, u), ref.grip)
      grips++
    }
  }
  stepView(b)
  for (const { u, notes, grip, rank } of refs) {
    const row = trailSample(u, tick)
    assert.deepEqual(row.contacts, notes)
    if (grip) {
      assert.deepEqual(row.rank, rank)
      assert.deepEqual(row.grip, grip)
    }
  }
}
for (const counts of [undefined, [0, 20, 0, 0, 0]]) {
  const b = startBattle(17, undefined, undefined, counts)
  const tape = recording(b)
  while (!b.result && b.tick < 600) {
    check(b)
    tape.save(b)
  }
  for (const tick of [220, 75, 320, 220]) {
    if (tick < tape.last) check(seekView(tape, tick))
  }
}
assert(grips && contacts)
console.log('PASS', grips, 'interpolated pike samples and', contacts, 'contact records')
