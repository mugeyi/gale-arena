import { cases } from './cases.mjs'
import { clearance } from './neck.mjs'
// Repeat the fixed inputs without any experimental rule or animation adapter.
// The game can resolve a different event or resolve it at a different tick.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { snapshot } from '../../combat-lab/serve.mjs'
import { rig } from '../sword-shield/rig.mjs'
import { open } from '../sword-shield/metrics.mjs'
import { previous, prior, output, changes, sha } from './stage.mjs'

const before = join(output, 'before')
const source = JSON.parse(readFileSync(join(output, 'source.json')))
const { manifest, store } = snapshot()
assert.equal(source.game, manifest.build)
assert.equal(source.previousGame, prior.game)
assert.equal(source.engine, prior.engine)
for (const f of [
  ...Object.keys(prior.gameFiles),
  'combat-lab/files.mjs',
  'combat-lab/hook.mjs',
  'node_modules/three/package.json',
]) {
  let bytes =
    changes.includes(f) || !prior.gameFiles[f] ? readFileSync(join(previous, f)) : store.get('/' + f)
  if (f === 'art.js')
    bytes = Buffer.from(
      bytes
        .toString()
        .replace('dy = (a.flight?.end[1] ?? (ground(a.x, a.z) + 1)) - h', 'dy = ground(a.x, a.z) + 1 - h'),
    )
  assert.equal(sha(bytes), prior.gameFiles[f] ?? prior.hashes[f], f)
  mkdirSync(join(before, f, '..'), { recursive: true })
  writeFileSync(join(before, f), bytes)
}
const load = (f) => import(pathToFileURL(resolve(before, f)))
await load('combat-lab/hook.mjs')
const old = await rig(load, (f) => new Uint8Array(readFileSync(join(before, f))).buffer, true)
const now = await open('.')
const { trials, mirror } = await import(pathToFileURL(resolve(previous, 'combat-lab/trial/cases.js')))
const rows = []

const review = JSON.parse(readFileSync(join(output, 'tracks.json')))
assert.equal(review.build, source.build)
for (const [i, c] of cases(trials).entries()) {
  const { key, id } = c,
    { label, field } = review.rows[i]
  const start = c.input ?? trials[key].input
  const test = { key, id, input: c.reverse ? mirror(structuredClone(start)) : start }
  const a = old.setup(test),
    b = now.setup(test)
  const events = b.trial.tape.events
  assert.deepEqual(a.trial.tape.events, events)
  assert.deepEqual(a.trial.log, b.trial.log)
  const signature = sha(JSON.stringify([events, b.trial.log]))
  const frames = []
  for (let k = -7 * 8; k <= 12 * 8; k++) {
    const t = field.end + k / 8
    if (t <= 0 || t > b.trial.last) continue
    const u = b.trial.tape.seek(Math.ceil(t)).units[id]
    if (u.fall || u.dead || !u.mounted) break
    const l = a.at(t),
      r = b.at(t)
    assert.equal(l.p.weapon?.kind, r.p.weapon?.kind)
    if (r.p.weapon?.kind !== '骑枪') continue
    assert.deepEqual(l.p.body.hip.toArray(), r.p.body.hip.toArray())
    const sample = ({ p, group }) => {
      assert(p.weapon.gap < 0.00001)
      return {
        tip: p.weapon.tip.toArray(),
        hand: p.hand.toArray(),
        gap: clearance(group.getObjectByName('Mount-' + id), p.weapon.mat).clearance,
      }
    }
    frames.push({ t, before: sample(l), after: sample(r) })
  }
  assert(frames.length)
  const gap = Math.min(...frames.map((f) => f.after.gap))
  const near = events.filter(
    (e) => e[0] >= field.end - 8 && e[0] <= field.end + 12 && (e[2] === id || e[3] === id),
  )
  console.log(label, frames.length, gap.toFixed(2), near.map((e) => e[1] + '@' + e[0]).join(' '))
  rows.push({ label, signature, near, gap, frames })
  a.dispose()
  b.dispose()
}
writeFileSync(
  join(output, 'game.json'),
  JSON.stringify({
    game: source.game,
    before: prior.game,
    engine: source.engine,
    node: process.version,
    rows,
  }),
)
assert(rows.every((r) => r.gap > 0))
console.log('PASS', rows.length, 'game pairs')
