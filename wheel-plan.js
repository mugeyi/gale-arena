import { limits } from './plan-limits.js'
// An ordinary plan. The experiment uses no engine extension or hidden observation.
// The first four opening orders are untouched. Only mounted lancers receive
// a bounded chain of move orders; the engine still chooses their equipment.
import { plans, validate } from './orders.js'
import { verifyProgram } from './program.js'
const and = (...xs) => xs.reduce((left, right) => ['and', left, right])
const wing = (n) => ['if', ['<', 'me.z', 0], -n, n]
export const destinations = {
  rear: [-28, wing(22)],
  outer: ['me.x', wing(40)],
  slant: [-18, wing(36)],
}
const labels = { rear: '双翼·后撤', outer: '双翼·外移', slant: '双翼·斜退' }
export function peel(route) {
  if (route === 'base') return plans[1]
  const at = destinations[route]
  if (!Object.hasOwn(destinations, route)) throw Error('未知的移动路线')
  const p = structuredClone(plans[1])
  p.name = labels[route]
  const entry = 4
  const duration = 8
  const gate = and(
    ['>', 'prev', entry + duration - 1],
    ['>', 'danger', 10],
    ['>', 'foes', 17],
    ['<', 'near', 3],
    ['<', 'me.forward', 1.8],
    ['=', 'me.wind', 0],
    ['>', 'me.ready', 10],
  )
  const rules = Array.from({ length: duration }, (_, i) => ({
    group: 'lance',
    mobility: 'mounted',
    mode: 'move',
    at,
    cols: 7,
    gap: 2,
    if: i === 0 ? gate : and(['=', 'prev', entry + i - 1], ['<', 'near', 13], ['>', 'danger', 8]),
  }))
  p.rules.splice(entry, 0, ...rules)
  validate(p)
  verifyProgram(p)
  if (new TextEncoder().encode(JSON.stringify(p)).length > limits.bytes) throw Error('策略文件超出预算')
  return p
}
