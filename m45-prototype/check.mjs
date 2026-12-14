// Pure geometry edge probes and extraction of paired windows. Run build.mjs once first.
import { hash, dir, read, root } from './build.mjs'
import { solve, reference } from '../.work/m45/curve.mjs'
import { surface } from '../m45-terrain-study/shape.mjs'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const m = JSON.parse(read(dir + 'manifest.json')),
  out = dir + 'evidence/'
const get = (k) => JSON.parse(gunzipSync(readFileSync(out + k + '.json.gz')))
for (const [name, v] of Object.entries(m.graphs.generated))
  assert.equal(hash(read(root + '.work/m45/' + name)), v)
const geometry = {},
  matrix = {},
  recordings = {}
for (const map of ['A', 'C1']) {
  const g = surface(map),
    cpu = reference(map)
  const { value } = await import('../.work/m45/' + map + '/program.js')
  const { ground, uphill } = await import('../.work/m45/' + map + '/terrain.js')
  let err = 0
  for (let i = -300; i < 300; i++)
    for (let j = -120; j < 120; j++) {
      const x = i * 1.693,
        z = j * 3.967
      err = Math.max(err, Math.abs(cpu(x, z) - g(x, z)))
      assert.equal(ground(x, z), g(x, z))
    }
  assert(err < 1e-6)
  const probes = [
    [72, 0, 78, 0],
    [65, 47, 76, 50],
    [72, 0, 72, 7],
    [0, 0, 0, 0],
    [40, -9, 24, -11],
  ]
  const edges = probes.map(([sx, sz, x, z]) => {
    const a = solve({ sx, sz, x, z, start: 0, end: 14 }, map, 1)
    const v = solve({ sx: -sx, sz: -sz, x: -x, z: -z, start: 0, end: 14 }, map, 1)
    if (v.cut) {
      v.cut.x *= -1
      v.cut.z *= -1
    }
    assert.equal(hash(a), hash(v))
    return a
  })
  const height = value(['height', 32, -10], {}),
    pace = value(['pace', 27, -10, 1, 0], { slopes: true })
  assert(Math.abs(height - g(32, -10)) < 1e-4 && Math.abs(pace - uphill(27, -10, 1, 0)) < 1e-4)
  assert.equal(value(['pace', 27, -10, 1, 0], { slopes: false }), 1)
  geometry[map] = { height, pace, err, edges }
}
for (const item of m.rows) {
  const k = item.key,
    d = get(k)
  assert.equal(
    d.events.filter((e) => e[1] === 'terrain').length,
    d.arrows.filter((a) => a.outcome === 'cut').length,
  )
  assert.equal(d.events.filter((e) => e[1] === 'fire').length, d.arrows.length)
  assert(d.events.every((e) => e[0] <= d.final.tick))
  for (const a of d.arrows) {
    if (item.cover) assert.equal(hash(solve(a, item.map, a.seq)), hash(a.cover))
    else assert(!a.cover)
    if (!a.outcome) assert(a.end > d.final.tick)
    if (a.outcome === 'cut') assert(a.victim === undefined && !a.damage)
  }
  if (item.swap) continue
  if (['window-C11', 'pass-C11', 'volley-C11', 'main-C111a', 'route-C111a', 'shift-C111a'].includes(k)) {
    const v = get('battle-' + k)
    assert.equal(v.terrainExperiment, hash(m))
    assert.equal(hash(v.state), d.end)
  }
  if (['window-A0', 'window-C11', 'pass-C11', 'volley-C11', 'shift-C111a'].includes(k)) {
    const v = get('view-' + k)
    assert.equal(v.terrainExperiment, hash(m))
    assert.equal(hash(v.events), hash(d.events))
    for (const frame of v.frames) {
      assert.equal(hash(frame.units.map((u) => [u.x, u.z])), d.trace[frame.tick][2])
    }
    recordings[k] = [v.frames[0].tick, v.frames.at(-1).tick]
  }
  if (item.ticks !== 2400) continue
  const line = (t) => d.timeline.find((l) => l[0] === t)[1]
  const pre = line(480),
    post = line(760),
    late = line(860)
  const archers = d.arrows.filter((a) => a.id >= 76 && a.id < 86 && a.start > 480 && a.start <= 760)
  matrix[k] = {
    loss1370: line(1370).map((s) => [s.loss, s.horse, s.lord[0]]),
    guardPath: post[0].guardPath / 14,
    pocket: post[0].pocket,
    exposure: (post[0].exposed - pre[0].exposed) / 20,
    guardLoss: post[0].hitGuard - pre[0].hitGuard,
    group: d.groups.find((a) => a[0] === 751)[1].filter((g) => g[0] === 0 && g[1] === 1),
    archerTravel: (post[1].bowPath - pre[1].bowPath) / 10,
    windows: (post[1].opportunities - pre[1].opportunities) / 20,
    risk: (post[1].bowExposed - pre[1].bowExposed) / 20,
    bowLoss: post[1].hitBow - pre[1].hitBow,
    departure: late[1].firstMove,
    ready: late[1].firstReady,
    fire: late[1].firstShot,
    shots: archers.length,
    cut: archers.filter((a) => a.outcome === 'cut').length,
    hits: archers.filter((a) => a.outcome === 'hit').length,
    by760: archers.filter((a) => a.end <= 760 && a.outcome === 'hit').length,
    raw: archers.reduce((n, a) => n + (a.damage?.[0] ?? 0), 0),
    firstZone: d.timeline.at(-1)[1].map((v) => v.firstZone),
    lastZone: d.timeline.at(-1)[1].map((v) => v.lastZone),
  }
}
// Separate pre-release timing from actual solving steps without resimulating.
const { summary } = await import('../debrief.js')
for (const k of ['main-C111a', 'route-C111a', 'shift-C111a']) {
  const b = get('battle-' + k).state
  assert.deepEqual(summary(b), summary({ ...b, events: b.events.filter((e) => e[1] !== 'terrain') }))
}
function timing(t) {
  const v = t.map((x) => x[0]).sort((a, b) => a - b)
  return { n: v.length, p95: v[Math.ceil(v.length * 0.95) - 1], max: v.at(-1) }
}
const timingPairs = {}
for (const row of m.rows.filter((r) => r.cover)) {
  const off = row.key.replace(/1([ab]?)$/, '0$1')
  const t = [off, row.key].map((k) => {
    const times = get(k).times.slice(1)
    return {
      all: timing(times),
      release: timing(times.filter((x) => x[1])),
      before: timing(
        times.slice(
          0,
          times.findIndex((x) => x[1]),
        ),
      ),
    }
  })
  const [a, b] = t.map((o) => o.all.p95)
  timingPairs[row.key] = { off, t, flag: b - a > 0.5 && b > 1.15 * a }
}
console.log(JSON.stringify({ geometry, matrix, recordings, timingPairs }, null, 2))
