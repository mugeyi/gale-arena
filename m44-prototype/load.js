// Isolated experiment. Never encoded as a combat rule bit.
export const model = 'experiment/m44-mount-load/B'
export const parameters = Object.freeze({
  max: 10000,
  knee: 5000,
  loss: 0.2,
  cruise: 600,
  rate: 24,
  ramp: 350,
  gain: 0.8,
  low: 300,
  idle: 50,
  distance: 6,
  delay: 40,
  still: 32,
  slow: 12,
})
const P = parameters
export function cap(top, D) {
  return top * (1 - (P.loss * Math.max(0, D - P.knee)) / (P.max - P.knee))
}
export function account({ D, q, top, w, s0, s1, actual, drive, forward, gap, attack, hurt, exit }, fixed) {
  // Compare signed, quantised projections, not scalar distance travelled.
  const p = Math.max(0, Math.min(fixed(s1), fixed(drive), fixed(forward)))
  const R = (x) => Math.round(1000 * Math.min(1, Math.max(0, fixed(x) / top)))
  const r = R(p),
    l = Math.max(R(w), R(s1), R(actual))
  const cruise = Math.round((P.rate * Math.max(0, r - P.cruise)) / (1000 - P.cruise))
  const ramp = Math.round(P.gain * Math.max(0, r - Math.max(P.ramp, R(s0))))
  const quiet = l <= P.low && gap > P.distance && !attack && !hurt && !exit && !cruise && !ramp
  const nextQ = quiet ? Math.min(P.delay, q + 1) : 0
  const rest = quiet && q === P.delay ? Math.min(D, l <= P.idle ? P.still : P.slow) : 0
  return { p, r, l, cruise, ramp, rest, nextQ, nextD: Math.min(P.max, D + cruise + ramp - rest) }
}
export function begin(live, mounts) {
  const entries = new Map()
  for (const u of live)
    if (u.mounted) {
      const m = mounts[u.mount]
      entries.set(u, { owner: u.id, mount: m.id, D: m.D, q: m.q, hp: u.hp, horse: m.hp, wind: u.wind })
    }
  return entries
}
// Only for evidence. Re-evaluate separation with one rider's unconstrained
// propulsion, holding all other proposed displacements fixed. No game step.
export function shadow(rows, live, separate, fixed) {
  for (const [u, t] of rows) {
    t.dx = u.dx
    t.dz = u.dz
    t.attack = !!(t.wind || u.wind)
    if (!t.integrated) continue
    const x = u.sign * Math.cos(u.a),
      z = u.sign * Math.sin(u.a)
    const side = ((t.side ?? 0) * t.freeSpeed) / 20
    const altX = ((x * t.freeSpeed) / 20) * (t.brake ?? 1) - side * z
    const altZ = ((z * t.freeSpeed) / 20) * (t.brake ?? 1) + side * x
    const copy = live.map((v) => ({
      ...v,
      x: v.x + (v === u ? altX : v.dx),
      z: v.z + (v === u ? altZ : v.dz),
    }))
    separate(copy)
    const free = copy[live.indexOf(u)]
    t.freeX = fixed(free.x)
    t.freeZ = fixed(free.z)
  }
}
export function project(rows, live, fixed) {
  for (const [u, t] of rows) {
    const x = u.sign * Math.cos(u.a),
      z = u.sign * Math.sin(u.a)
    t.forward = fixed(u.vx * x + u.vz * z)
    t.drive = fixed(20 * (t.dx * x + t.dz * z))
    t.actual = fixed(Math.hypot(u.vx, u.vz))
    t.affected = t.integrated && (t.freeX !== u.x || t.freeZ !== u.z)
    t.gap = Infinity
    for (const v of live) if (u.team !== v.team) t.gap = Math.min(t.gap, Math.hypot(v.x - u.x, v.z - u.z))
  }
}
export function settle(rows, mounts, fixed, read) {
  for (const [u, t] of rows) {
    const m = mounts[t.mount]
    t.hurt = t.hp > u.hp || t.horse > m.hp
    t.exit = !u.mounted
    Object.assign(t, account(t, fixed))
  }
  for (const t of rows.values()) {
    const m = mounts[t.mount]
    m.D = t.nextD
    m.q = t.nextQ
  }
  if (read) read([...rows.values()])
}
