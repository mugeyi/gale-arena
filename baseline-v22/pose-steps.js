import { probe, point } from './mesh-probe.js'
import { clips, duel, advance } from './pose-scenes.js'
import { ground } from './sim.js'
import { writeFileSync } from 'node:fs'
export async function supportAudit() {
  const draw = await probe()
  const result = []
  for (const c of clips.filter((c) => ['foot', 'advance', 'shield', 'open'].includes(c.name))) {
    const b = duel(c)
    let prev,
      slip = 0,
      distance = 0,
      high = 0,
      free = 0,
      maxAir = 0,
      contact = 0
    const rows = []
    for (let j = -14 * 6; j <= 6 * 6; j++) {
      const t = c.tick + j / 6
      advance(b, t)
      const parts = draw(b, t, 0, false)
      const positions = []
      for (const shoe of parts.shoe)
        for (const x of [-0.074, 0.174]) {
          const p = point(shoe, x, -0.083)
          positions.push({ x: p.x, z: p.z, y: p.y - ground(p.x, p.z) })
        }
      if (prev) {
        const lift = Math.min(...positions.map((p) => p.y))
        maxAir = Math.max(maxAir, lift)
        if (lift > 0.014) free++
        let current = 0
        for (const [i, p] of positions.entries()) {
          const q = prev[i]
          const delta = Math.hypot(p.x - q.x, p.z - q.z)
          high = Math.max(high, delta)
          if (p.y > 0.009 || q.y > 0.009) continue
          current = Math.max(current, delta)
        }
        distance += current
        slip = Math.max(slip, current)
        if (j >= -5 * 6 && j <= 0) contact += current
      }
      if (j % 6 === 0) rows.push([t, ...positions.map((p) => [p.x, p.y].map((x) => +x.toFixed(3)))])
      prev = positions
    }
    if (process.argv.includes('--feet')) for (const x of rows) console.log(c.name, ...x)
    result.push({ name: c.name, slip, distance, high, free, maxAir, contact })
  }
  return result
}
if (import.meta.main) {
  const data = await supportAudit()
  console.table(data)
  writeFileSync(
    'poses-v21/support' + (process.argv.includes('--initial') ? '-initial' : '') + '.json',
    JSON.stringify(data, null, 2),
  )
}
