import { init, step, hz } from './sim.js'
import { radius } from './local.js'
const near = (a, b, r) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= r * r
function balance(b, point) {
  let n = 0
  for (const u of b.units) if (u.hp && near(point, u, radius)) n += u.sign
  return n
}
// Only sample the public movement outcomes. No decisions depend on this recorder.
export function tracked(seed, plan, enemy, counts) {
  const b = init(seed, plan, enemy, counts)
  const episodes = [],
    active = new Map(),
    pending = new Set()
  while (!b.result) {
    const decision = b.tick % 10 === 0
    const before = decision ? b.units.map((u) => ({ x: u.x, z: u.z, hp: u.hp, wind: u.wind })) : null
    step(b)
    if (decision) {
      const seen = new Set()
      for (const g of b.groups[0]) {
        if (g.id !== 5 && g.id !== 6) continue
        for (const id of g.ids) {
          seen.add(id)
          const prev = active.get(id)
          if (prev && near(prev, g, 0.01)) continue
          const origin = before[id]
          const start = before.reduce(
            (n, v, i) => n + (v.hp && near(v, origin, radius) ? b.units[i].sign : 0),
            0,
          )
          const e = {
            id,
            t: b.tick - 1,
            x: g.x,
            z: g.z,
            origin,
            start,
            duration: 0,
            arrived: near(origin, g, 3) ? 0 : null,
            gap: false,
          }
          active.set(id, e)
          episodes.push(e)
          pending.add(e)
        }
      }
      for (const id of active.keys()) if (!seen.has(id)) active.delete(id)
    }
    for (const [id, e] of active) {
      const u = b.units[id]
      e.duration++
      if (!u.hp) active.delete(id)
      else if (e.arrived === null && near(u, e, 3)) e.arrived = e.duration
    }
    for (const e of pending) {
      if (e.start >= 0 && balance(b, e.origin) < 0) e.gap = true
      if (b.tick - e.t >= 4 * hz) pending.delete(e)
    }
  }
  return { b, episodes }
}
