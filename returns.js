import { stats, hz } from './sim.js'

// Cap each hit at health still available, including simultaneous overkill.
export function effectiveHits(b) {
  const hp = b.units.map((u) => u.capacity ?? stats[u.k][0]),
    hits = []
  for (const [tick, kind, id, target, n] of b.events) {
    if (!n) continue
    const amount = Math.min(n, hp[target])
    hp[target] -= amount
    if (amount) hits.push({ tick, kind, id, target, amount })
  }
  return hits
}
// Include failures, deaths and unfinished withdrawals. Never count the same hit twice.
export function returns(b, hits = effectiveHits(b)) {
  const out = [],
    active = new Map(),
    prev = new Map()
  for (const { tick, groups } of b.decisions) {
    const assigned = new Map()
    for (const g of groups) for (const id of g.ids) if (b.units[id].k === 3) assigned.set(id, g.mode)
    for (const u of b.units) {
      if (u.k !== 3) continue
      const id = u.id,
        mode = assigned.get(id),
        p = active.get(id)
      if (p && mode !== prev.get(id)) {
        if (mode === 'attack' && !p.back) p.back = tick + 1
        else {
          p.end = tick
          active.delete(id)
        }
      }
      if (mode === 'move' && prev.get(id) === 'attack') {
        const e = {
          id,
          team: u.team,
          start: tick + 1,
          back: null,
          end: b.tick,
          first: null,
          damage: 0,
          charges: 0,
        }
        out.push(e)
        active.set(id, e)
      }
      prev.set(id, mode)
    }
  }
  for (const e of out) {
    e.end = Math.min(e.end, e.start + 15 * hz - 1, b.units[e.id].dead || Infinity)
    if (e.back > e.end) e.back = null
    if (!e.back) continue
    for (const h of hits)
      if (h.id === e.id && h.tick >= e.back && h.tick <= e.end) {
        e.first ??= h.tick
        e.damage += h.amount
        if (h.kind.startsWith('charge')) e.charges++
      }
  }
  return out
}
