import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { supportAudit } from './pose-steps.js'
import { audit } from './pose-audit.js'
import { probe, measure } from './mesh-probe.js'
import { init, report, step } from './sim.js'
import { plans } from './orders.js'
import { restore } from './replay.js'
import { renderFraction, stepView, seekView } from './view-motion.js'
import { gesture, impacts, sweepVariant } from './motion.js'
import { clips, duel, advance } from './pose-scenes.js'
import { actionFeedback, contactPose } from './contact-pose.js'

const read = (file) => JSON.parse(readFileSync(file))
const metrics = await audit()
const find = (name) => metrics.find((x) => x.name === name)
assert.equal(metrics.length, 13)
for (const x of metrics) {
  assert.equal(x.frames, 175)
  assert(x.hand < 0.00001 && x.left < 0.00001, x.name + ' rigid sockets')
  assert(x.lengthError < 1e-6 && x.linkageError < 0.00001, x.name + ' wrist or mesh deformation')
  assert(
    Math.abs(x.upper - 0.311) < 0.00001 && Math.abs(x.fore - 0.318) < 0.00001,
    x.name + ' arm lengths',
  )
  assert(x.maxElbow < 0.078 && x.maxHand < 0.08 && x.maxRotation < 13, x.name + ' pose changes')
}
assert(find('foot').reach > 0.3 && find('advance').reach > find('tight').reach + 0.1)
console.log('PASS 2,275 close-up samples, fixed grips, length, elbow and wrist continuity')
const guarded = metrics.filter((x) => x.crossings !== null)
assert.equal(guarded.length, 7)
for (const x of guarded) {
  assert(x.event[1].includes('block'))
  assert.equal(x.crossings, 0, x.name + ' shield centre plane')
  if (x.selfCrossings !== null) assert.equal(x.selfCrossings, 0, x.name + ' own guard')
  assert(x.contactGap < 0.075, x.name + ' visible contact')
  assert(
    x.approachGap > 0.14 && x.recoverGap > 0.14,
    x.name + ' contact must be distinct from anticipation and recovery',
  )
  if (x.soleIdle !== null) assert(x.soleIdle < 0.004, x.name + ' stable support')
}
const ids = ['shield', 'second', 'third'].map((name) => find(name).event[0])
assert.equal(new Set(ids.map((t) => sweepVariant(0, t))).size, 3)
assert.equal(new Set(ids.map((t) => gesture(0, 0, t, 6, t - 2).join())).size, 3)
// Isolate body timing from the approach and the opponent's recoil.
for (const variantTick of ids) {
  const poseAt = (age, cancelWeight = 1) =>
    contactPose({ id: 0, k: 0 }, gesture(0, 0, variantTick, 6, variantTick + age, cancelWeight), {
      variantTick,
      age,
      pre: 6,
      cancelWeight,
      gap: 1.25,
      phase: 0,
      power: 0,
      braced: 0,
      breath: 0,
      guard: 0,
      high: 0,
      collapse: 0,
    })
  const rest = poseAt(-6),
    load = poseAt(-4),
    push = poseAt(-2),
    contact = poseAt(0)
  assert(load.sink < rest.sink && load.shift < rest.shift)
  assert(push.foot > load.foot && push.hipYaw > rest.hipYaw && push.turn < rest.turn)
  assert(contact.turn > push.turn && contact.right.p[0] > push.right.p[0])
  assert(poseAt(2).hipYaw < contact.hipYaw && poseAt(2).turn > contact.turn)
  assert.equal(poseAt(-2, 0.5).foot, push.foot / 2)
  assert.equal(poseAt(-2, 0).hipYaw, rest.hipYaw)
  assert.equal(poseAt(-2, 0).foot, 0)
  assert.equal(poseAt(13).foot, 0)
}
assert(find('third').maxTip < 0.18, 'rising cut tip travel per 1/120 s')
console.log('PASS shield load, heel drive, hip lead, shoulder follow-through and rising cut')
assert.equal(find('open').event[1], 'strike')
assert.equal(find('open').selfCrossings, 0)
console.log('PASS 7 blocked clips, shield-plane check, feet, 3 distinct sweeps and unblocked clip')
const supports = await supportAudit()
assert.equal(supports.length, 4)
for (const row of supports) {
  assert.equal(row.free, 0)
  assert(row.contact < 0.03 && row.distance < 0.09 && row.slip < 0.012, row.name + ' sliding sole')
}
console.log('PASS deceleration and short step, support during all four close approaches')
const draw = await probe()
for (const c of clips.filter((c) => c.id === undefined)) {
  const b = advance(duel(c), c.tick)
  const original = JSON.stringify(b)
  const t = c.tick - 0.25
  const parts = draw(b, t, 0, true)
  const near = measure(b, t, parts),
    far = measure(b, t, draw(b, t, 0, false))
  assert.deepEqual(near, far, c.name + ' pose quality parity')
  assert.deepEqual(draw(b, t, 0, true), parts, c.name + ' paused pose changed')
  const event = b.events.find((x) => x[0] === c.tick && x[2] === 0)
  assert.equal(actionFeedback(b.events, c.tick).has(0), event[1].includes('block'))
  assert(!actionFeedback(b.events, t).has(0))
  const reaction = { units: b.units, events: [event] }
  assert.equal(impacts(reaction, t).size, 0)
  assert.equal(impacts(reaction, c.tick).get(2).weight, 0)
  assert(impacts(reaction, c.tick + 0.5).get(2).weight > 0)
  assert.equal(JSON.stringify(b), original)
}
console.log('PASS paused vs redrawn, near vs far, no anticipation of hit events or mutation')
const source = read('trend-901.json')
const { tape } = restore(source)
const battle = init(source.seed, ...source.plans, ...source.counts, false, false, true, true, true, 0)
const death = source.events.find((e) => e[1] === 'death')
const moments = [
  [225, 36],
  [death[0] + 1, death[2]],
  [death[0] + 4, death[2]],
  [327, 5],
  [444, 5],
  [444, 18],
  [616, 72],
  [806, 72],
  [968, 18],
].sort(([a], [b]) => a - b)
for (const [tick, id] of moments) {
  while (battle.tick < tick) stepView(battle)
  const replay = seekView(tape, tick)
  assert.deepEqual(report(battle), report(replay))
  for (const t of [tick - 0.92, tick - 0.5, tick]) {
    for (const quality of [false, true]) {
      const a = draw(battle, t, id, quality),
        b = draw(replay, t, id, quality)
      assert.deepEqual(a, b, 'live vs seek ' + tick + ' #' + id + ' ' + quality)
    }
  }
}
while (!battle.result) stepView(battle)
assert.deepEqual(report(battle), report(source))
assert.equal(renderFraction({ dead: 10 }, { tick: 10 }, 9.5), 0.5)
assert.equal(renderFraction({ dead: 10 }, { tick: 11 }, 10.1), 1)
assert.equal(renderFraction({ dead: 10 }, { tick: 12 }, 11.8), 1)
console.log('PASS replay and linear playback match at fractional times, no repeated final displacement')
const previousMatch = () =>
  init(17, plans[0], plans[1], undefined, undefined, false, false, true, true, false, 0)
