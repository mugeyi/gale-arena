// Input is ONE settlement step, before the simultaneous HP update.
// Group by victim, body and source before rounding. The attacker's roster
// slot survives mirroring, unlike the global event index or global unit ID.
export function creditStep(events, units, health, emit) {
  const groups = new Map()
  for (const [, kind, id, target, damage, , , horse] of events) {
    if (!/^(arrow|strike|charge|checked|brace|cut)(-|$)/.test(kind)) continue
    const mounted = horse !== undefined
    const key = 2 * target + Number(mounted)
    if (!groups.has(key)) groups.set(key, new Map())
    const sources = groups.get(key)
    if (!sources.has(id)) sources.set(id, { id, target, mounted, hits: 0, amount: 0 })
    const row = sources.get(id)
    row.hits++
    row.amount += mounted ? horse : damage
  }
  for (const sources of groups.values()) {
    const rows = [...sources.values()]
    const total = rows.reduce((sum, r) => sum + r.amount, 0)
    const cap = Math.min(total, health(rows[0].target, rows[0].mounted))
    let left = cap
    for (const r of rows) {
      r.loss = total ? Math.floor((cap * r.amount) / total) : 0
      left -= r.loss
    }
    if (left) {
      rows.sort(
        (a, b) =>
          ((cap * b.amount) % total) - ((cap * a.amount) % total) ||
          units[a.id].idx - units[b.id].idx,
      )
      for (let i = 0; i < left; i++) rows[i].loss++
    }
    for (const row of rows) emit(row)
  }
}
export const emptyCredit = () => ({ lastDamage: 0, lastHorseDamage: 0, lastHits: 0 })
export function recordCredit(b, events) {
  creditStep(
    events,
    b.units,
    (id, mounted) => (mounted ? b.mounts[b.units[id].mount].hp : b.units[id].hp),
    ({ id, mounted, hits, loss }) => {
      const row = b.credit[id]
      row.lastHits += hits
      row[mounted ? 'lastHorseDamage' : 'lastDamage'] += loss
    },
  )
}
