// Shared movement envelope. Only committed forward travel earns the high gait.
// The low bits also let the offline study remove one change at a time. Match
// files, commands and strategy programs never get to choose a feature mask.
export const rideRule = 1,
  shieldRule = 2,
  changeRule = 4,
  currentRules = 7
export const isMounted = (u) => u.mounted ?? u.k >= 3
export const equipped = (u) => u.kit === 1
export const canRun = (u) => u.fast && isMounted(u)
export const maxPace = (u, base) => (canRun(u) ? (u.k === 3 ? 8.2 : 7.45) : base)
export const straightAcceleration = 4.3
export const sidearm = [0, 0, 1.76, 18, 38, 6]
export const profile = (u, base) => (equipped(u) ? sidearm : base)
export const changing = (u) => !!u.change && !u.change.cancel && u.change.to !== u.kit
export const policies = ['auto', 'preferPrimary', 'preferSidearm']

export function issueKit(k, rules) {
  if (!rules) return {}
  const horse = k === 3 || k === 4
  return {
    mounted: k >= 3,
    ...(horse && rules & rideRule ? { fast: true, straight: 0 } : {}),
    ...(k === 3
      ? {
          buckler: !!(rules & shieldRule),
          secondary: !!(rules & changeRule),
          kit: 0,
          change: null,
          pending: 0,
          pressure: 0,
          free: 0,
          proximity: 40,
          defer: 0,
          level: 0,
          prevLevel: 0,
          forward: 0,
        }
      : {}),
  }
}

export function measureRide(u, forward, turn) {
  const groundSpeed = Math.max(0, Math.min(u.speed, forward))
  if (u.fast) u.straight = groundSpeed >= 4.4 && turn < 0.034 ? Math.min(12, u.straight + 1) : 0
  if (u.k !== 3 || u.kit === undefined) return
  u.forward = Math.round(groundSpeed * 10000) / 10000
  u.prevLevel = u.level
  const returning = changing(u) && u.change.to === 0 && u.pending < 11
  const stowed = !returning && (equipped(u) || changing(u))
  const stable = turn < 0.042 && groundSpeed >= 4.55
  const raise = turn > 0.055 || groundSpeed < 3.35
  u.level = stowed
    ? Math.max(0, u.level - 1)
    : Math.max(0, Math.min(11, u.level + (stable ? 1 : raise ? -1 : 0)))
}

// All proximity decisions use the same start-of-step positions and velocities.
// Repeated orders may update intent but never rewind a transition or ready time.
export const swapDuration = 18
export function enemyGap(u, live) {
  let gap = 40
  for (const v of live) {
    if (v.team === u.team) continue
    const dx = v.x - u.x,
      dz = v.z - u.z
    if (Math.abs(dx) > gap + 1.44 || Math.abs(dz) > gap + 1.44) continue
    gap = Math.min(gap, Math.max(0, Math.hypot(dx, dz) - u.r - v.r))
  }
  return Math.round(gap * 1e5) / 1e5
}

export function updateLoadout(b, u, live) {
  if (!u.secondary) return
  const tick = b.tick
  u.proximity = enemyGap(u, live)
  const policy = u.cmd?.kitPolicy ?? 'auto'
  const leave = u.cmd?.mode === 'move' || u.cmd?.transit
  const prefer = policy === 'preferSidearm'
  const preserve = policy === 'preferPrimary'
  const crowded = u.proximity <= (prefer ? 1.33 : preserve ? 0.31 : 0.62)
  const quiet = u.proximity >= (prefer ? 3.6 : preserve ? 1.24 : 1.65)
  u.pressure = crowded && u.forward < (prefer ? 3.45 : 2.35) ? Math.min(100, u.pressure + 1) : 0
  u.free = quiet ? Math.min(100, u.free + 1) : 0
  if (changing(u)) {
    u.pending = Math.max(0, u.change.end - tick)
    if (tick >= u.change.end) {
      u.kit = u.change.to
      u.defer = tick + 16
      u.ready = Math.max(u.ready, tick + 1)
      b.events.push([tick, u.kit ? 'sword-ready' : 'lance-ready', u.id])
    }
    return
  }
  if (u.wind || tick < u.defer || tick < (u.animEnd ?? -99) + 11) return
  const sword = equipped(u)
  const takeSword = !leave && u.cmd && !sword && u.pressure >= (prefer ? 3 : preserve ? 16 : 7)
  const takeLance = sword && u.free >= (leave ? 10 : prefer ? 28 : preserve ? 12 : 20)
  if (!takeSword && !takeLance) return
  const to = sword ? 0 : 1
  const reason = takeLance ? (leave ? 'moving' : 'clear') : prefer ? 'prepare' : 'pressure'
  u.pending = swapDuration
  u.change = { to, start: tick, end: tick + swapDuration, reason }
  u.run = 0
  u.charge = false
  u.ready = Math.max(u.ready, u.change.end + 1)
  b.events.push([tick, to ? 'draw-sword' : 'draw-lance', u.id, null, 0, reason])
}
export function interruptLoadout(b, u) {
  if (!changing(u)) return
  u.change.cancel = b.tick
  u.pending = 0
  b.events.push([b.tick, 'kit-cancel', u.id])
}