const normal = previousMatch(),
  visible = previousMatch()
let prev,
  largest = 0
while (!normal.result) {
  step(normal)
  stepView(visible)
  if (normal.tick % 90 === 0) draw(visible, normal.tick - 0.25, -1, false)
  if (normal.tick >= 914 && normal.tick <= 919) {
    for (let i = 1; i <= 6; i++) {
      const parts = draw(visible, normal.tick - 1 + i / 6, 57, false)
      const e = parts.gear01[0].elements
      const dir = e.slice(4, 7)
      if (prev) largest = Math.max(largest, Math.hypot(...dir.map((x, i) => x - prev[i])))
      prev = dir
    }
  }
}
assert(largest > 0 && largest < 0.26, 'partner death interrupted an animation')
assert.deepEqual(report(visible), report(normal))
console.log('PASS partner falls during motion, full 50v50 playback matches direct stepping')
const prior = read('poses-v20/checkpoints.json'),
  current = read('poses-v21/checkpoints.json')
assert.equal(current.flatMap((c) => c.shots).length, 117)
assert.deepEqual(current, prior)
assert.deepEqual(
  current.map(({ name, tick }) => [name, tick]),
  clips.map(({ name, tick }) => [name, tick]),
)
console.log('PASS 117 matched WebGL capture reports')
