// Optional authoring aid for gale-plan/5. Only inspectPlan decides admission.
import { readFileSync, statSync } from 'node:fs'
import { api, inspectPlan, parsePlan } from '../arena.js'
import { budget } from '../program.js'
import { localNames } from '../local.js'
import { roles } from '../orders.js'

const slots = /^m(?:[0-9]|1[0-5])$/
const local = new Set(localNames.map((s) => 'me.' + s))

// The right-hand side reads the old value before the left-hand side overwrites it.
// At the end of a turn we need both the rule inputs and next turn's incoming values.
function memory(writes, ruleReads) {
  const written = new Set(),
    incoming = new Set()
  for (const [dst, reads] of writes) {
    for (const r of reads) if (!written.has(r)) incoming.add(r)
    written.add(dst)
  }
  const unwritten = [...new Set([...incoming, ...ruleReads])].filter((r) => !written.has(r))
  const carry = [...incoming].filter((r) => written.has(r))
  const live = new Set([...ruleReads, ...carry].filter((r) => written.has(r)))
  const pairs = new Set()
  let peak = live.size
  for (const [dst, reads] of writes.toReversed()) {
    for (const r of live) pairs.add([dst, r].sort().join('/'))
    live.delete(dst)
    for (const r of reads) if (written.has(r)) live.add(r)
    peak = Math.max(peak, live.size)
  }
  // Suggest only one pair. Several simultaneous merges may conflict.
  let reuse
  for (const a of written)
    for (const b of written) if (!reuse && a < b && !pairs.has(a + '/' + b)) reuse = [a, b]
  return { written: [...written], carry, peak, unwritten, reuse }
}

// Unconditional assignments consume all surviving members of a role. Do not
// try to prove implications between conditions, priorities or time windows.
function shadowed(rules) {
  const covered = new Set(),
    paths = []
  for (const [i, rule] of rules.entries()) {
    const groups = rule.group === '*' ? roles : [rule.group].flat()
    if (groups.every((g) => covered.has(g))) paths.push('rules[' + i + ']')
    if (!['mobility', 'slice', 'after', 'until', 'when', 'if', 'quota'].some((k) => k in rule))
      for (const g of groups) covered.add(g)
  }
  return paths
}

// Keep the cost attribution separate from the official validator so an author
// can still see the full estimate after the first overflow. Check parity below.
function breakdown(plan) {
  const items = [],
    writes = [],
    ruleReads = new Set()
  let total = 0,
    wall = 0,
    survey = 0,
    firstOver
  function charge(path, expr, scale, reads) {
    let cost = 0
    function walk(e, weight, depth) {
      if (depth > 14) throw Error('表达式深度超限，无法分解成本')
      cost += weight
      if (typeof e === 'string') {
        if (slots.test(e)) reads.add(e)
        if (e.startsWith('wall.')) wall = 3000
        if (e.startsWith('alert.') || local.has(e)) survey = 5000
      }
      if (!Array.isArray(e)) return
      const [op, ...args] = e
      if (['sum', 'least', 'most'].includes(op)) return walk(args[1], weight * 50, depth + 1)
      if (op === 'height') cost += weight * 12
      if (op === 'pace') cost += weight * 32
      if (op === 'eta') cost += weight * 10
      for (const child of args) walk(child, weight, depth + 1)
    }
    walk(expr, scale, 0)
    items.push({ path, cost })
    total += cost
    if (total + wall + survey > budget) firstOver ??= path
  }
  for (const [i, [dst, expr]] of (plan.program ?? []).entries()) {
    const reads = new Set()
    charge('program[' + i + '][1]', expr, 1, reads)
    writes.push([dst, reads])
  }
  for (const [i, rule] of plan.rules.entries()) {
    const prefix = 'rules[' + i + '].'
    for (const key of ['quota', 'priority', 'if', 'score', 'face']) {
      if (key in rule)
        charge(
          prefix + key,
          rule[key],
          key === 'score' ? 2500 : key === 'quota' ? 1 : 50,
          ruleReads,
        )
    }
    rule.at?.forEach((e, j) => charge(prefix + 'at[' + j + ']', e, 50, ruleReads))
  }
  return {
    total: total + wall + survey,
    firstOver,
    shared: { wall, survey },
    memory: memory(writes, ruleReads),
    items,
  }
}

export async function diagnose(plan) {
  let official
  try {
    official = await inspectPlan(plan)
  } catch (error) {
    const failure = { accepted: false, error: error.message }
    if (api === 'gale-plan/5' && error.message.includes('表达式指令预算')) {
      try {
        const { total, firstOver, shared, items } = breakdown(plan)
        return { ...failure, budget, estimatedCost: total, firstOver, shared, items }
      } catch {
        // A later expression may be malformed. Preserve the official rejection.
      }
    }
    return failure
  }
  const { total, ...details } = breakdown(plan)
  if (api !== 'gale-plan/5' || total !== official.cost)
    throw Error('诊断与官方计费不一致，请使用 cup.js check')
  return {
    accepted: true,
    ...official,
    remaining: budget - total,
    rules: plan.rules.length,
    assignments: plan.program?.length ?? 0,
    shadowed: shadowed(plan.rules),
    ...details,
  }
}

if (import.meta.main) {
  const files = process.argv.slice(2)
  if (!files.length) {
    console.error('用法  node strategy-audit/inspect.mjs formation.json rotation.json')
    process.exitCode = 1
  }
  for (const file of files) {
    try {
      if (statSync(file).size > 32768) throw Error('策略文件超过 32 KB')
      const bytes = readFileSync(file)
      const result = await diagnose(parsePlan(bytes))
      console.log(JSON.stringify({ file, bytes: bytes.length, api, ...result }))
      if (!result.accepted) process.exitCode = 1
    } catch (error) {
      console.log(JSON.stringify({ file, error: error.message }))
      process.exitCode = 1
    }
  }
}
