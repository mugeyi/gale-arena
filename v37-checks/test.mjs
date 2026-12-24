import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { bundle } from '../kit-manifest.mjs'
import { builtin, mirror } from '../arena.js'
import { archive, restore } from '../replay.js'
import { finish, limit, report, startBattle, step } from '../sim.js'
import { losses, outcomes } from '../strategy/outcomes.js'
import { pressure, ending } from '../strategy/pressure.js'
import { digest, environment } from '../strategy/session.js'
mkdirSync('.work', { recursive: true })
const root = mkdtempSync(resolve('.work/v37-test-'))
for (const [key, bytes] of Object.entries(bundle().files)) {
  const path = join(root, key)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, bytes, { flag: 'wx' })
}
const cli = (...args) =>
  JSON.parse(
    execFileSync(process.execPath, ['strategy.js', ...args], {
      cwd: root,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 32 * 1024 * 1024,
    }),
  )
const env = cli('doctor', '--resources')
assert.equal(env.tools, environment().tools)
const trace = (actor, ...args) =>
  cli('trace', '17', '0', '1', actor, ...args, '--outcomes', '--summary')
const samples = []
const battles = [false, true].map((swap) => {
  const result = trace('a:*,b:*', ...(swap ? ['--swap'] : []))
  const o = result.outcomes
  assert.deepEqual(o.counts, { arrive: 213, wide: 183, friend: 31, intercept: 4 })
  assert.equal(o.fired, 431)
  assert.equal(o.afterDeath, 1)
  assert.equal(o.unreleased.holdFire, 322)
  assert.equal(o.unreleased.break, 11)
  assert.equal(o.closing.length, 0)
  assert.equal(o.shots.filter((s) => s.release).length, 431)
  assert.equal(new Set(o.shots.map((s) => JSON.stringify(s.key))).size, o.shots.length)
  assert(o.shots.some((a) => a.loss?.mounted && a.loss.ordered > 0))
  assert(o.shots.some((a) => a.ordered !== a.moving))
  assert(o.shots.some((a) => a.retarget && a.aim !== a.moving))
  assert(
    o.shots.some((a) => a.status === 'unreleased' && a.reason === 'holdFire' && a.by !== undefined),
  )
  const b = finish(startBattle(17, builtin[+swap], builtin[1 - Number(swap)]))
  assert.deepEqual(result.hashes, { state: digest(report(b)), events: digest(b.events) })
  const s = o.pressure.sides.find((x) => x.side === 'b')
  assert(s.lastDamage && s.nearStarts > 0)
  assert(s.windows.some((w) => w.reasons.cooldown))
  assert.equal(s.hp, 0)
  assert.equal(s.sinceLast, 0)
  assert.equal(s.lastDamage.tick, b.tick)
  assert(
    s.windows.every(
      (w) => Object.values(w.reasons).reduce((a, v) => a + v, 0) === (w.exit ?? b.tick) - w.enter,
    ),
  )
  const normalize = (a) => [
    a.key[0],
    ...a.key.slice(2),
    a.aimSlot,
    a.contactSlot,
    a.status,
    a.settled,
    a.loss?.credit,
  ]
  const shots = o.shots
    .filter((a) => a.release)
    .map(normalize)
    .sort()
  samples.push({
    hashes: result.hashes,
    fired: o.fired,
    counts: o.counts,
    unreleased: o.unreleased,
    effects: o.effects,
    afterDeath: o.afterDeath,
    normalized: digest(shots),
    windows: s.windows.length,
    starts: s.nearStarts,
    dry: s.longestDry,
    last: s.lastDamage.tick,
  })
  return b
})
mirror(...battles)
assert.equal(samples[0].normalized, samples[1].normalized)
const { tape } = restore(archive(battles[0]))
assert.equal(tape.seek(291).units[80].cmd.target, 7)
assert.equal(tape.seek(292).units[80].field.start, 292)
assert(tape.seek(306).events.some((e) => e[0] === 306 && e[1] === 'fire' && e[2] === 80))
assert.equal(tape.seek(324).units[6].hp - tape.seek(325).units[6].hp, 17)
const partial = trace('b:30', '320', '323').outcomes
assert.deepEqual(partial.opening, [[80, 292, 306]])
assert.deepEqual(partial.closing, partial.opening)
assert.equal(partial.shots[0].status, 'inFlight')
assert(!('contact' in partial.shots[0]))
assert.deepEqual(partial.damage, [])
const hit = trace('b:30', '324', '324').outcomes
assert.equal(hit.fired, 0)
assert.equal(hit.feedback[0].status, 'pending')
assert.deepEqual(
  [hit.shots[0].pre, hit.shots[0].aim, hit.shots[0].contact, hit.shots[0].loss.ordered],
  [291, 7, 6, 17],
)
assert.deepEqual(trace('b:30', '324', '330', '--swap').outcomes.shots[0].shot, [30, 292, 306])
assert.equal(trace('b:30', '324', '330').outcomes.feedback[0].status, 'disabled')
writeFileSync(
  join(root, 'enabled.json'),
  JSON.stringify({ ...builtin[1], planner: { ...builtin[1].planner, feedback: true } }),
)
const enabled = cli(
  'trace',
  '17',
  '0',
  'enabled.json',
  'b:30',
  '291',
  '330',
  '--outcomes',
  '--summary',
).outcomes
const next = enabled.feedback.find((x) => x.decision === 330)
assert.equal(next.status, 'available')
assert.equal(next.value.lastDamage, 17)
const end = trace('a:*,b:*', '--field', 'bows').outcomes
assert.equal(end.closing.length, 2)
assert.equal(end.shots.filter((a) => a.status === 'inFlight').length, 2)
const units = battles[0].units
const events = [
  [5, 'arrow', 0, 50, 29],
  [5, 'strike', 1, 50, 16],
]
const credit = []
for (const order of [events, events.toReversed()]) {
  const r = losses(order, units, () => 32).sort((a, b) => a.id - b.id)
  assert.deepEqual(
    r.map((x) => x.credit),
    [21, 11],
  )
  credit.push(r.map((x) => x.ordered))
}
assert.deepEqual(credit, [
  [29, 3],
  [16, 16],
])
const grouped = losses([...events, [5, 'strike', 0, 50, 5]], units, () => 32)
assert.equal(grouped[0].credit, null)
assert.equal(grouped[0].groupCredit, grouped[2].groupCredit)
assert.equal(grouped[0].groupCredit + grouped[1].credit, 32)
const attack = { name: '进', rules: [{ group: '*', mode: 'attack' }] }
const endings = []
for (const winner of [-1, 0, 1, null]) {
  const b = startBattle(7, attack, attack, [0, 0, 0, 0, 0])
  b.tick = limit - 20
  for (const u of b.units) {
    u.hp = u.team === winner ? 100 : 1
    u.x = (u.team ? 1 : -1) * (winner === null ? 32 : 1.8)
  }
  finish(b)
  assert.equal(b.tick, limit)
  endings.push(ending(b.result))
}
assert.deepEqual(endings, ['both', 'last-step', 'last-step', 'timeout'])

