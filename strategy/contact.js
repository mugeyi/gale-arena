// Each sample is a decision/physics input position, never the separated endpoint.
// Retain a few windows and aggregate the entire requested range.
export function contactLog(commanders, from, radius) {
  const open = new Map()
  function sample(u) {
    const lord = commanders[1 - u.team]
    return { lord: lord.id, lordDistance: Math.hypot(u.x - lord.x, u.z - lord.z) }
  }
  function observe(row, actor) {
    const { id, tick, engagement: e } = row
    const s = (actor.contact ??= {
      minimum: e.lordDistance,
      steps: 0,
      entries: 0,
      starts: 0,
      between: 0,
      reasons: {},
      windows: [],
    })
    s.minimum = Math.min(s.minimum, e.lordDistance)
    if (row.inactive) e.reason = row.inactive
    let w = open.get(id)
    if (e.lordDistance > radius) {
      if (w) {
        w.exit = tick
        if (!w.clippedStart && !w.decisions) {
          s.between++
          s.firstBetween ??= w
        }
        open.delete(id)
      }
      return
    }
    if (!w) {
      w = {
        enter: tick,
        exit: null,
        clippedStart: tick === from && from > 0,
        decisions: 0,
        starts: 0,
        minimum: e.lordDistance,
      }
      open.set(id, w)
      s.entries++
      if (s.windows.length < 12) s.windows.push(w)
    }
    w.minimum = Math.min(w.minimum, e.lordDistance)
    if (tick % 10 === 0) w.decisions++
    s.steps++
    const reason = e.reason === 'started' && e.actionTarget !== e.lord ? 'other-target' : e.reason
    s.reasons[reason] = (s.reasons[reason] ?? 0) + 1
    if (reason === 'started') {
      s.starts++
      w.starts++
      s.firstStart ??= tick
    }
  }
  return { sample, observe }
}
