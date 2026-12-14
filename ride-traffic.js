// Measure genuine failed advances, distinguishing time near an enemy from
// time spent queuing behind a friendly unit. No input commands are changed.
import { writeFileSync } from 'node:fs'
const old = process.argv.includes('--v21')
const root = old ? './baseline-v21/' : './'
const { init, step } = await import(root + 'sim.js')
const { plans, presets } = await import(root + 'orders.js')
const records = {},
  rows = []
const add = (key, u, delay, block) => {
  const row = (records[key] ??= {
    steps: 0,
    speed: 0,
    slow: 0,
    stalled: 0,
    queued: 0,
    behind: 0,
    waiting: 0,
  })
  const a = Math.hypot(u.vx, u.vz)
  row.steps++
  row.speed += a
  row.slow += +(a < 0.5)
  row.stalled += +(delay >= 20)
  row.queued += +(delay >= 20 && block !== null)
  row.behind += +(block !== null)
  row.waiting += +(u.wanted < 1)
}
for (const seed of [17, 53, 901, 2027])
  for (const [i, j] of [
    [0, 1],
    [1, 9],
    [8, 11],
  ])
    for (const field of ['standard', 'mounted']) {
      const b = init(seed, plans[i], plans[j], presets[field]),
        counter = b.units.map(() => 0)
      const times = { seed, i, j, field, stuck: 0, longest: 0, approach: 0 }
      while (!b.result) {
        step(b)
        for (const u of b.units) {
          if (!u.hp || u.k !== 3) continue
          const fx = u.sign * Math.cos(u.a),
            fz = u.sign * Math.sin(u.a)
          let block = null,
            gap = Infinity
          for (const v of b.units)
            if (u !== v && v.hp) {
              const dx = v.x - u.x,
                dz = v.z - u.z,
                d = dx * dx + dz * dz
              if (v.team !== u.team) {
                if (d < gap) gap = d
                continue
              }
              if (d > 5.76) continue
              const x = fx * dx + fz * dz
              if (x > 0 && Math.abs(fx * dz - fz * dx) < u.r + v.r + 0.2) block = v
            }
          const distance = Math.sqrt(gap)
          const failed = u.wanted > 1 && Math.hypot(u.vx, u.vz) < 0.5 && distance > 4
          const delay = failed ? ++counter[u.id] : (counter[u.id] = 0)
          const attack = u.cmd?.mode === 'attack'
          if (delay >= 20) {
            times.stuck++
            if (delay > times.longest) {
              times.longest = delay
              times.peak = {
                tick: b.tick,
                id: u.id,
                block: block?.id,
                role: block?.k,
                angle: +u.a.toFixed(2),
                wanted: u.wanted,
                distance: +distance.toFixed(2),
                drive: u.speed,
                mode: u.cmd.mode,
              }
            }
          }
          if (distance > 4 && distance <= 12 && attack) {
            add('approach', u, delay, block)
            times.approach++
          }
          if (distance > 12 && b.tick > 40 && u.wanted > 5) add('open', u, delay, block)
          if (distance > 4 && attack) add('attack', u, delay, block)
          if (distance > 4 && u.cmd?.mode === 'move') add('move', u, delay, block)
          if (distance <= 3) add('close', u, delay, block)
        }
      }
      rows.push({ ...times, result: b.result })
    }
for (const v of Object.values(records)) v.speed = +(v.speed / v.steps).toFixed(3)
console.table(records)
console.log(JSON.stringify([...rows].sort((a, b) => b.longest - a.longest).slice(0, 2)))
writeFileSync(
  'ride-v22/traffic-' + (old ? 'v21' : 'v22') + '.json',
  JSON.stringify({ records, rows }, null, 2) + '\n',
)
