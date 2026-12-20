import { inspectPlan } from '../arena.js'
import { isRegister, isUnitRegister, planBytes } from '../plan-limits.js'
import { roles } from '../orders.js'
import { meterProgram } from '../program.js'

export function references(expr, isVariable, set = new Set()) {
  if (Array.isArray(expr) && expr[0] === 'get') return references(expr[2], isVariable, set)
  if (Array.isArray(expr) && expr[0] === 'member') return set
  if (Array.isArray(expr) && expr[0] === 'signal') {
    if (isVariable(expr[2])) set.add(expr[2])
    return set
  }
  if (Array.isArray(expr)) for (const x of expr) references(x, isVariable, set)
  else if (isVariable(expr)) set.add(expr)
  return set
}

// Live values at the end of a beat include every read in a rule plus values
// read before being overwritten on the next beat. A store conflicts with every
// value still live after it, even if the stored result is never used.
export function lifetime({ program = [], unitProgram = [], planner, rules }, isVariable) {
  const graph = new Map(),
    incoming = new Set(),
    reads = new Set()
  const writes = program.map(([dst, expr]) => {
    const used = references(expr, isVariable)
    for (const name of used) if (!graph.has(name)) incoming.add(name)
    if (!graph.has(dst)) graph.set(dst, new Set())
    return [dst, used]
  })
  for (const [, expr] of unitProgram) references(expr, isVariable, reads)
  function block(list) {
    for (const [op, a, b, c] of list) {
      if (op === 'set') references(b, isVariable, reads)
      else if (op === 'put') {
        references(b, isVariable, reads)
        references(c, isVariable, reads)
      } else if (op === 'order') references(a, isVariable, reads)
      else if (op === 'if') {
        references(a, isVariable, reads)
        block(b)
        if (c) block(c)
      } else if (op === 'each' || op === 'for') block(c)
    }
  }
  if (planner) {
    block(planner.team ?? [])
    block(planner.unit ?? [])
  }
  for (const r of rules)
    for (const [key, value] of Object.entries(r))
      if (key !== 'member' && key !== 'assign') references(value, isVariable, reads)
  const written = [...graph.keys()]
  const unwritten = [...new Set([...incoming, ...reads])].filter((r) => !graph.has(r))
  const carry = [...incoming].filter((r) => graph.has(r))
  const live = new Set([...reads, ...carry].filter((r) => graph.has(r)))
  let peak = live.size
  for (const [dst, used] of writes.reverse()) {
    for (const name of live)
      if (name !== dst) {
        graph.get(dst).add(name)
        graph.get(name).add(dst)
      }
    live.delete(dst)
    for (const name of used) if (graph.has(name)) live.add(name)
    peak = Math.max(peak, live.size)
  }
  let reuse
  for (const a of written) {
    const b = written.find((b) => b !== a && !graph.get(a).has(b))
    if (b) {
      reuse = [a, b]
      break
    }
  }
  return { graph, info: { written, carry, peak, unwritten, reuse } }
}

// Unconditional assignments consume all surviving members of a role. Do not
// try to prove implications between conditions, priorities or time windows.
function shadowed(rules) {
  const covered = new Set(),
    paths = []
  for (const [i, rule] of rules.entries()) {
    const groups = rule.group === '*' ? roles : [rule.group].flat()
    if (groups.every((g) => covered.has(g))) paths.push('rules[' + i + ']')
    if (
      !['member', 'mobility', 'slice', 'after', 'until', 'when', 'if', 'quota'].some(
        (k) => k in rule,
      )
    )
      for (const g of groups) covered.add(g)
  }
  return paths
}

export async function diagnose(plan) {
  let official
  try {
    official = await inspectPlan(plan)
  } catch (err) {
    return { accepted: false, error: err.message, ...err.bill }
  }
  const bill = meterProgram(plan)
  const { info: memory } = lifetime(plan, isRegister)
  return {
    accepted: true,
    ...official,
    ...bill,
    remaining: bill.budget - bill.cost,
    compactBytes: planBytes(plan),
    rules: plan.rules.length,
    assignments: plan.program?.length ?? 0,
    memory,
    ...(bill.tactical
      ? {
          unitAssignments: plan.unitProgram?.length ?? 0,
          unitMemory: lifetime(
            {
              program: [
                ...(plan.unitProgram ?? []),
                ...(bill.planner?.writes ?? []).map((name) => [name, 0]),
              ],
              unitProgram: plan.program,
              planner: plan.planner,
              rules: plan.rules,
            },
            isUnitRegister,
          ).info,
        }
      : {}),
    shadowing: bill.planner?.dispatch ? 'dynamic-order' : 'static',
    shadowed: bill.planner?.dispatch ? [] : shadowed(plan.rules),
  }
}
