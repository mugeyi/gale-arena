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
const { trials } = await import(pathToFileURL(resolve(previous, 'combat-lab/trial/cases.js')))
const rows = []
for (const [key, id, hit] of [
  ['drawHit', 0, 11],
  ['pinch', 0, 12],
  ['lastHit', 0, 13],
  ['earlyHeavy', 3, 74],
  ['lateHeavy', 3, 74],
  ['bothHeavy', 3, 74],
  ['softHit', 0, 6],
  ['duel', 0, 6],
  ['front', 2, 6],
  ['bow', 2, 21],
  ['abort', 0, 11],
]) {
  const c = { key, id, input: trials[key].input }
  const a = old.setup(c),
    b = now.setup(c)
  const events = b.trial.tape.events
  assert.deepEqual(a.trial.tape.events, events)
  assert.deepEqual(a.trial.report, b.trial.report)
  const sample = (x, t) => {
    const { p, group } = x.at(t)
    const layer = (pattern) => p.layers.filter((l) => pattern.test(l.name)).reduce((s, l) => s + l.weight, 0)
    assert(Math.abs(layer(/./) - 1) < 0.0001)
    return {
      t,
      hand: p.hand.toArray(),
      head: p.body.head.toArray(),
      tip: p.weapon?.tip.toArray(),
      block: layer(/^MixBlock/),
      hurt: layer(/^(Mix)?Hit/),
      count: group.getObjectByName('looseArrow')?.count ?? 0,
      flying: p.weapon?.kind === '飞箭',
    }
  }
  const visible = events.filter((e) => e[0] >= hit - 4 && e[0] <= hit + 10 && (e[2] === id || e[3] === id))
  const shots = visible.filter((e) => e[2] === id && e[1] === 'fire')
  const frames = []
  for (let n = -16; n <= 160; n++) {
    const t = hit + n / 16,
      left = sample(a, t),
      right = sample(b, t)
    assert.equal(left.count, right.count)
    assert.equal(left.flying, right.flying)
    if (right.flying) assert.deepEqual(left.tip, right.tip)
    if (key === 'abort') assert.deepEqual(left, right)
    frames.push({ t, left, right })
  }
  if (['drawHit', 'pinch', 'lastHit'].includes(key))
    assert.deepEqual(
      shots.map((e) => e[0]),
      [15],
    )
  const peak = (k) => Math.max(...frames.map((f) => f.right[k]))
  console.log(
    key,
    visible.map((e) => e[1] + '@' + e[0]).join(' '),
    peak('block').toFixed(3),
    peak('hurt').toFixed(3),
  )
  rows.push({
    key,
    id,
    hit,
    events: visible,
    signature: sha(JSON.stringify([events, b.trial.report])),
    frames,
  })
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
console.log('PASS', rows.length, 'game pairs')
