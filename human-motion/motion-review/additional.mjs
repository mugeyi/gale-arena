// Compare the two most recent *after* tracks. The lance suite also
// retains its own older baseline for the historical regression assertions.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import assert from 'node:assert/strict'
import { init } from '../../sim.js'
import { plans, presets } from '../../orders.js'
import { stepView, riderAim } from '../../view-motion.js'
import { Vector3 as V } from 'three'
import { open } from '../sword-shield/metrics.mjs'
import { clearance } from '../lance-contact/neck.mjs'
import { output, previous, current } from './stage.mjs'
const gameFolder = process.env.LANCE_OUTPUT || readFileSync(join(output, 'lance-output.txt'), 'utf8').trim()
assert(/^lance-contact-review-[a-zA-Z0-9_-]+$/.test(gameFolder))
const data = (folder, file) => JSON.parse(readFileSync(join(folder, file + '.json')))
const source = data(output, 'source')
const read = (dir, version) => {
  const check = data(dir, 'tracks'),
    game = data(dir, 'game')
  assert.equal(check.build, version ? source.build : source.previous)
  assert.equal(game.game, version ? source.game : source.previousGame)
  assert.equal(game.engine, source.engine)
  return { check, game }
}
const a = read(dirname(previous), 0),
  b = read(join('.work', gameFolder), 1)
assert.equal(a.check.rows.length, b.check.rows.length)
const rows = b.check.rows.map((r, i) => {
  const pair = (p) => {
    const x = p.check.rows[i],
      y = p.game.rows[i]
    assert.equal(x.label, r.label)
    assert.equal(y.label, r.label)
    assert.equal(x.signature, r.signature)
    assert.equal(y.signature, b.game.rows[i].signature)
    assert.deepEqual(
      x.frames.map((f) => f.t),
      r.frames.map((f) => f.t),
    )
    assert.deepEqual(
      y.frames.map((f) => f.t),
      b.game.rows[i].frames.map((f) => f.t),
    )
    const m = p.check.summary[i]
    return {
      contact: m.now,
      peak: m.peak,
      gap: m.gap,
      gameGap: y.gap,
      wrist: m.wrist,
      elbow: m.elbow,
      jump: m.jump,
      grip: x.after.grip,
    }
  }
  return {
    name: r.label,
    n: r.frames.length,
    gameN: b.game.rows[i].frames.length,
    old: pair(a),
    now: pair(b),
  }
})
assert.equal(rows.length, 39)
assert(rows.every((r) => r.now.peak < 2 && r.now.gap > 0 && r.now.gameGap > 0 && r.now.grip < 0.01))
const limits = Object.fromEntries(
  Object.keys(rows[0].now).map((k) => [
    k,
    ['old', 'now'].map((side) =>
      (['gap', 'gameGap'].includes(k) ? Math.min : Math.max)(...rows.map((r) => r[side][k])),
    ),
  ]),
)
const changing = b.check.changes
const counts = {
  pairs: rows.length,
  lab: rows.reduce((n, r) => n + r.n, 0),
  game: rows.reduce((n, r) => n + r.gameN, 0),
  switching: changing.length,
  switchGap: Math.min(...changing.map((r) => r.clearance)),
}
const deaths = []
const look = data(join(output, 'aim'), 'extended')
// The view turning diagnostic also prints error for dead actors. Resolve
// the worst values with the exact two orders to distinguish those records.
for (const r of look.rows.filter((r) => r.aim[1] > 3)) {
  const b = init(17, plans[r.i], plans[r.j], presets.mounted, presets.mounted)
  const { u: id, t } = r.worst
  while (b.tick < t && !b.result) stepView(b)
  const u = b.units[id],
    events = b.events.filter((e) => e[0] === t && e[2] === id)
  assert.equal(u.dead, t)
  assert(events.some((e) => e[1] === 'fire'))
  deaths.push({ i: r.i, j: r.j, t, id, events, yaw: u.a, look: u.look, pose: riderAim(u, t, 1) })
}
// Sample the fastest of the charging thrusts more densely, including
// follow-through beyond contact. Measure the deformed neck at every step.
async function thrust(dir) {
  const base = await open(dir)
  const session = base.setup({ key: 'rushCav', id: 2 })
  const trace = []
  let previousElbow, previousHand
  for (let i = 0; i <= 384; i++) {
    const t = 34 + i / 128,
      { p, group } = session.at(t)
    const gap = clearance(group.getObjectByName('Mount-2'), p.weapon.mat).clearance
    const elbow = p.root.getObjectByName('ForearmR').getWorldPosition(new V())
    const rotation = p.root.getObjectByName('HandR').quaternion.clone()
    trace.push({
      t,
      gap,
      step: previousElbow ? 1000 * elbow.distanceTo(previousElbow) : 0,
      turn: previousHand ? (rotation.angleTo(previousHand) * 180) / Math.PI : 0,
    })
    previousElbow = elbow
    previousHand = rotation
  }
  session.dispose()
  return {
    gap: Math.min(...trace.map((t) => t.gap)),
    elbow: Math.max(...trace.map((t) => t.step)),
    wrist: Math.max(...trace.map((t) => t.turn)),
    trace,
  }
}
const dense = { old: await thrust(previous), now: await thrust(current) }
assert(dense.now.gap > 0)
const report = { source: source.build, gameFolder, limits, counts, rows, deaths, dense }
console.log(counts, limits, 'same-tick deaths', deaths.length)
writeFileSync(join(output, 'additional.json'), JSON.stringify(report, null, 2))
