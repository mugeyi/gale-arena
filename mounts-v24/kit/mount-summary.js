// Derive match stats solely from authoritative frame events. A shot released
// before dismount cannot become a foot action by arriving after recovery.
export function mountSummary(b, team) {
  const squad = b.units.filter((u) => u.team === team && u.mount != null)
  const own = squad.map((u) => b.mounts[u.mount])
  const s = {
    total: squad.length,
    riding: squad.filter((u) => u.mounted).length,
    lost: own.filter((m) => m.dead).length,
    loose: own.filter((m) => m.loose).length,
    fallen: squad.filter((u) => u.fall).length,
    recovered: squad.filter((u) => u.up).length,
    interrupted: squad.filter((u) => u.fall && u.dead && !u.up).length,
    footAlive: squad.filter((u) => u.up && u.hp).length,
    stillDown: squad.filter((u) => u.fall && !u.up && u.hp).length,
    joint: own.filter((m) => m.dead && m.dead === b.units[m.owner].dead).length,
    horseHits: 0,
    horseDamage: 0,
    footActions: 0,
    fought: 0,
    footFire: 0,
    footBlade: 0,
    footSpear: 0,
    footLord: 0,
    footSwaps: 0,
    firstFall: null,
    firstRise: null,
    firstAction: null,
    firstLoose: null,
    captain: null,
  }
  const acted = new Set()
  const life = b.mounts.map((m) => m.capacity)
  for (const [tick, kind, id, target, hp, , , horse] of b.events) {
    if (kind === 'end') continue
    const u = b.units[id]
    if (u.team !== team) continue
    if (horse) {
      const i = b.units[target].mount
      const damage = Math.min(horse, life[i])
      life[i] -= damage
      s.horseHits++
      s.horseDamage += damage
    }
    if (u.mount == null) continue
    if (kind === 'unseated') {
      s.firstFall ??= { tick, id }
      if (u.k === 5) s.captain = { tick, id }
    }
    if (kind === 'mount-loose') s.firstLoose ??= { tick, id }
    if (kind === 'on-foot') s.firstRise ??= { tick, id }
    if (!u.up || tick < u.up) continue
    if (kind === 'sword-ready' || kind === 'lance-ready' || kind === 'bow-ready') s.footSwaps++
    if (kind === 'fire') s.footFire++
    else if ((hp || horse) && !kind.startsWith('arrow')) {
      if (u.k === 5) s.footLord++
      else if (kind.startsWith('cut')) s.footBlade++
      else s.footSpear++
    } else continue
    s.firstAction ??= { tick, id }
    s.footActions++
    acted.add(id)
  }
  s.fought = acted.size
  return s
}
export function mergeMounts(target, source) {
  for (const [key, n] of Object.entries(source))
    if (typeof n === 'number') target[key] = (target[key] ?? 0) + n
  return target
}
