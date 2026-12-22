// A reproducible author-side workload, separate from admission and from match timing.
import { entry, environment, integer, digest, check } from './session.js'
import { startBattle, step } from '../sim.js'
import { meterProgram } from '../program.js'
import { costs } from './diagnose.js'
import { archive } from '../replay.js'
import { profile } from '../plan-limits.js'

export async function profilePlan(file, count = '12') {
  const beats = count === 'full' ? 240 : integer(count, 1, 240)
  const { plan, meta, compiled } = await entry(file)
  const start = () => startBattle(17, plan, plan, undefined, undefined, true)
  const game = start(),
    control = start()
  const times = [],
    referenceTimes = []
  const bill = meterProgram(plan)
  let heap = process.memoryUsage().heapUsed
  while (game.tick < 10 * beats && !game.result) {
    const tick = game.tick
    const t = performance.now()
    step(game)
    if (tick % 10 === 0) {
      times.push(Number((performance.now() - t).toFixed(3)))
      heap = Math.max(heap, process.memoryUsage().heapUsed)
    }
  }
  // Follow one survivor per side to force reference evaluation for both armies.
  while (control.tick < game.tick && !control.result) {
    if (control.tick % 10) step(control)
    else {
      const observers = [0, 1].map((team) => control.units.find((u) => u.team === team && u.hp > 0))
      const watch = new Map(observers.filter(Boolean).map((u) => [u.id, { id: u.id }]))
      const t = performance.now()
      step(control, watch)
      referenceTimes.push(Number((performance.now() - t).toFixed(3)))
    }
  }
  const saved = archive(game)
  check(digest(saved) === digest(archive(control)), '跟踪复算结果不一致')
  function summarize(samples) {
    const sorted = [...samples].sort((a, b) => a - b)
    const at = (p) => sorted[Math.ceil(sorted.length * p) - 1]
    return {
      samples,
      median: at(0.5),
      p95: at(0.95),
      max: at(1),
      opening24: samples.length > 24 ? summarize(samples.slice(0, 24)) : undefined,
    }
  }
  return {
    env: environment(),
    meta,
    limits: profile(plan),
    bytes: compiled.length,
    seed: 17,
    slopes: true,
    mirror: true,
    ticks: game.tick,
    decisionStepMs: summarize(times),
    tracedDecisionStepMs: summarize(referenceTimes),
    sampledHeapBytes: heap,
    terminal: game.result,
    cost: bill.cost,
    remaining: bill.budget - bill.cost,
    ...costs(bill),
    saveBytes: Buffer.byteLength(JSON.stringify(saved)),
    state: digest(saved),
    referenceMatched: true,
  }
}
