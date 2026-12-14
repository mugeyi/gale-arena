// Same Probe/Idle inputs and time window as the M4.2 review.
import { init, step } from './sim.js'
import { recording } from './replay.js'
const move = (x, z, face, until, cols = 7) => ({
  group: 'guard',
  mode: 'move',
  at: [x, z],
  cols,
  ...(face === undefined ? {} : { face }),
  ...(until ? { until } : {}),
})
const first = move(-40, 0, 90, 5),
  last = move(-30, 0, 0)
const chain = [first, move(-37, 3, 45, 7)]
export const tests = {
  'return-30': [first, last],
  'return-34': [first, move(-34, 0, 0)],
  'return-26': [first, move(-26, 0, 0)],
  'return-22': [first, move(-22, 0, 0)],
  seed73: [first, last],
  chain0: [...chain, last],
  chain90: [...chain, move(-30, 0, 90)],
  wheel: [first, { ...last, wheel: 90 }],
  forward: [move(-30, 0, 0)],
  straight: [move(-40, 0, 0)],
  same: [move(-40, 0, 0, 5), last],
  single: [move(-40, 0, 90, 5, 14), move(-30, 0, 0, undefined, 14)],
  round: [move(-40, 0, 0, 5), move(-33, 0, 90, 11), move(-22, 0, 0)],
  reverse: [move(-40, 0, -90, 5), move(-31, -4, 0)],
  diagonal: [move(-40, 0, 45, 5), move(-28, 5, 0)],
  implicit: [first, move(-30, 0)],
  full: [first, move(-30, 0, 360)],
}
export const blank = {
  name: 'Idle',
  rules: [{ group: '*', mode: 'hold', at: [-52, 0], after: 119.9 }],
}
export const counts = [14, 0, 0, 0, 0],
  end = 2399
export const tracked = [7, 10, 11]
export function start(name = 'return-30', side = 0, before = false) {
  const plan = { name: 'Probe', rules: tests[name] }
  const b = init(name === 'seed73' ? 73 : 17, side ? blank : plan, side ? plan : blank, counts)
  if (before) b.legacyReturn = true
  return b
}
export const dist = (u) => Math.hypot(u.x - u.cmd.x, u.z - u.cmd.z)
export const line = (b, side) => b.units.filter((u) => u.team === side && u.k === 0)
export function state(b, side) {
  const s = side ? -1 : 1
  return [
    b.units
      .filter((u) => u.team === side)
      .map((u) => [
        u.idx,
        u.x * s,
        u.z * s,
        u.hp,
        u.jam,
        u.cmd?.group,
        u.cmd?.x * s,
        u.cmd?.z * s,
        u.cmd?.ox,
        u.cmd?.oz,
        u.cmd?.face,
        u.cmd?.mode,
      ]),
    b.groups[side].map((g) => [
      g.id,
      g.mode,
      g.status,
      g.ids.map((id) => b.units[id].idx),
      g.arrived,
      g.blocked,
      g.cohesion,
      g.x * s,
      g.z * s,
      g.cx * s,
      g.cz * s,
      g.face,
    ]),
  ]
}
export function trial(
  name = 'return-30',
  side = 0,
  before = false,
  observe = null,
  record = false,
) {
  // This historical A/B comparison predates the independent loop recovery.
  // Both panels isolate rank assignment; start() still uses the live engine.
  const b = start(name, side, before)
  b.legacyBypass = true
  const tape = record ? recording(b) : null
  const stages = [],
    totals = [0],
    changes = [],
    samples = {}
  let prev = '',
    stage
  for (let t = 1; t <= end; t++) {
    step(b)
    tape?.save(b)
    const team = line(b, side)
    const outside = team.filter((u) => dist(u) >= 1.2).map((u) => u.idx)
    const jam = team.filter((u) => u.jam > 0).length
    const group = b.groups[side][0]
    if (stage?.group !== group.id) {
      stage = {
        group: group.id,
        start: t,
        feedback: null,
        first: null,
        stable: null,
        jam: 0,
        off: [],
      }
      stages.push(stage)
    }
    stage.end = t
    if (group.arrived) stage.feedback ??= t
    if (!outside.length) {
      stage.first ??= t
      stage.stable ??= t
    } else stage.stable = null
    stage.jam += jam
    stage.off = outside
    totals.push(totals.at(-1) + jam)
    if (t % 10 === 1) {
      const slots = group.ids.map((id) => b.units[id].idx)
      const key = JSON.stringify([group.id, slots])
      if (key !== prev) {
        changes.push([t, slots])
        prev = key
      }
    }
    if ([65, 100, 101, 111, 127, 131, 211, 235, 300, 600, 1200, 2399].includes(t))
      samples[t] = tracked.map((i) => +dist(team[i]).toFixed(4))
    observe?.(b, team)
  }
  return { b, tape, totals, data: { stages, changes, samples } }
}
