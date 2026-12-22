import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { startBattle, init, step, finish, report, observe, hz, limit } from './sim.js'
import { archive, restore, recording } from './replay.js'
import { api, format, rules, currentCup, prepare, pair, mirror } from './arena.js'
import { openObject } from './replay-analysis/index.js'
import { cases, playExample } from './wheel-cases.js'
import { createTrack } from './wheel-tape.js'
import { screenRecording } from './wheel-frames.js'
import { previewMatches } from './mount-ui.js'
import { plans } from './orders.js'
import { chapters, practice } from './ride-scenes.js'
import { bowChapters, bowDrill } from './bow-scenes.js'
import { mountChapters, mountDrill } from './mount-scenes.js'
import { sources } from './source-inputs.js'

const read = (f) => JSON.parse(readFileSync(f))
const digest = (data) => createHash('sha256').update(JSON.stringify(data)).digest('hex')
const engine = sources(['cup.js', 'league.js', 'sim.js'])
console.log(process.version, process.platform, digest(engine))
const modules = sources([
  'main.js',
  'wheel.js',
  'moves.js',
  'cup-worker.js',
  'turn-view.js',
  'passage-view.js',
  'rank-view.js',
  'bypass-view.js',
  ...Object.keys(engine),
])
for (const f of Object.keys(modules))
  assert(!/^(classic\.js|mount-contact\.js|history\/|baseline-|combat-lab\/)/.test(f), f)
assert.deepEqual([hz, limit], [20, 2400])
assert.deepEqual({ format, api, rules }, currentCup)
assert.deepEqual((await import('./combat-v2/version.js')).expandedCup, {
  format: 'gale-cup/10',
  api: 'gale-plan/10',
  rules: 'gale-m4/4',
})
assert.deepEqual(currentCup, { format: 'gale-cup/11', api: 'gale-plan/11', rules: 'gale-m4/4' })
for (const f of ['cup-small', 'cup-demo', 'mount-cup', 'bow-cup', 'cup-v2', 'cup-v2-small']) {
  const spec = read(f + '.json')
  if (!spec.entries.length) spec.entries = [0, 1]
  await prepare(spec)
}
const old = read('history/schedules/mount-cup.json')
await assert.rejects(prepare(old), /历史赛事/)
await assert.rejects(pair(old, {}), /历史赛事/)
await assert.rejects(prepare({ ...old, format }), /版本/)
await assert.rejects(openObject({ spec: { ...old, format } }), /spec/)
const args = [17, plans[0], plans[1], undefined, undefined, false, false, true, true, false]
assert.throws(() => init(...args, 63, 1), /V2/)
for (const mask of [0, 7, 31]) assert.throws(() => init(...args, mask), /V2/)
assert.throws(() => init(17, undefined, undefined, undefined, undefined, true), /V2/)
for (const bad of [
  { combatVersion: 1 },
  { combatVersion: undefined },
  { trial: {} },
  { ruleset: 7 },
  { classic: true },
  { legacy: true },
]) {
  for (const fn of [step, finish, report, archive, recording])
    assert.throws(() => fn({ ...init(), ...bad }), /V2/)
}
const example = cases[0]
for (const b of [
  init(17),
  startBattle(17),
  playExample(example, true),
  createTrack(example, false).b,
]) {
  const f = archive(b)
  assert.deepEqual([f.version, f.combatVersion, f.movementVersion, f.ruleset], [11, 2, 1, 63])
  assert(!('trial' in f || 'notes' in f))
}
console.log('PASS V2-only imports, constructors, scheduled jobs and archive identity')

// Both starting distances come from the pre-cutover V2 engine. The closing
// phase changes when the commanders meet, so use its own boundary fixture.
const attack = { name: '进', rules: [{ group: '*', mode: 'attack' }] }
for (const [start, distance] of [
  [0, 1.7],
  [limit - 20, 1.8],
]) {
  for (const winner of [-1, 0, 1]) {
    const duel = startBattle(7, attack, attack, [0, 0, 0, 0, 0])
    duel.tick = start
    for (const u of duel.units) {
      u.x = u.team ? distance : -distance
      u.hp = u.team === winner ? 100 : 1
    }
    finish(duel)
    assert.deepEqual(duel.result, {
      winner,
      tick: start + 20,
      reason: winner < 0 ? 'both' : 'commander',
    })
    assert.equal(duel.events.filter((e) => e[1] === 'strike').length, 2)
    const digestBefore = digest(report(duel))
    step(duel)
    assert.equal(digest(report(duel)), digestBefore)
  }
}
console.log(
  'PASS simultaneous casualties, both winners, time limit precedence and inert terminal states',
)

