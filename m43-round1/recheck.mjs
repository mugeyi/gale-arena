// 8 same-input checks, no new samples. Make the selection explicit before initializing.
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { init, step, report } from '../sim.js'
import { sources } from '../source-inputs.js'
const dir = 'm43-round1/'
const read = (f) => JSON.parse(readFileSync(dir + f))
const sha = (x) => createHash('sha256').update(x).digest('hex')
const hash = (x) => sha(JSON.stringify(x))
const m = read('manifest.json')
assert.equal(process.version, m.node)
assert.deepEqual(sources(['arena.js', 'sim.js', 'orders.js', 'replay.js']), m.engines)
const files = ['manifest.json', 'main.json', 'extra.json', 'recheck.mjs']
const pins = Object.fromEntries(files.map((f) => [f, sha(readFileSync(dir + f))]))
const rows = [...read('main.json'), ...read('extra.json')]
const runs = rows.flatMap(({ id, forward }) =>
  (id.startsWith('escape-standard-O1-') ? ['D', 'E'] : id.startsWith('extra-') ? ['E'] : []).map(
    (k) => ({ id, k, state: forward[k].report, events: forward[k].events }),
  ),
)
assert.equal(runs.length, 8)
const ledger = dir + 'repeat.ndjson'
assert(!existsSync(ledger))
assert.equal(
  readFileSync(dir + 'ledger.ndjson', 'utf8')
    .trim()
    .split('\n').length,
  90,
)
const write = (f, x) => writeFileSync(dir + f, JSON.stringify(x, null, 2) + '\n', { flag: 'wx' })
write('repeat-input.json', {
  pins,
  runs,
  swap: false,
  reason:
    '复核追将资格门槛、追兵存活、主帅最后受击和解围时序。复用正向原输入核对 report 与有序事件哈希，不增样本。',
})
const checks = []
for (const { id, k, state, events } of runs) {
  const cfg = m.blocks.find((c) => c.id === id)
  const plans = cfg.cases[k].map((key) => {
    const file = m.files[key],
      bytes = readFileSync(file.path)
    assert.equal(sha(bytes), file.sha256)
    return JSON.parse(bytes)
  })
  appendFileSync(
    ledger,
    JSON.stringify({ n: 91 + checks.length, id, k, swap: false, manifest: pins['manifest.json'] }) +
      '\n',
  )
  const b = init(cfg.seed, ...plans, m.fields[cfg.field])
  const [ours, theirs] = b.units.filter((u) => u.k === 5)
  const rec = {
    id,
    k,
    gate: null,
    lastWing: null,
    lastExplicit: null,
    lastAim: null,
    lastDamage: null,
    terminal: null,
    changes: [],
  }
  let prev = ''
  while (!b.result) {
    const t = b.tick,
      n = b.events.length
    if (t % 10 === 0) {
      const own = b.units.filter((u) => !u.team && u.hp).length
      const wing = b.units.filter((u) => u.team && u.hp && [3, 4].includes(u.k))
      const escorts = b.units.filter((u) => !u.team && u.hp && u.k === 1 && u.j < 5)
      const near = wing.length
        ? Math.min(...wing.map((u) => Math.hypot(u.x - ours.x, u.z - ours.z)))
        : null
      step(b)
      const explicit = wing.filter((u) => plans[1].rules[u.cmd?.group]?.target === 'lord')
      const changed = {
        wing: wing.length,
        mounted: wing.filter((u) => u.mounted).length,
        explicit: explicit.length,
        gate: own <= 32,
        escorts: escorts.filter((u) => u.cmd?.group === 3).length,
      }
      if (JSON.stringify(changed) !== prev) {
        rec.changes.push({ t: t + 1, own, ...changed, near: near == null ? null : +near.toFixed(2) })
        prev = JSON.stringify(changed)
      }
      if (own <= 32) rec.gate ??= { t: t + 1, own, wing: wing.length }
      if (wing.length) rec.lastWing = t + 1
      if (explicit.length) rec.lastExplicit = t + 1
    } else step(b)
    for (const u of b.units)
      if (u.team && u.aim === ours.id && u.wind > 0 && u.animEnd === b.tick + u.pre - 1)
        rec.lastAim = [b.tick, u.id]
    for (const e of b.events.slice(n)) {
      if (e[3] === ours.id && (e[4] || e[7])) rec.lastDamage = e
      if (e[3] === theirs.id && (e[4] || e[7])) rec.enemyLastDamage = e
      if (e[1] === 'death' && b.units[e[2]].team && [3, 4].includes(b.units[e[2]].k))
        rec.lastWingDeath = e[0]
    }
  }
  assert.equal(hash(report(b)), state)
  assert.equal(hash(b.events), events)
  rec.terminal = b.result
  rec.matched = true
  checks.push(rec)
  console.log(
    id,
    k,
    rec.gate,
    rec.lastWing,
    rec.lastWingDeath,
    rec.lastExplicit,
    rec.lastAim,
    rec.lastDamage?.[0],
    rec.enemyLastDamage?.[0],
  )
}
write('repeat-results.json', checks)
