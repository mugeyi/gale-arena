import { step } from '../sim.js'
import { isDeepStrictEqual } from 'node:util'

// Observe real indexed reads on a private copy. Publication commit only writes.
// Each intervention starts from the same pre-decision state, never a previous fork.
export function signals(b, ids) {
  const tables = []
  for (const team of new Set(ids.map((id) => b.units[id].team))) {
    const plan = b.plans[team]
    for (const name of plan.planner?.coordination ?? []) {
      const index = plan.planner.tables.findIndex(([key]) => key === name)
      let references = 0,
        publishers = 0
      function visit(e) {
        if (!e || typeof e !== 'object') return
        if (Array.isArray(e) && e[1] === name) {
          if (e[0] === 'get') references++
          if (e[0] === 'publish') publishers++
        }
        for (const child of Object.values(e)) visit(child)
      }
      visit([plan.planner.team, plan.planner.unit, plan.rules, plan.unitProgram, plan.program])
      tables.push({
        team,
        name,
        index,
        references,
        publishers,
        beats: 0,
        reads: 0,
        invalid: 0,
        nonzero: 0,
        changed: 0,
        samples: [],
      })
    }
  }
  function sample() {
    const active = tables.filter((t) => t.references)
    if (!active.length) return
    const copy = () => structuredClone({ ...b, events: [], decisions: [] })
    const control = copy()
    const prior = new Map()
    for (const t of active) {
      t.beats++
      prior.set(t, t.nonzero)
      const arrays = control.tables[t.team]
      arrays[t.index] = new Proxy(arrays[t.index], {
        get(a, key) {
          if (typeof key === 'string' && /^-?\d+$/.test(key)) {
            if (Number(key) < 0 || Number(key) >= a.length) {
              t.invalid++
              return a[key]
            }
            t.reads++
            if (a[key]) t.nonzero++
            if (t.samples.length < 8 && t.samples.at(-1)?.tick !== b.tick)
              t.samples.push({ tick: b.tick, slot: Number(key), value: a[key] })
          }
          return a[key]
        },
      })
    }
    step(control)
    for (const t of active) {
      if (prior.get(t) === t.nonzero) continue
      const muted = copy()
      muted.tables[t.team][t.index].fill(0)
      step(muted)
      for (const u of control.units) {
        if (u.team !== t.team || !b.units[u.id].hp) continue
        const other = muted.units[u.id].cmd
        if (!isDeepStrictEqual(u.cmd, other)) {
          t.changed++
          t.firstDifference ??= { tick: b.tick, slot: u.idx, actual: u.cmd, zero: other }
        }
      }
    }
  }
  return {
    sample,
    output: () =>
      tables.map((t) => ({
        ...t,
        status: !t.references
          ? 'unreferenced'
          : !t.beats
            ? 'unknown'
            : t.changed
              ? 'changed'
              : t.invalid
                ? 'unknown'
                : !t.reads
                  ? 'unread'
                  : t.nonzero
                    ? 'unchanged'
                    : 'unknown',
      })),
  }
}
