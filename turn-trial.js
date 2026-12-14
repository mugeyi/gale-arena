import { init, step } from './sim.js'
import { recording } from './replay.js'

export const cases = [
  [7, 7],
  [14, 14],
  [7, 14],
  [14, 7],
]
export const end = 200
export const plan = (cols) => ({
  name: '转向',
  rules: [{ group: 'guard', mode: 'move', at: [-40, 0], cols, face: 90 }],
})
export const guards = (b, team) => b.units.filter((u) => u.team === team && u.k === 0)

export function trial(config, before = false) {
  const b = init(17, ...config.map(plan), [14, 0, 0, 0, 0])
  // The same legacy path used when opening unmarked v24 reports.
  if (before) {
    delete b.rankTurns
    b.legacyBypass = true
  }
  const tape = recording(b)
  const data = config.map((cols) => ({ cols, settled: null, jam: 0, arrived: [] }))
  const totals = [[0, 0]]
  for (let i = 0; i < end; i++) {
    step(b)
    tape.save(b)
    for (const [team, d] of data.entries()) {
      d.jam += guards(b, team).filter((u) => u.jam > 0).length
      // Feedback is published in the snapshot just after each decision.
      if (i % 10 === 0) {
        const g = b.groups[team][0]
        const ok = Math.abs(g.face - Math.PI / 2) < 0.001 && !!g.arrived
        if (ok) d.settled ??= b.tick
        d.arrived.push(+ok)
      }
    }
    totals.push(data.map((d) => d.jam))
  }
  return { b, tape, data, totals }
}
