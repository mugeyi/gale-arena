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
    for (const line of list) {
      const [op, a, b, c] = line
      if (op === 'set') references(b, isVariable, reads)
      else if (op === 'put') {
        references(b, isVariable, reads)
        references(c, isVariable, reads)
      } else if (op === 'order' || op === 'prefer') references(a, isVariable, reads)
      else if (op === 'orders') for (const e of line.slice(1)) references(e, isVariable, reads)
      else if (op === 'publish') references(b, isVariable, reads)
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

// A disjoint breakdown of the charged cost, not the sum of every possible
// 50-by-50 score. Column capacities are already applied in bill.items.
export function costs(bill) {
  const groups = {
    shared: Object.values(bill.shared).reduce((s, n) => s + n, 0),
    team: 0,
    unit: 0,
    coordination: 0,
    rules: 0,
    targeting: 0,
  }
  for (const row of bill.items) {
    const key =
      row.perActor !== undefined
        ? 'targeting'
        : /^(program|planner\.team)\[/.test(row.path)
          ? 'team'
          : /^(unitProgram|planner\.unit)\[/.test(row.path)
            ? 'unit'
            : row.path.startsWith('planner.')
              ? 'coordination'
              : 'rules'
    groups[key] += row.cost
  }
  const hotspots = [...bill.items].sort((a, b) => b.cost - a.cost).slice(0, 8)
  return { groups, hotspots }
}

export async function diagnose(plan) {
  let official
  try {
    official = await inspectPlan(plan)
  } catch (err) {
    return {
      accepted: false,
      error: explainName(plan, err.message),
      ...err.bill,
      ...(err.bill ? { costs: costs(err.bill) } : {}),
    }
  }
  const bill = meterProgram(plan)
  const { info: memory } = lifetime(plan, isRegister)
  return {
    accepted: true,
    ...official,
    ...bill,
    costs: costs(bill),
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
    warnings: advisories(plan),
    shadowing: bill.planner?.dispatch ? 'dynamic-order' : 'static',
    shadowed: bill.planner?.dispatch ? [] : shadowed(plan.rules),
  }
}

// Visit statement blocks only, in the same order as planner.weigh. Never
// reinterpret expression arguments as declarations on malformed input.
export function walk(block, path, visit, depth = 0) {
  if (!Array.isArray(block) || depth > 16) return
  block.forEach((row, i) => {
    if (!Array.isArray(row)) return
    const at = path + '[' + i + ']'
    visit(row, at)
    if (row[0] === 'if') walk(row[2], at + '[2]', visit, depth + 1)
    if (['if', 'for', 'each'].includes(row[0])) walk(row[3], at + '[3]', visit, depth + 1)
  })
}

export function explainName(plan, message) {
  const match = /^(planner\.(team|unit)(?:\[\d+\])+) · 不支持的表达式或观测字段 · (@[^.\s]+)$/.exec(
    message,
  )
  if (!match) return message
  const [, use, part, name] = match
  let after = false,
    later
  const names = new Set()
  for (const section of part === 'team' ? ['team'] : ['team', 'unit']) {
    walk(plan.planner?.[section], 'planner.' + section, ([op, key], at) => {
      if (use.startsWith(at + '[')) after = true
      if (op !== 'set' || typeof key !== 'string' || !key.startsWith('@')) return
      if (after && key === name) later ??= at
      if (key !== name && key.slice(0, 2) === name.slice(0, 2) && names.size < 3) names.add(key)
    })
  }
  if (later) return message + ' · 先使用后定义，赋值位于 ' + later
  return (
    message +
    ' · 本段不可见或未定义，请检查拼写' +
    (names.size ? '，相近名称 ' + [...names].join('、') : '')
  )
}

export function advisories(plan) {
  const warnings = []
  let dynamic = false
  walk(plan.planner?.unit, 'planner.unit', ([op, n], path) => {
    if (op === 'order' || op === 'orders') dynamic = true
    if (op === 'order' && Number.isInteger(n) && plan.rules[n]?.quota !== undefined)
      warnings.push({
        code: 'single-quota',
        path,
        rule: n,
        hint: '单令落选不自动回退，可使用 orders 候补',
      })
    if (op === 'publish')
      warnings.push({ code: 'next-beat', path, hint: '本拍发布，全军段下一拍可读' })
  })
  for (const path of shadowed(plan.rules))
    warnings.push({
      code: dynamic ? 'possible-shadow' : 'shadow',
      path,
      hint: dynamic ? '自然顺序可能遮蔽，需复核动态选令' : '前置规则已覆盖该兵种',
    })
  if (
    plan.rules.some((r) => JSON.stringify(r.score)?.includes('"it.claims"')) &&
    !plan.rules.some((r) => r.targetLimit !== undefined)
  )
    warnings.push({ code: 'no-registration', hint: '仅显式 targetLimit 登记，本策略没有登记令' })
  return warnings
}
