// Small, deterministic combat setups reused for WebGL captures and mesh tests.
import { init } from './sim.js'
import { stepView as step } from './view-motion.js'
export const clips = [
  { name: 'foot', k: 1, tick: 36, start: 9, title: '枪兵 · 接敌' },
  { name: 'horse', k: 3, tick: 69, start: 25, title: '枪骑兵 · 接敌' },
  { name: 'shield', k: 0, tick: 32, start: 7, title: '刀盾兵 · 首次交锋' },
  { name: 'tight', k: 1, tick: 84, start: 9, title: '枪兵 · 近身' },
  { name: 'halt', k: 3, tick: 117, start: 25, title: '枪骑兵 · 受阻后' },
  { name: 'second', k: 0, tick: 75, start: 7, title: '刀盾兵 · 第二次交锋' },
  { name: 'third', k: 0, tick: 118, start: 7, title: '刀盾兵 · 第三次交锋' },
  { name: 'wing', k: 3, tick: 225, id: 36, title: '满编 · 侧翼接敌' },
  { name: 'rank', k: 1, tick: 444, id: 18, title: '满编 · 枪阵' },
  { name: 'line', k: 0, tick: 444, id: 5, title: '满编 · 密集交锋' },
  { name: 'advance', k: 1, tick: 44, start: 7, target: 2, title: '枪兵 · 开阔接敌' },
  { name: 'charge', k: 3, tick: 75, start: 20, target: 2, title: '枪骑兵 · 全速接敌' },
  { name: 'open', k: 0, tick: 46, start: 6, target: 2, title: '刀盾兵 · 完整挥砍' },
]
// Existing close-up measurements have fixed v21 impact ticks. New chapters opt
// into the current match rules and derive their own marker from that match.
export function duel(c, ruleset = 0) {
  const attack = { name: '演示', rules: [{ group: '*', mode: 'attack' }] }
  const b = init(
    53,
    attack,
    attack,
    Array.from({ length: 5 }, (_, i) => +(i === c.k)),
    Array.from({ length: 5 }, (_, i) => +(i === (c.target ?? 0))),
    false,
    false,
    true,
    true,
    false,
    ruleset,
  )
  const u = b.units[0],
    v = b.units.find((u) => u.team)
  u.x = -c.start
  u.z = 0
  v.x = 0
  return b
}
export function advance(b, t) {
  while (!b.result && b.tick < Math.ceil(t)) step(b)
  return b
}
