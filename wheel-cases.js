// Selected starts only. No stored positions, outcomes, presentation commands
// or preferred targets: each side recomputes all 100 actors from t=0.
import { peel } from './wheel-plan.js'
import { plans, presets } from './orders.js'
import { init } from './sim.js'

export const cases = [
  { slug: 'break', name: '脱离与提速', seed: 173, j: 4, field: 'standard', slopes: false, id: 36 },
  { slug: 'ridge', name: '坡地回转', seed: 7901, j: 4, field: 'infantry', slopes: true, id: 45 },
  { slug: 'trap', name: '近身受困', seed: 173, j: 0, field: 'standard', slopes: false, id: 36 },
  { slug: 'flank', name: '骑兵偏重', seed: 173, j: 9, field: 'mounted', slopes: false, id: 38 },
  { slug: 'line', name: '厚阵长弓', seed: 14549, j: 9, field: 'line', slopes: false, id: 46 },
]
export function deployment(example, alternative = true) {
  const { seed, j, field, slopes } = example
  if (example.custom) {
    const player = example.entries[alternative ? 1 : 0]
    const opponent = example.entries[2]
    const [red, blue] = example.camp ? [opponent, player] : [player, opponent]
    return { red, blue, roster: presets[field], seed, slopes }
  }
  const red = peel(alternative ? 'slant' : 'base')
  return { red, blue: plans[j], roster: presets[field], seed, slopes }
}
export function playExample(example, alternative) {
  const { red, blue, roster, seed, slopes } = deployment(example, alternative)
  return init(seed, red, blue, roster, roster, false, false, true, true, slopes)
}
