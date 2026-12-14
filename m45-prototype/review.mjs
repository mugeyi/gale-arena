// Read-only review. No battle entry points called.
import { hash, dir, read, root } from './build.mjs'
import { gunzipSync } from 'node:zlib'
import { mirror } from '../arena.js'
import { surface } from '../m45-terrain-study/shape.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const manifest = JSON.parse(read(dir + 'manifest.json')),
  fp = hash(manifest)
const data = (key) => JSON.parse(gunzipSync(fs.readFileSync(dir + 'evidence/' + key + '.json.gz')))
const labels = ['state', 'orders', 'position', 'release', 'event', 'groups']
const rows = manifest.rows,
  summaries = {},
  pairs = [],
  differences = {}
function compare(a, b) {
  const r = labels.map((key, i) => [key, a.trace.findIndex((v, j) => v[i] !== b.trace[j]?.[i])])
  differences[a.key + '/' + b.key] = Object.fromEntries(r)
}
function symmetry(a, b) {
  const clean = (r) => ({
    ...r.final,
    arrows: r.final.arrows.map(({ cover, ...v }) => v),
    events: r.events.filter((e) => e[1] !== 'terrain'),
  })
  mirror(clean(a), clean(b))
  const other = (id) => (id == null ? id : (id + 50) % 100)
  const canonical = (r, swap) =>
    r.arrows
      .map((a) => {
        const t = a.cover?.cut
        return [
          swap ? other(a.id) : a.id,
          a.seq,
          a.start,
          a.end,
          a.riding,
          swap ? other(a.target) : a.target,
          ...[a.sx, a.sz, a.x, a.z].map((x) => (swap ? -x : x)),
          a.outcome,
          swap ? other(a.candidate) : a.candidate,
          swap ? other(a.victim) : a.victim,
          a.damage,
          t && [t.j, t.n, t.d, t.tick, swap ? -t.x : t.x, swap ? -t.z : t.z, t.y],
        ]
      })
      .map((x) => JSON.stringify(x))
      .sort()
  assert.equal(hash(canonical(a, true)), hash(canonical(b, false)))
  const events = (r, swap) =>
    r.events
      .filter((e) => e[1] === 'terrain')
      .map(([tick, , id, target, n, p]) => {
        assert.equal(target, null)
        assert.equal(n, 0)
        return JSON.stringify([
          tick,
          swap ? other(id) : id,
          { ...p, x: swap ? -p.x : p.x, z: swap ? -p.z : p.z },
        ])
      })
      .sort()
  assert.equal(hash(events(a, true)), hash(events(b, false)))
  pairs.push(a.key + '/' + b.key)
}
function pct(list) {
  const x = list.slice().sort((a, b) => a - b)
  return {
    n: x.length,
    avg: x.reduce((s, v) => s + v, 0) / x.length,
    p50: x[Math.floor(0.5 * x.length)],
    p95: x[Math.ceil(0.95 * x.length) - 1],
    max: x.at(-1),
  }
}
let checked = 0,
  cuts = 0,
  extra = 0,
  maxDepth = 0,
  boundary = 0
function dense(r, map) {
  const g = surface(map)
  for (const a of r.arrows) {
    if (!a.cover) continue
    checked++
    const dx = a.x - a.sx,
      dz = a.z - a.sz,
      N = a.end - a.start
    let exit = 1
    for (const [x, v, R] of [
      [a.sx, dx, 72],
      [a.sz, dz, 48],
    ])
      if (Math.abs(x + v) > R) exit = Math.min(exit, (Math.sign(v) * R - x) / v)
    if (exit < 1) boundary++
    const left = g(a.sx, a.sz) + (a.riding ? 2.18 : 1.44),
      dy = g(a.x, a.z) + 1 - left
    function gap(f) {
      return left + dy * f + 0.01225 * N * N * f * (1 - f) - g(a.sx + f * dx, a.sz + f * dz)
    }
    let j = 0
    for (let k = 1; k <= 4096; k++)
      if (gap((exit * k) / 4096) <= -9.5e-6) {
        j = k
        break
      }
    const hit = a.cover.cut
    assert.equal(j, hit?.j ?? 0)
    if (hit) {
      cuts++
      assert.equal(hit.tick, a.start + Math.ceil((N * hit.n) / hit.d))
      maxDepth = Math.max(maxDepth, -gap(hit.n / hit.d))
    }
    if (r.key === 'window-C11' || r.key === 'volley-C11') {
      let low = Infinity
      for (let k = 1; k <= 16384; k++) low = Math.min(low, gap((exit * k) / 16384))
      if (low < -0.000077) assert(hit)
      extra++
    }
  }
}
for (const [name, value] of Object.entries(manifest.graphs.sources))
  assert.equal(hash(read(root + name)), value)
