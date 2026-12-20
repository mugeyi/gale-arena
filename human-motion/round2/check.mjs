// Run at repository root after .work/round2/capture.mjs.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
const dir = '.work/round2/'
const load = (f) => JSON.parse(fs.readFileSync(f))
const hash = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const read = async (f) =>
  (await new GLTFLoader().parseAsync(new Uint8Array(fs.readFileSync(f)).buffer, '')).animations
const asset = 'human-motion/arsenal/arsenal.glb'
const baseline = await read(dir + 'arsenal.glb'),
  current = await read(asset)
assert.equal(current.length, 30)
for (const c of current) {
  if (/^Act_(0[1-6]|18|19|25|26)$/.test(c.name)) continue
  const old = baseline.find((o) => o.name === c.name)
  assert.equal(c.tracks.length, old.tracks.length)
  for (const t of c.tracks) {
    const prior = old.tracks.find((o) => o.name === t.name)
    assert.deepEqual(t.times, prior.times)
    assert.deepEqual(t.values, prior.values)
  }
}

const F = load('.experiments/fit-motion-1797674700648/poses.json').rows.filter((x) => x.branch === 'F')
const G = load('.experiments/flight-motion-1797676787630/poses.json').rows.filter((x) => x.variant === 'G')
const cases = load('.work/arsenal/cases.json')
const diff = (a, b) => a.map((v, i) => v - b[i]),
  unit = (a) => a.map((v) => v / Math.hypot(...a)),
  dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0)
const mm = (a, b) => Math.round(1000 * Math.hypot(...diff(a, b)))
const keys = [
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '18',
  '19',
  '25',
  '26',
  'front',
  'shieldTip',
  'trading',
  'return',
  'ranks',
  'twoSides',
  'bow',
  'screen',
  'bowMove2',
  'rideLeft',
  'rideRight',
  'rideRear',
  'battle',
]
const report = { glb: hash(asset), before: hash(dir + 'arsenal.glb'), runtime: process.version, scenes: {} }
assert.equal(hash(asset), hash('human-motion/round2/candidate.glb'))
for (const [i, k] of keys.entries()) {
  const [old, rows] = ['old', 'new'].map((d) => load(dir + d + '/' + k + '.json'))
  assert.deepEqual(
    old.map((x) => x.t),
    rows.map((x) => x.t),
  )
  const id = i < 10 ? cases[k].id : [2, 2, 0, 0, 1, 0, 0, 1, 1, 0, 1, 0, 14][i - 10]
  const field = i < 10 ? 'game' : i < 16 ? 'F' : 'G',
    bow = i >= 16 || (i >= 6 && i < 10)
  const part = bow ? 'arrow' : i === 5 || [10, 11, 14].includes(i) ? 'shield' : 'tip'
  const event =
    field === 'F'
      ? F.find(
          (x) =>
            x.key === (k === 'return' ? 'trading' : k) &&
            x.t > rows[0].t &&
            x.t < rows.at(-1).t &&
            (part === 'shield' ? x.target : x.id) === id,
        )
      : field === 'G'
        ? G.find((x) => x.key === k && x.id === id && x.stage === 'release')
        : null
  const t = i < 10 ? cases[k].t : k === 'rideRear' ? 13 : event.t
  const j = rows.findIndex((r) => Math.abs(r.t - t) < 0.00001)
  assert.ok(j >= 0)
  const r = rows[j]
  const local = (r, p) => {
    const [x, y, z] = diff(p, [r.root[0], r.ground, r.root[2]]),
      c = Math.cos(r.yaw),
      s = Math.sin(r.yaw)
    return [c * x + s * z, y, -s * x + c * z]
  }
  const stats = {}
  if (k === 'rideRear') assert.ok(rows.every((x) => x.release == null))
  else if (bow) {
    assert.equal(r.release, r.t)
    stats.nockMM = [old[j], r].map((x) => mm(x.R, x.nock))
    stats.handsMM = [old[j], r].map((x) => mm(x.R, x.L))
    assert.ok(stats.nockMM[1] < 2)
  }
  if (event) {
    const proxy = part === 'shield' ? event.shield.proxy : event.proxy
    stats.proxy = proxy
    stats.errorMM = [old[j], r].map((x) => mm(x[part], proxy))
    if (part === 'shield')
      stats.degrees = [old[j], r].map((x) =>
        Math.round(
          (Math.acos(Math.min(1, dot(unit(diff(x.normal, x.shield)), event.shield.normal))) * 180) / Math.PI,
        ),
      )
    if (bow) {
      const next = G.find((x) => x.key === k && x.id === id && x.stage === 'travel' && x.t === t + 1)
      if (next) stats.nextMM = [old, rows].map((a) => mm(a.find((x) => x.t === t + 1).arrow, next.proxy))
    }
  }
  if (part === 'tip') {
    const mid = (x) => x.R.map((v, i) => 0.3 * v + 0.7 * x.tip[i])
    const edge = (x) =>
      unit(
        diff(
          x.edge,
          x.R.map((v, i) => (v + x.tip[i]) / 2),
        ),
      )
    stats.edgeCos = dot(
      edge(r),
      unit(diff(mid(rows.find((x) => x.t >= t + 0.24)), mid(rows.findLast((x) => x.t <= t - 0.24)))),
    )
  }
  console.log(
    k,
    id,
    t,
    r.actions[0]?.[0],
    k === 'rideRear'
      ? '-'
      : local(r, r[part])
          .map((v) => v.toFixed(3))
          .join('/'),
    JSON.stringify(stats),
  )
  const samples = rows.map((x, l) => {
    const { arrow, nock, gap, ...out } = x
    if (bow && k !== 'rideRear' && x.t >= t && x.t <= t + 1) Object.assign(out, { arrow, nock })
    if (!bow) out.prior = { tip: old[l].tip, shield: old[l].shield }
    out.local = Object.fromEntries(
      ['R', 'L', 'tip', 'shield', 'arrow', 'nock'].filter((p) => out[p]).map((p) => [p, local(x, out[p])]),
    )
    return out
  })
  report.scenes[k] = { field, id, t, part, stats, samples }
}
fs.writeFileSync(
  'human-motion/round2/tracks.json',
  JSON.stringify(report, (k, v) => (typeof v === 'number' ? +v.toFixed(6) : v)),
)
