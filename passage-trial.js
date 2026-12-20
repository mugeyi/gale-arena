import { init, step } from './sim.js'
import { plans, presets } from './orders.js'
import { recording } from './replay.js'

export const start = 370,
  end = 600
export const examples = [
  { seed: 30251, slopes: true, join: 401, split: 471 },
  { seed: 8681, slopes: true, join: 401, split: 471 },
  { seed: 19319, slopes: false, join: 501, split: 421 },
]
export const distance = (u) => Math.hypot(u.x - u.cmd.x, u.z - u.cmd.z)
export function createBattle({ seed, slopes }, before = false, swap = false) {
  const roster = presets.infantry
  const sides = [plans[9], plans[11]]
  if (swap) sides.reverse()
  const b = init(seed, ...sides, roster, roster, false, false, true, true, slopes)
  if (before) b.legacyRanks = true
  return b
}

export function measure(b, team) {
  const live = b.units.filter((u) => u.team === team && u.hp > 0)
  const members = live.filter((u) => u.k === 1)
  const missing = members.filter((u) => distance(u) >= 1.2)
  return { live, members, missing }
}

// Count through the last step of the original order, including the join step.
export function trial(spec, before = false, swap = false, observe = null, record = true) {
  const b = createBattle(spec, before, swap)
  const tape = record ? recording(b) : null
  const frames = []
  const byGroup = {},
    byIndex = {}
  const team = +swap
  const add = (obj, key) => (obj[key] = (obj[key] ?? 0) + 1)
  let ready = null,
    first = null,
    jam = 0,
    army = 0,
    peak = 0,
    off
  for (let t = 1; t <= end; t++) {
    step(b)
    tape?.save(b)
    observe?.(b)
    if (t < start) continue
    const { live, members, missing } = measure(b, team)
    off = missing.map((u) => u.idx)
    if (t >= spec.join) {
      if (off.length) ready = null
      else {
        ready ??= t
        first ??= t
      }
      for (const u of live) {
        if (!u.jam) continue
        if (u.k === 1) jam++
        army++
        add(byGroup, u.cmd?.group ?? 'none')
        add(byIndex, u.idx)
      }
      peak = Math.max(peak, ...members.map((u) => u.jam))
    }
    frames[t] = { jam, army, off, ready, anchors: Object.fromEntries(members.map((u) => [u.idx, [u.x, u.z]])) }
  }
  return {
    b,
    tape,
    frames,
    stats: {
      ready,
      first,
      elapsed: ready === null ? null : ready - spec.join,
      off,
      jam,
      army,
      byGroup,
      byIndex,
      peak,
    },
  }
}
