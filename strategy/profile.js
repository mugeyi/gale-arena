// A reproducible author-side workload, separate from admission and from match timing.
import { entry, environment, integer, digest, check } from './session.js'
import { startBattle, step } from '../sim.js'
import { archive } from '../replay.js'
import { profile } from '../plan-limits.js'

export async function profilePlan(file, count = '12') {
  const beats = integer(count, 1, 60)
  const { plan, meta, compiled } = await entry(file)
  const start = () => startBattle(17, plan, plan, undefined, undefined, true)
  const game = start(),
    control = start()
  const times = []
  while (game.tick < 10 * beats && !game.result) {
    const tick = game.tick
    const t = performance.now()
    step(game)
    if (tick % 10 === 0) times.push(Number((performance.now() - t).toFixed(3)))
  }
  // Follow one survivor per side to force reference evaluation for both armies.
  while (control.tick < game.tick && !control.result) {
    if (control.tick % 10) step(control)
    else {
      const observers = [0, 1].map((team) => control.units.find((u) => u.team === team && u.hp > 0))
      step(control, new Map(observers.filter(Boolean).map((u) => [u.id, { id: u.id }])))
    }
  }
  const saved = archive(game)
  check(digest(saved) === digest(archive(control)), '跟踪复算结果不一致')
  const sorted = [...times].sort((a, b) => a - b)
  const at = (p) => sorted[Math.ceil(sorted.length * p) - 1]
  return {
    env: environment(),
    meta,
    limits: profile(plan),
    bytes: compiled.length,
    seed: 17,
    slopes: true,
    mirror: true,
    ticks: game.tick,
    decisionStepMs: { samples: times, median: at(0.5), p95: at(0.95), max: at(1) },
    saveBytes: Buffer.byteLength(JSON.stringify(saved)),
    state: digest(saved),
    referenceMatched: true,
  }
}
