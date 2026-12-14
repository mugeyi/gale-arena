// Second chance for a walking move caught in a tight steering loop.
// Positions are the same pre-move snapshot for both teams. These points
// suggest a heading only. Orders, acceleration and separation stay in sim.
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
function free(from, to, u, neighbors) {
  const x = to.x - from.x,
    z = to.z - from.z,
    n = x * x + z * z
  for (const v of neighbors) {
    const dx = v.x - from.x,
      dz = v.z - from.z
    const t = n ? Math.min(1, Math.max(0, (dx * x + dz * z) / n)) : 0
    // An already touching start must be moving away.
    if (t === 0 && from === u) continue
    const r = u.r + v.r + 0.18
    if ((dx - t * x) ** 2 + (dz - t * z) ** 2 < r * r) return false
  }
  return true
}
function shoulders(u, live, goal) {
  const d = distance(u, goal)
  const fx = (goal.x - u.x) / d,
    fz = (goal.z - u.z) / d
  const point = (ahead, side) => ({
    x: u.x + fx * ahead - fz * side,
    z: u.z + fz * ahead + fx * side,
  })
  const near = live.filter((v) => v !== u && distance(u, v) < 8)
  if (free(u, goal, u, near)) return
  let best = Infinity,
    route
  // Sample both flanks of the local cluster. Leave room to turn back
  // behind a second rank if the destination is a pocket in the back row.
  const back = point(-0.85, 0)
  if (!free(u, back, u, near)) return
  for (const sign of [1, -1]) {
    for (let span = 1.4; span <= 6.3; span += 0.4) {
      const outer = point(-0.85, sign * span)
      if (!free(back, outer, u, near)) break
      for (const depth of [1.8, 2.8, 3.8, 4.8]) {
        const far = point(depth, sign * span)
        const exit = point(depth, 0)
        const points = [back, outer, far]
        if (!free(far, goal, u, near)) points.push(exit)
        if (points.some((p) => Math.abs(p.x) > 72 || Math.abs(p.z) > 48)) continue
        const path = [...points, goal]
        let length = 0,
          prev = u
        for (const p of path) {
          if (!free(prev, p, u, near)) {
            length = Infinity
            break
          }
          length += distance(prev, p)
          prev = p
        }
        if (length < best) {
          best = length
          route = points
        }
      }
    }
  }
  return route
}
export function bypass(b, u, live, goal) {
  const id = u.id,
    t = b.tick
  const records = (b.passes ??= [])
  let m = records[id]
  if (!m || m.group !== goal.group || m.x !== goal.x || m.z !== goal.z || m.last !== t - 1) {
    m = records[id] = { group: goal.group, x: goal.x, z: goal.z }
  }
  m.last = t
  if (!m.route) {
    // 1.6 s in a small pocket, over a metre travelled, little net
    // displacement, and recent steering around a teammate. A sustained
    // sidestep or retreat resets the window even when range increases.
    if (!m.start || distance(u, m.start) > 0.95) {
      m.start = { x: u.x, z: u.z, t, path: u.path }
      return
    }
    if (t - m.start.t < 32) return
    const loop = distance(u, m.start) < 0.5 && u.path - m.start.path > 1 && u.passUntil >= t
    m.start = null
    if (!loop) return
    m.route = shoulders(u, live, goal)
    if (!m.route) return
    b.bypass = true
    m.until = t + 180
  } else if (
    free(
      u,
      goal,
      u,
      live.filter((v) => v !== u && distance(u, v) < 8),
    )
  ) {
    delete records[id]
    return
  }
  while (m.route.length && distance(u, m.route[0]) < 0.27) m.route.shift()
  if (!m.route.length || t > m.until) {
    delete records[id]
    return
  }
  return m.route[0]
}
