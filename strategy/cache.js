import { meterProgram } from '../program.js'
import { isUnitRegister, planBytes, profile } from '../plan-limits.js'

// Only bounded roots can survive another store without a rounding change.
// Never lift reads of tables, aliases, or the current candidate/claim count.
function scope(expr) {
  if (!['countIn', 'pace', 'height', 'hypot', 'eta'].includes(expr[0])) return null
  let personal = false
  function pure(node) {
    if (Array.isArray(node)) {
      if (['get', 'member', 'signal', 'sum', 'least', 'most'].includes(node[0])) return false
      if (node[0] === 'eta') personal = true
      return node.every(pure)
    }
    if (typeof node !== 'string') return true
    if (/^(?:@|it\.)/.test(node)) return false
    if (isUnitRegister(node) || /^(?:me\.|squad\.|near$|prev$)/.test(node)) personal = true
    return true
  }
  return pure(expr) ? (personal ? 'unit' : 'team') : null
}

export function cacheRules(original, expressions) {
  // Validate all original scopes before considering moving an expression.
  const before = meterProgram(original).cost
  const plan = structuredClone(original)
  const groups = new Map()
  const used = new Set()
  function reserve(node) {
    if (Array.isArray(node)) node.forEach(reserve)
    else if (typeof node === 'string' && node.startsWith('@')) used.add(node.split('.')[0])
  }
  reserve(plan.planner.team)
  reserve(plan.planner.unit)
  function visit(node, rule) {
    if (!Array.isArray(node)) return node
    const part = scope(node)
    if (part) {
      const key = JSON.stringify(node)
      if (!groups.has(key)) groups.set(key, { part, expr: node, rules: new Set(), uses: 0 })
      const g = groups.get(key)
      g.rules.add(rule)
      g.uses++
      return node
    }
    return node.map((child) => visit(child, rule))
  }
  for (const [i, r] of plan.rules.entries()) expressions(r, (e) => visit(e, i))
  const entries = []
  let next = 0
  for (const g of groups.values()) {
    if (g.uses < 2) continue
    do {
      g.name = '@cache' + next++
    } while (used.has(g.name))
    const block = (plan.planner[g.part] ??= [])
    entries.push({
      name: g.name,
      path: 'planner.' + g.part + '[' + block.length + ']',
      op: g.expr[0],
      uses: g.uses,
      rules: [...g.rules],
    })
    block.push(['set', g.name, g.expr])
  }
  function substitute(node) {
    if (!Array.isArray(node)) return node
    if (scope(node)) return groups.get(JSON.stringify(node)).name ?? node
    return node.map(substitute)
  }
  for (const r of plan.rules) expressions(r, substitute)
  const after = meterProgram(plan).cost
  if (after >= before || planBytes(plan) > profile(plan).bytes)
    return { plan: original, cache: { before, after: before, saved: 0, entries: [] } }
  return { plan, cache: { before, after, saved: before - after, entries } }
}
