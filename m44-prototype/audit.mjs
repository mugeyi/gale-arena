// Evidence only. Does not load the simulator or evaluate strategies.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const dir = 'm44-prototype/'
const sha = (x) =>
  createHash('sha256')
    .update(Buffer.isBuffer(x) ? x : JSON.stringify(x))
    .digest('hex')
const read = (f) => JSON.parse(fs.readFileSync(dir + f + '.json'))
const m = read('manifest'),
  g = read('games'),
  c = read('compat'),
  web = read('browser')
for (const [f, h] of Object.entries(m.frozen)) assert.equal(sha(fs.readFileSync(f)), h, f)
const starts = fs
  .readFileSync(dir + 'starts.ndjson', 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse)
const used = {}
for (const [i, s] of starts.entries()) {
  assert.equal(s.number, i + 1)
  assert.equal(s.manifest, sha(fs.readFileSync(dir + 'manifest.json')))
  used[s.category] = (used[s.category] ?? 0) + 1
  assert(used[s.category] <= m.budget[s.category] && i < 48)
}
const get = (k) => read('evidence/' + k + '.metrics')
for (const l of m.labs) {
  const a = get(l.id + '-base'),
    b = get(l.id + '-off'),
    d = get(l.id + '-on')
  for (const k of ['state', 'report', 'plain', 'motion', 'archive', 'steps', 'events', 'decisions'])
    assert.deepEqual(a[k], b[k])
  for (const mode of ['base', 'off', 'on'])
    assert.equal(starts.find((s) => s.label === l.id + '-' + mode).input, sha(l))
  for (const x of Object.values(d.units)) assert.equal(x.exits, x.exit ? 1 : 0)
}
for (const x of m.games) {
  assert.equal(starts.find((s) => s.label === x.id).input, sha(x))
  const k = x.id.slice(0, -2),
    a = get(x.id)
  assert.equal(a.motion, g.pairs[k].motion)
  assert.equal(a.tick, g.pairs[k].tick)
  assert.equal(a.result.winner, x.side && g.pairs[k].winner >= 0 ? 1 - g.pairs[k].winner : g.pairs[k].winner)
  for (const v of Object.values(a.units)) if (x.mode === 'on') assert.equal(v.exits, v.exit ? 1 : 0)
}
for (const f of ['zero', 'before', 'quiet39', 'rest']) {
  if (!c[f]) continue
  const t = read('evidence/' + f)
  assert.deepEqual(t.experiment, m.identity)
  assert.equal(t.state.tick, c[f].tick)
  assert.equal(c[f].state, get('straight-on').state)
}
for (const f of ['straight-on', 'R-O0-on-0', 'F-O1-on-0']) {
  const t = read('evidence/' + f)
  assert.deepEqual(t.experiment, m.identity)
  assert.deepEqual(t.input, f === 'straight-on' ? m.labs[0] : m.games.find((x) => x.id === f))
  assert.equal(sha(t.state), get(f).state)
}
assert.equal(c.tamper, 'rejected')
assert.equal(web.state, c.repeat.state)
assert.equal(web.state, get(web.id).state)
console.log({ used, starts: starts.length, paired: Object.keys(g.pairs).length, web: web.version })
