// Only public inputs and constructed two-unit controls. No variant is imported
// by the app, packaged or allowed to write official battle/competition files.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { loader, folder, record, system, read, hash } from './lab.mjs'
import { fork } from './performance.mjs'
import { environment } from '../strategy/session.js'
import { startBattle, step } from '../sim.js'
const dir = folder('probes')
console.log(dir)
const control = loader('.')
const facing = fork(join(dir, 'facing'), 'sim.js', (src) =>
  src
    .replace(
      '  let da = wrap(face - u.a),',
      `  const walk = !m && c?.mode === 'move' && left > 0.16 && !u.watch
  const bearing = face
  if (walk) face = c.face
  let da = wrap(face - u.a),`,
    )
    .replace(
      '  u.dx = (u.sign * Math.cos(u.a) * u.speed) / hz\n  u.dz = (u.sign * Math.sin(u.a) * u.speed) / hz',
      '  u.dx = (u.sign * Math.cos(walk ? bearing : u.a) * u.speed) / hz\n  u.dz = (u.sign * Math.sin(walk ? bearing : u.a) * u.speed) / hz',
    ),
)
const lateral = fork(join(dir, 'lateral'), 'sim.js', (src) =>
  src.replace(
    'const riding = !counter && m && u.k === 4 &&',
    'const riding = !counter && ((m && u.k === 4) || u.k === 2) &&',
  ),
)
const experimentEngine = async (load) =>
  hash((await load('source-inputs.js')).sources(['cup.js', 'league.js', 'sim.js']))
const output = {
  ...system,
  env: environment(),
  facingEngine: await experimentEngine(facing),
  lateralEngine: await experimentEngine(lateral),
}
const spread = read('strategy/spread.json'),
  advance = read('strategy/advance.json')
const feedback = {
  ...spread,
  planner: { unit: [['if', 'u0', [['order', 2]]]] },
  rules: [...spread.rules, { group: 'bow', mode: 'move', at: [-23, 0] }],
}
function archer(swap, enable, watchSlot = 29) {
  const b = startBattle(17, ...(swap ? [advance, feedback] : [feedback, advance]))
  const u = b.units[swap * 50 + watchSlot]
  const notes = []
  let first = null,
    issued,
    actual
  while (b.tick < 211) {
    if (b.tick === 210 && enable && notes.some((n) => n.code === 'wide' && n.tick <= b.tick)) {
      // Offline counterfactual. One bit about this archer's own resolved shot.
      b.tactics[swap][u.k][u.j].memory[0] = 1
    }
    const trace = { id: u.id }
    step(b, trace)
    if (b.tick === 171) {
      issued = u.cmd.target
      // Execution can still change before the start of the attack.
    }
    if (b.tick === 174)
      actual =
        b.notes.find((n) => n.id === u.id && n.code === 'prepare')?.target ?? trace.execution.target
    if (b.tick === 210) first = hash([u.cmd, u.x, u.z, notes, b.events])
    notes.push(...b.notes.filter((n) => n.id === u.id && n.tick >= 171))
  }
  return {
    issued,
    actual,
    first,
    wide: notes.find((n) => n.code === 'wide')?.tick ?? null,
    mode: u.cmd.mode,
  }
}
output.feedback = []
for (const team of [0, 1]) {
  const prior = archer(team, false),
    after = archer(team, true)
  assert.equal(prior.first, after.first)
  assert.deepEqual(
    [prior.issued, prior.actual, prior.wide, prior.mode, after.mode],
    [87 - team * 50, 86 - team * 50, 209, 'attack', 'move'],
  )
  const guard = archer(team, false, 0)
  assert.deepEqual(archer(team, true, 0), guard)
  output.feedback.push({ team, prior, after, negative: guard })
}
async function scenario(load, task, swap, negative) {
  const sim = await load('sim.js')
  const guard = task === 'facing'
  const counts = guard ? [1, 0, 0, 0, 0] : [0, 0, 1, 0, 0]
  const foeCounts = [1, 0, 0, 0, 0]
  const stationary = { group: '*', mode: 'hold', at: [-52, 0] }
  const plan = {
    name: '探针',
    rules: [
      guard
        ? { group: 'guard', mode: 'move', face: 0, at: negative ? [-28, 0] : [-40, 12] }
        : { group: 'bow', mode: 'kite', range: 14 },
      stationary,
    ],
  }
  const foe = {
    name: '参照',
    rules: [{ group: 'guard', mode: 'move', at: [negative ? -30 : -7, 0] }, stationary],
  }
  const b = sim.startBattle(
    17,
    ...(swap ? [foe, plan, foeCounts, counts] : [plan, foe, counts, foeCounts]),
  )
  const u = b.units[swap * 2],
    v = b.units[(1 - swap) * 2]
  if (!guard) {
    u.x = u.sign * -7
    v.x = v.sign * (negative ? -30 : -7)
  }
  let shots = 0
  for (let i = 0; i < (guard ? 40 : negative ? 20 : 80); i++) {
    sim.step(b)
    shots += b.notes.filter((n) => n.id === u.id && n.code === 'release').length
  }
  const round = (n) => Number(n.toFixed(4))
  return {
    x: round(u.sign * u.x),
    z: round(u.sign * u.z),
    a: round(u.a),
    distance: round(Math.hypot(u.x - v.x, u.z - v.z)),
    shots,
    hp: u.hp,
    targetHP: v.hp,
  }
}
for (const [task, load] of [
  ['facing', facing],
  ['lateral', lateral],
]) {
  const cases = []
  for (const swap of [0, 1]) {
    const before = await scenario(control, task, swap, false),
      after = await scenario(load, task, swap, false)
    const normal = await scenario(control, task, swap, true)
    assert.deepEqual(await scenario(load, task, swap, true), normal)
    assert.notDeepEqual(before, after)
    if (task === 'facing') assert(Math.abs(after.a) < 0.01 && Math.abs(before.a) > 1)
    else assert(Math.abs(after.z) > Math.abs(before.z))
    cases.push({ before, after, normal })
  }
  assert.deepEqual(cases[0], cases[1])
  output[task] = cases
  console.log(task, cases[0])
}
record(join(dir, 'results.json'), output)