for (const [name, value] of Object.entries(manifest.scripts)) assert.equal(hash(read(dir + name)), value)
for (const [name, value] of Object.entries(manifest.plans))
  assert.equal(hash(read(dir + name + '.json')), value.sha256)
const ledger = read(dir + 'starts.ndjson')
  .trim()
  .split('\n')
  .map(JSON.parse)
assert(ledger.length <= 48)
const stop =
  Math.floor(Math.min(...rows.filter((r) => r.ticks === 2400).map((r) => data(r.key).final.tick)) / 10) * 10
for (const row of rows) {
  const r = data(row.key)
  assert.equal(fp, r.fp)
  assert(ledger.some((l) => l.key === r.key))
  if (row.swap) {
    symmetry(data(row.key.slice(0, -1) + 'a'), r)
    continue
  }
  const timings = r.times.slice(1)
  const subset = (t) => r.timeline.find((l) => l[0] === t)?.[1]
  const selected = r.timeline.filter(([t]) =>
    [0, 120, 240, 420, 480, 560, 680, 760, 860, 900, 1200, 1800, stop].includes(t),
  )
  summaries[r.key] = {
    tick: r.final.tick,
    result: r.final.result,
    end: r.timeline.at(-1)[1],
    common: subset(stop),
    selected,
    ms: pct(timings.map((v) => v[0])),
    fireMs: pct(timings.filter((v) => v[1]).map((v) => v[0])),
    calls: pct(r.arrows.map((a) => a.cover?.evals).filter(Boolean)),
    peak: timings[0].map((_, i) => Math.max(...timings.map((v) => v[i]))),
    archive: r.archiveBytes,
    simultaneous: r.events.filter((e) => e[1] === 'death').filter((e, i, l) => l[i + 1]?.[0] === e[0]).length,
  }
  dense(r, row.map)
  if (row.base) {
    const v = data(row.name + '-A0')
    assert.equal(hash(r.trace), hash(v.trace))
    assert.deepEqual(r.stamps, v.stamps)
  }
}
for (const [a, b] of [
  ...['window', 'pass', 'volley'].flatMap((k) => [
    [k + '-base', k + '-A0'],
    [k + '-A0', k + '-C10'],
    [k + '-C10', k + '-C11'],
  ]),
  ...['00', '01', '10', '11'].map((k) => ['main-A' + k + 'a', 'main-C1' + k + 'a']),
  ...['main-A', 'main-C1', 'shift-C1', 'route-C1'].flatMap((k) => [
    ...(k.startsWith('main')
      ? [
          [k + '00a', k + '01a'],
          [k + '00a', k + '10a'],
          [k + '01a', k + '11a'],
        ]
      : []),
    [k + '10a', k + '11a'],
  ]),
  ['quiet-0', 'quiet-1'],
]) {
  compare(data(a), data(b))
}
for (const name of ['window-A0/window-C10', 'volley-A0/volley-C10', 'main-A00a/main-C100a'])
  assert(Object.values(differences[name]).every((v) => v === -1))
const compat = fs.existsSync(dir + 'evidence/compat.json.gz') ? data('compat') : null
if (compat)
  for (const key of ['zero', 'flight', 'before', 'after', 'repeat', 'edge'])
    assert.equal(compat[key].end, data('window-C11').end)
console.log(
  JSON.stringify(
    {
      fp,
      ledger: ledger.length,
      stop,
      pairs,
      checked,
      cuts,
      extra,
      maxDepth,
      boundary,
      differences,
      summaries,
      compat,
    },
    null,
    2,
  ),
)
