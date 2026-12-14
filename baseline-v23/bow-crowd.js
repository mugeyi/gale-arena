// Production character poses in a repeatable subset of the full-match study.
// The disk is an instrumented approximation to the posed shield, not a hit box.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { init, ground, report } from './sim.js'
import { plans, presets } from './orders.js'
import { stepView } from './view-motion.js'
import { probe, point } from './mesh-probe.js'
import { createHash } from 'node:crypto'
import { secondGrip } from './bow-pose.js'
const db = JSON.parse(readFileSync('bows-v23/after.json'))
const contacts = []
const render = await probe()
const round = (x) => +x.toFixed(6)
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const maxima = { bind: 0, off: 0, shield: 0 }
function inspect(b, event, index) {
  const [tick, type, id, opponent] = event
  const u = b.units[id],
    v = b.units[opponent]
  // Retain neighbouring raised shields as additional inputs to the pose solve.
  const ids = [
    id,
    opponent,
    ...b.units
      .filter(
        (s) =>
          s.id !== opponent &&
          s.team !== u.team &&
          (s.k === 0 || s.buckler) &&
          Math.hypot(s.x - u.x, s.z - u.z) < 2.6,
      )
      .map((s) => s.id),
  ]
  const p = render(b, tick, ids)
  const blade = p[u.k === 2 ? 'greatfine' : 'sabre3'][0]
  const length = u.k === 2 ? 1.04 : 0.826
  const wrist = point(blade)
  const bind = point(p.fingers1[0]).distanceTo(wrist)
  const off = point(p['fingers-1'][0])
  maxima.bind = Math.max(maxima.bind, bind)
  if (u.k === 2) maxima.off = Math.max(maxima.off, off.distanceTo(point(blade, 0, secondGrip)))
  else maxima.shield = Math.max(maxima.shield, off.distanceTo(point(p.round4fine[0])))
  const item = {
    index,
    tick,
    id,
    opponent,
    from: u.k,
    to: v.k,
    blocked: type.endsWith('block'),
    fatal: !u.hp || !v.hp,
  }
  if (item.blocked) {
    const disk = v.k === 4 ? p.round4fine[+(u.k === 4)] : p['gear' + v.k + '-1fine'][0]
    const radius = v.k === 0 ? 0.438 : 0.287
    const frame = disk.clone().invert().multiply(blade)
    let gap = 10,
      depth = 0
    for (let k = 10; k <= 100; k++) {
      const { x, y, z } = point(frame, 0, (length * k) / 100)
      const r = Math.hypot(y, z)
      gap = Math.min(gap, Math.hypot(x - 0.074, Math.max(0, r - radius)))
      if (r < radius - 0.01) depth = Math.max(depth, 0.074 - x)
    }
    item.gap = round(gap)
    item.depth = round(depth)
    if (u.k === 2 && v.k >= 3) {
      // Test only the front of the saddle, in approximate horse space.
      const c = v.sign * Math.cos(v.a),
        s = v.sign * Math.sin(v.a)
      let low = 2
      for (let k = 0; k <= 9; k++) {
        const pt = point(blade, 0, k * 0.05)
        const x = (pt.x - v.x) * c + (pt.z - v.z) * s,
          z = (pt.z - v.z) * c - (pt.x - v.x) * s
        const y = pt.y - ground(v.x, v.z)
        if (x > 0.34 && x < 1.08 && y > 1.04 && y < 1.74) low = Math.min(low, Math.abs(z))
      }
      item.neck = low === 2 ? null : round(low)
    }
  }
  contacts.push(item)
}
const selected = db.rows.filter((r) => r.seed === 17 && !r.slopes)
for (const row of selected) {
  const { seed, i, j, field, index } = row
  const b = init(seed, plans[i], plans[j], presets[field], presets[field])
  let cursor = 0
  while (!b.result) {
    stepView(b)
    while (cursor < b.events.length) {
      const e = b.events[cursor++]
      if (e[1].startsWith('cut') && [2, 4].includes(b.units[e[2]].k)) inspect(b, e, index)
    }
  }
  const h = hash(report(b))
  assert.equal(h, row.hashes[0].state)
}
const blocked = contacts.filter((c) => c.blocked)
const quantile = (xs, key) =>
  [0.5, 0.9, 1].map((f) => xs.map((c) => c[key]).sort((a, b) => a - b)[Math.ceil(f * xs.length) - 1])
const neck = blocked.filter((c) => c.neck != null)
const result = {
  matches: selected.length,
  count: contacts.length,
  blocked: blocked.length,
  grips: maxima,
  gap: quantile(blocked, 'gap'),
  depth: quantile(blocked, 'depth'),
  near: blocked.filter((v) => v.gap <= 0.06).length,
  deep: blocked.filter((v) => v.depth > 0.05).length,
  high: neck.length,
  tight: neck.filter((c) => c.neck < 0.22).length,
  types: [2, 4].flatMap((k) =>
    [0, 3, 4].map((o) => {
      const row = blocked.filter((c) => c.from === k && c.to === o)
      return {
        k,
        o,
        n: row.length,
        near: row.filter((c) => c.gap < 0.06).length,
        gap: quantile(row, 'gap'),
        depth: quantile(row, 'depth'),
      }
    }),
  ),
}
console.log(JSON.stringify(result))
console.log(contacts.filter((c) => c.index === 0 && [416, 314].includes(c.tick)))
writeFileSync(
  'bows-v23/' + (process.argv.includes('--initial') ? 'crowd-early' : 'crowd') + '.json',
  JSON.stringify({ result, contacts }, null, 2) + '\n',
)
assert(contacts.length > 100 && blocked.length > 50 && Object.values(maxima).every((v) => v < 0.0001))
if (!process.argv.includes('--initial')) {
  assert(result.near / blocked.length > 0.97)
  assert(!result.deep && result.gap[1] < 0.032)
}