const b = init(17)
const tape = screenRecording(b)
let mid
while (!b.result) {
  step(b)
  tape.save(b)
  if (b.tick === 243) assert(b.notes.some((n) => n.id === 46 && n.code === 'friend'))
  if (b.tick === 475) mid = archive(b)
}
const full = archive(b)
// Byte-for-byte reference from the V2 integration, before removing V1.
assert.equal(digest(full), '5475a333d22c892fcfa3afaf8a41a5274268023c24415be93793de25d68053f0')
assert.deepEqual(
  full.decisions.map((d) => d.tick),
  Array.from({ length: 216 }, (_, i) => i * 10),
)
assert.deepEqual(full.events.find((e) => e[0] === 269 && e[2] === 39)?.slice(1, 5), [
  'charge-mount',
  39,
  94,
  0,
])
assert(full.events.some((e) => e[0] === 325 && e[1] === 'arrow' && e[2] === 80 && e[3] === 6))
assert.deepEqual(archive(tape.seek(475)), mid)
const { b: resumed } = restore(mid)
const [own, foe] = observe(
  resumed.units.filter((u) => u.hp),
  0,
  true,
  resumed.tick,
  resumed.mounts,
)
for (const u of [...own, ...foe])
  for (const k of ['stroke', 'field', 'notes', 'parry']) assert(!(k in u))
for (const u of foe) for (const k of ['cmd', 'wind', 'ready', 'run', 'lane']) assert(!(k in u))
assert.equal(digest(archive(finish(resumed))), digest(full))
assert.equal((await openObject(mid)).query().info.combatVersion, 2)
assert.equal((await openObject(full)).query().info.events, 1401)
for (const bad of [
  { version: 10 },
  { movementVersion: undefined },
  { combatVersion: 1 },
  { ruleset: 31 },
  { notes: [] },
  { trial: {} },
]) {
  const file = { ...mid, ...bad }
  assert.throws(() => restore(file))
  await assert.rejects(openObject(file))
}
const broken = structuredClone(mid)
delete broken.arrows[0].flight
await assert.rejects(openObject(broken), /flight/)
assert.throws(() => restore(broken), /arrows/)
const lost = tape.seek(475)
delete lost.arrows[0].flight
assert.throws(() => step(lost), /在途箭缺少 V2 轨迹/)
assert.throws(() => restore(read('mounts-v24/replay-17.json')), /历史战报/)
console.log(
  'PASS seed 17 golden archive, private state, contact, interception, seek, resume and tamper checks',
)

const rosters = [2, 2, 2, 2, 1]
const run = (i, j) => finish(startBattle(43, plans[i], plans[j], rosters, rosters, true))
mirror(run(0, 1), run(1, 0))
const samples = new Map([['0-1', b]])
for (const [name, [left, right, id, type, lead, nth = 0]] of Object.entries(previewMatches)) {
  const key = left + '-' + right
  if (!samples.has(key)) samples.set(key, finish(startBattle(17, plans[left], plans[right])))
  const match = samples.get(key)
  const e = match.events.filter((row) => row[2] === id && row[1].startsWith(type))[nth]
  assert(e?.[0] > lead, name)
}
const clips = [...chapters, ...mountChapters(), ...bowChapters()]
for (const clip of clips) {
  const b = clip.mount ? mountDrill(clip.name) : clip.keys ? bowDrill(clip.k) : practice(clip)
  assert.equal(b.combatVersion, 2)
  while (!b.result && b.tick < clip.tick) step(b)
  if (clip.loose) assert.equal(b.mounts[0].loose, clip.exit)
  else if (clip.name === 'wheel') assert.equal(b.units[0].cmd.mode, 'move')
  else
    assert(
      b.events.some((e) => e[0] === clip.tick && e[2] === 0),
      clip.name,
    )
}
console.log(
  'PASS slope mirror,',
  Object.keys(previewMatches).length,
  'previews and',
  clips.length,
  'clips',
)
