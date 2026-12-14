// Instrument the normal step. Experimental partial rules here are local and
// are never offered to competitors. Count post-solver displacement separately
// from forward drive to catch walking-in-place and crowd jitter.
import { init, step } from './sim.js'
import { plans, presets } from './orders.js'
import { actual } from './conditions.js'
import { writeFileSync } from 'node:fs'
const groups = [
  ['v21', 0],
  ['ride', 1],
  ['complete', 7],
]
const results = {}
for (const [name, mask] of groups) {
  const rows = {}
  function record(key, u) {
    const v = actual(u),
      f = u.sign * (u.vx * Math.cos(u.a) + u.vz * Math.sin(u.a))
    const r = (rows[key] ??= {
      n: 0,
      actual: 0,
      drive: 0,
      wanted: 0,
      forward: 0,
      pushed: 0,
      still: 0,
      fast: 0,
    })
    r.n++
    r.actual += v
    r.drive += u.speed
    r.wanted += u.wanted
    r.forward += Math.max(0, Math.min(f, u.speed))
    r.pushed += Math.hypot(
      u.vx - u.sign * u.speed * Math.cos(u.a),
      u.vz - u.sign * u.speed * Math.sin(u.a),
    )
    r.still += +(v < 0.25)
    r.fast += +(v >= 5.8)
  }
  for (const seed of [17, 53, 901, 2027])
    for (const [i, j] of [
      [0, 1],
      [1, 9],
      [8, 11],
    ])
      for (const field of ['standard', 'mounted']) {
        const b = init(
          seed,
          plans[i],
          plans[j],
          presets[field],
          presets[field],
          false,
          false,
          true,
          true,
          false,
          mask,
        )
        const stay = Array(b.units.length).fill(0)
        while (!b.result) {
          step(b)
          for (const u of b.units)
            if (u.hp && u.k === 3) {
              let neighbours = 0,
                near = false
              for (const v of b.units)
                if (v !== u && v.hp) {
                  const d2 = (u.x - v.x) ** 2 + (u.z - v.z) ** 2
                  if (d2 < 2.8 ** 2) neighbours++
                  if (d2 < 9 && v.team !== u.team) near = true
                }
              if (!near || neighbours < 4) {
                stay[u.id] = 0
                continue
              }
              record('all', u)
              if (++stay[u.id] > 20) record('staying', u)
              if (u.speed < 0.1) record('stopped', u)
              if (u.wanted < 0.1) record('idle', u)
              if (u.kit) record('sword', u)
            }
        }
      }
  for (const row of Object.values(rows))
    for (const k in row) if (k !== 'n') row[k] = +(row[k] / row.n).toFixed(4)
  results[name] = rows
  console.log(name, JSON.stringify(rows))
}
writeFileSync('ride-v22/crowd.json', JSON.stringify(results, null, 2) + '\n')
