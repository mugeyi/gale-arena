// Isolated recording fixture. These imports are resolved by the local film tool.
// The control is the same equipment and gait before close steering was enabled.
import * as before from './ride-v22/experiments/pre-lane/sim.js'
import * as after from './sim.js'
import { plans } from './orders.js'
export function queueReplays(engine = after) {
  const old = before.init(17, plans[1], plans[9])
  const current = engine.init(17, plans[1], plans[9])
  const path = [[], []]
  const origin = 149
  const id = 87
  function at(tick) {
    if (tick < old.tick - 1 || tick > 246) throw Error('invalid shot time')
    while (current.tick < Math.ceil(tick)) {
      if (old.result || current.result) throw Error('queue clip ended early')
      before.step(old)
      engine.step(current)
      if (current.tick >= origin) {
        for (const [k, state] of [old, current].entries()) {
          const { x, z } = state.units[id]
          path[k].push({ x, z })
        }
      }
    }
  }
  return { old, current, path, at, origin, id }
}
