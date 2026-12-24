import { hz, limit, stats } from '../sim.js'
import { maxPace } from '../cavalry.js'
import { recoveryLeft } from '../mounts.js'

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
export function ending(result) {
  if (!result) return 'partial'
  if (result.reason === 'both') return 'both'
  if (result.reason === 'timeout') return 'timeout'
  return result.tick === limit ? 'last-step' : 'commander'
}

// A straight-line estimate to the current commander's circle. No future paths,
// formation choices or enemy intent enter this measurement.
function support(b, lord, radius, attacker) {
  let first = null,
    inside = 0,
    intercept = null
  for (const u of b.units) {
    if (!u.hp || u === lord || u.team !== lord.team) continue
    const d = distance(lord, u)
    if (d <= radius) inside++
    const speed = maxPace(u, stats[u.k][1])
    const toContact =
      recoveryLeft(u, b.tick) + Math.ceil((hz * Math.max(0, distance(u, attacker) - 1.5)) / speed)
    if (
      !intercept ||
      toContact < intercept.ticks ||
      (toContact === intercept.ticks && u.idx < intercept.slot)
    )
      intercept = {
        id: u.id,
        slot: u.idx,
        ticks: toContact,
        cooldown: Math.max(0, u.ready - b.tick),
      }
    const ticks = recoveryLeft(u, b.tick) + Math.ceil((hz * Math.max(0, d - radius)) / speed)
    if (!first || ticks < first.ticks || (ticks === first.ticks && u.idx < first.slot))
      first = { id: u.id, slot: u.idx, ticks, distance: d }
  }
  return { inside, first, intercept }
}
export function pressure(b, from, radius, side) {
  const lords = b.units.filter((u) => u.k === 5).sort((a, c) => a.team - c.team)
  const sides = lords.map((u) => ({
    lord: u.id,
    side: side(u),
    lastDamage: null,
    longestDry: null,
    windows: [],
    between: 0,
    nearSteps: 0,
    nearStarts: 0,
  }))
  const open = new Map(),
    dry = [from, from]
  function before(rows) {
    if (b.tick < from) return
    for (const u of b.units) {
      const team = 1 - u.team,
        lord = lords[team],
        s = sides[team]
      const d = distance(u, lord)
      let w = open.get(u.id)
      if (!u.hp || d > radius) {
        if (w) {
          w.exit = b.tick
          w.end = u.hp ? 'left' : 'dead'
          if (u.hp && !w.clippedStart && !w.decisions) {
            w.between = true
            s.between++
          }
          open.delete(u.id)
        }
        continue
      }
      if (!rows.has(u.id)) rows.set(u.id, { id: u.id })
      rows.get(u.id).engagement ??= { lord: lord.id, lordDistance: d }
      if (!w) {
        w = {
          id: u.id,
          slot: u.idx,
          enter: b.tick,
          exit: null,
          clippedStart: b.tick === from && from > 0,
          minimum: d,
          decisions: 0,
          support: support(b, lord, radius, u),
          actions: [],
          reasons: {},
          starts: 0,
        }
        open.set(u.id, w)
        s.windows.push(w)
      }
      if (b.tick % 10 === 0) w.decisions++
      w.minimum = Math.min(w.minimum, d)
      s.nearSteps++
    }
  }
  function gap(team, to) {
    const s = sides[team],
      steps = to - dry[team]
    if (steps > 0 && steps > (s.longestDry?.steps ?? 0))
      s.longestDry = { first: dry[team] + 1, last: to, steps }
  }
  function after(rows, damage) {
    if (b.tick <= from) return
    for (const [id, w] of open) {
      const e = rows.get(id)?.engagement
      if (!e) continue
      const team = 1 - b.units[id].team
      const reason =
        e.reason === 'started' && e.actionTarget !== lords[team].id
          ? 'other-target'
          : (e.reason ?? 'inactive')
      w.reasons[reason] = (w.reasons[reason] ?? 0) + 1
      if (e.reason === 'started') {
        const { ordered, target, override } = rows.get(id).execution ?? {}
        w.actions.push({
          pre: b.tick - 1,
          start: b.tick,
          ordered,
          moving: target,
          override,
          target: e.actionTarget,
        })
      }
      if (reason === 'started') {
        w.starts++
        sides[team].nearStarts++
        w.firstStart ??= b.tick - 1
      }
    }
    for (const hit of damage) {
      const v = b.units[hit.target]
      if (v.k !== 5 || hit.mounted || !hit.ordered) continue
      gap(v.team, b.tick - 1)
      dry[v.team] = b.tick
      sides[v.team].lastDamage = hit
    }
  }
  function output() {
    for (const s of sides) {
      const lord = b.units[s.lord]
      gap(lord.team, b.tick)
      s.hp = lord.hp
      s.alive = b.units.filter((u) => u.team === lord.team && u.hp).length
      s.sinceLast = b.tick - dry[lord.team]
    }
    for (const w of open.values()) w.end = b.result ? 'terminal' : 'clipped'
    return { radius, ending: ending(b.result), sides }
  }
  return { before, after, output }
}