// Controlled movement across the circle between two decision ticks.
const b = startBattle(17),
  lord = b.units[99],
  u = b.units[0]
const p = pressure(b, 0, 3, (v) => v.team)
for (let t = 0; t < 12; t++) {
  b.tick = t
  u.x = lord.x + (t >= 3 && t < 7 ? 2 : 9)
  u.z = lord.z
  const rows = new Map()
  p.before(rows)
  b.tick++
  p.after(
    rows,
    [4, 8].includes(b.tick)
      ? [{ tick: b.tick, id: 0, target: 99, ordered: 2, mounted: false }]
      : [],
  )
}
const s = p.output().sides[1]
assert.equal(s.between, 1)
assert.deepEqual([s.windows[0].enter, s.windows[0].exit], [3, 7])
assert.equal(s.lastDamage.tick, 8)
assert.deepEqual(s.longestDry, { first: 9, last: 12, steps: 4 })
assert(Number.isFinite(s.windows[0].support.intercept.ticks))
// Force two release gates on the public arrow after its aim lock.
const gates = []
for (const reason of ['cancel', 'range']) {
  const sim = startBattle(17, builtin[0], builtin[1])
  while (sim.tick < 291) step(sim)
  const ledger = outcomes(sim, [80], { from: 291, ids: [0, 1], environment: env, swap: false }, 3)
  while (sim.tick < 306) {
    if (sim.tick === 305) {
      if (reason === 'cancel') sim.units[80].wind = 0
      else sim.units[7].x = -45
    }
    const rows = new Map([[80, { id: 80 }]]),
      offset = sim.events.length
    ledger.before(rows)
    step(sim, rows)
    ledger.after(rows, sim.events.slice(offset))
  }
  const x = ledger.output()
  assert.deepEqual([x.fired, x.counts.wide, x.unreleased[reason]], [0, 0, 1])
  gates.push(x.shots[0].reason)
}
// Inject only diagnostic notes to exercise cancellation codes without changing combat.
const synthetic = startBattle(17)
const o = outcomes(synthetic, [28], { from: 0, ids: [0, 1], environment: env, swap: false }, 3)
for (const reason of ['cancel', 'range', 'flinch', 'rear', 'angle']) {
  const rows = new Map([[28, { id: 28 }]])
  o.before(rows)
  const start = ++synthetic.tick
  synthetic.notes = ['prepare', reason].map((code) => ({
    tick: start,
    id: 28,
    mode: 'shoot',
    code,
    target: 60,
    start,
    end: start + 14,
  }))
  o.after(rows, [])
}
const cancelled = o.output()
assert.equal(cancelled.fired, 0)
assert.equal(cancelled.counts.wide, 0)
assert.equal(cancelled.unreleased.range, 1)
const evidence = {
  env,
  samples,
  example: hit.shots[0],
  next,
  bowsInFlight: end.closing,
  credit,
  grouped,
  endings,
  gates,
  cancelled: cancelled.unreleased,
  between: s.windows[0],
}
writeFileSync(join(root, 'evidence.json'), JSON.stringify(evidence, null, 2) + '\n')
console.log('PASS V37', root)
