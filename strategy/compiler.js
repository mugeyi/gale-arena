import { formula, statements } from './syntax.js'
import {
  limits,
  profile,
  planBytes,
  formationFields,
  personalFields,
  isUnitRegister,
} from '../plan-limits.js'
import { inspectPlan } from '../arena.js'
import { expandTactics } from './tactics.js'
import { cacheRules } from './cache.js'
import { positions, locate, describe } from './origins.js'
import { lifetime, explainName, advisories, walk } from './diagnose.js'

const variable = (x) => typeof x === 'string' && x.startsWith('$')
const identifier = (x) => typeof x === 'string' && /^[\p{L}_][\p{L}\p{N}_]{0,63}$/u.test(x)
const object = (x) => x && typeof x === 'object' && !Array.isArray(x)
function check(ok, msg) {
  if (!ok) throw Error(msg)
}
function keys(x, allowed, where) {
  check(
    object(x) && Object.keys(x).every((k) => allowed.includes(k)),
    where + ' 包含未知字段或格式错误',
  )
}
function expressions(rule, fn) {
  for (const k of [
    'quota',
    'priority',
    'if',
    'face',
    'score',
    ...formationFields,
    ...personalFields,
  ])
    if (Object.hasOwn(rule, k)) rule[k] = fn(rule[k])
  if (Array.isArray(rule.at)) rule.at = rule.at.map((e) => fn(e))
}

// Allocate the same slot to names whose live ranges do not overlap.
// On a tie keep source order, so builds are deterministic.
function allocate(plan) {
  const { graph, info } = lifetime(plan, variable)
  check(!info.unwritten.length, '变量没有赋值 · ' + info.unwritten.join(', '))
  const free = new Set(graph.keys()),
    mapping = new Map()
  while (free.size) {
    let chosen, busy
    for (const name of free) {
      const used = new Set(
        [...graph.get(name)].filter((x) => mapping.has(x)).map((x) => mapping.get(x)),
      )
      if (
        !busy ||
        used.size > busy.size ||
        (used.size === busy.size && graph.get(name).size > graph.get(chosen).size)
      ) {
        chosen = name
        busy = used
      }
    }
    let slot = 0
    while (busy.has('m' + slot)) slot++
    check(slot < limits.registers, '无法分配寄存器，请缩短变量使用范围 · ' + chosen)
    mapping.set(chosen, 'm' + slot)
    free.delete(chosen)
  }
  return mapping
}

// Only hoist repeated, global boolean conditions. Register stores round numeric
// values, so moving arbitrary coordinates or scalars could change semantics.
function shareConditions(plan) {
  const groups = new Map()
  const global = (e) => {
    if (Array.isArray(e)) return !['eta', 'member', 'get'].includes(e[0]) && e.every(global)
    if (isUnitRegister(e) || (typeof e === 'string' && e.startsWith('@'))) return false
    return typeof e !== 'string' || !/^(?:me\.|squad\.|near$|prev$)/.test(e)
  }
  for (const r of plan.rules) {
    if (
      !Array.isArray(r.if) ||
      !['<', '>', '=', 'and', 'or', 'not'].includes(r.if[0]) ||
      !global(r.if)
    )
      continue
    const key = JSON.stringify(r.if)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(r)
  }
  const shared = []
  for (const rules of groups.values()) {
    if (rules.length < 2 || plan.program.length >= profile(plan).assignments) continue
    const name = '$#' + shared.length
    plan.program.push([name, rules[0].if])
    for (const rule of rules) rule.if = name
    shared.push({ name, uses: rules.length })
  }
  return shared
}

export async function compile(source, { optimize = true, text } = {}) {
  const context = { locations: new WeakMap(), generated: new WeakSet(), guards: [], branches: {} }
  const tactics = source && Object.hasOwn(source, 'tactics')
  if (tactics) source = expandTactics(source)
  const coords = positions(text)
  const sourceMap = { rules: [], statements: {}, splits: [], first: context.branches }
  keys(
    source,
    [
      'source',
      'name',
      'program',
      'unitProgram',
      'planner',
      'cache',
      'functions',
      'modules',
      'rules',
    ],
    '源码',
  )
  const advanced = source.source === 'gale-source/2'
  check(
    advanced || (source.source === 'gale-source/1' && !('planner' in source)),
    '算法请用 gale-source/2，普通源码使用 gale-source/1',
  )
  if ('cache' in source)
    check(advanced && typeof source.cache === 'boolean', 'cache 仅限算法源码且应为布尔值')
  const limits = advanced ? profile({ planner: source.planner ?? {} }) : profile()
  if (advanced && 'planner' in source)
    keys(
      source.planner,
      ['team', 'unit', 'tables', 'coordination', 'capacity', 'feedback'],
      'planner',
    )
  const { functions = {}, modules = {}, program = [], rules } = source
  check(
    object(functions) && object(modules) && Array.isArray(rules) && Array.isArray(program),
    '源码结构错误',
  )
  if ('unitProgram' in source)
    check(
      Array.isArray(source.unitProgram) && source.unitProgram.length <= limits.unitAssignments,
      'unitProgram 格式错误或赋值过多',
    )
  check(program.length <= limits.assignments, 'program 赋值过多')
  for (const [name, fn] of Object.entries(functions)) {
    keys(fn, ['params', 'body'], name)
    check(
      identifier(name) &&
        Array.isArray(fn.params) &&
        fn.params.every(identifier) &&
        new Set(fn.params).size === fn.params.length &&
        Object.hasOwn(fn, 'body'),
      '函数签名错误 · ' + name,
    )
  }
  for (const [name, group] of Object.entries(modules))
    check(identifier(name) && Array.isArray(group), '模块错误 · ' + name)
  const labels = new Map(),
    origins = [],
    flat = []
  // Bound expansion even for empty modules and nested calls that discard arguments.
  let fuel = limits.bytes * 4
  function spend(n = 1) {
    fuel -= n
    check(fuel >= 0, '源码展开过大')
  }
  function include(list, stack) {
    for (const [index, rule] of list.entries()) {
      spend()
      check(object(rule), '规则须为对象')
      if ('use' in rule) {
        keys(rule, ['use'], '模块引用')
        const name = rule.use
        check(identifier(name) && Object.hasOwn(modules, name), '未知模块 · ' + name)
        check(stack.length < 64 && !stack.includes(name), '循环或过深的模块引用 · ' + name)
        include(modules[name], [...stack, name])
        continue
      }
      const path = (stack.length ? 'modules.' + stack.at(-1) : 'rules') + '[' + index + ']'
      const site = { path, ...coords.get(path) }
      const slots = rule.splitSlots
      if ('splitSlots' in rule) {
        check(
          advanced &&
            identifier(rule.label) &&
            ['hold', 'move'].includes(rule.mode) &&
            Array.isArray(rule.at) &&
            Array.isArray(slots) &&
            slots.length > 0 &&
            slots.length <= 50 &&
            slots.every((n) => Number.isInteger(n) && n >= 0 && n < 50) &&
            new Set(slots).size === slots.length,
          'splitSlots 需要命名的 move/hold、at 和非重复槽号 0–49' + describe(site),
        )
        sourceMap.splits.push({
          ...site,
          label: rule.label,
          groups: slots.map((slot, i) => ({ slot, rule: flat.length + i })),
          added: slots.length - 1,
          impact: '逐槽独立分组、配额、队形偏移和行军限速，不能保证抵达',
        })
      }
      for (const slot of slots ?? [undefined]) {
        check(flat.length < limits.rules, '模块展开后规则过多' + describe(site))
        const label = slots ? rule.label + '_' + slot : rule.label
        if ('label' in rule) {
          check(
            identifier(label) && !labels.has(label),
            '规则标签非法或重复 · ' +
              label +
              describe(site) +
              describe(sourceMap.rules[labels.get(label)]),
          )
          labels.set(label, flat.length)
        }
        spend(planBytes(rule))
        const copy = structuredClone(rule)
        delete copy.label
        if (slots) {
          delete copy.splitSlots
          const match = ['=', 'me.slot', slot]
          copy.if = 'if' in copy ? ['and', match, copy.if] : match
        }
        origins.push(path)
        sourceMap.rules.push({ ...site, label, slot })
        flat.push(copy)
      }
    }
  }
  include(rules, [])
  let current
  function expand(e, bindings = new Map(), stack = [], depth = 0) {
    spend(typeof e === 'string' ? e.length + 1 : 1)
    check(depth < 100, '源码表达式展开过深')
    if (advanced && typeof e === 'string' && e.startsWith('=') && e.length > 1)
      e = formula(e.slice(1), functions)
    if (Array.isArray(e)) {
      if (context.locations.has(e)) current = context.locations.get(e)
      const [op, name, ...args] = e
      if (op === 'member' || op === 'signal') {
        // Group names are literals, even if they happen to look like registers.
        spend(planBytes(e))
        return structuredClone(e)
      }
      if (op === 'ref') {
        check(e.length === 2 && labels.has(name), '未找到规则标签 · ' + name + describe(current))
        return labels.get(name)
      }
      if (op === 'call') {
        check(identifier(name) && Object.hasOwn(functions, name), '未知函数 · ' + name)
        const fn = functions[name]
        check(
          fn.params.length === args.length,
          '参数数量错误 · ' + name + ' 需要 ' + fn.params.length + '，收到 ' + args.length,
        )
        check(!stack.includes(name), '禁止递归函数 · ' + name)
        const scoped = new Map(
          fn.params.map((param, i) => ['$' + param, expand(args[i], bindings, stack, depth + 1)]),
        )
        return expand(fn.body, scoped, [...stack, name], depth + 1)
      }
      return e.map((child) => expand(child, bindings, stack, depth + 1))
    }
    if (bindings.has(e)) {
      const val = bindings.get(e)
      spend(planBytes(val))
      return val
    }
    if (variable(e)) check(identifier(e.slice(1)), '变量名错误 · ' + e)
    check(typeof e !== 'string' || !/^m\d+$/.test(e), '源码请使用 $变量名，禁止混用物理寄存器')
    check(typeof e === 'number' || typeof e === 'string', '只能使用数值表达式')
    return e
  }
  const named = program.map((pair, i) => {
    check(
      Array.isArray(pair) && pair.length === 2 && identifier(pair[0]),
      '赋值格式错误 · program[' + i + ']',
    )
    return ['$' + pair[0], expand(pair[1])]
  })
  for (const [i, r] of flat.entries()) {
    try {
      expressions(r, (e) => expand(e))
    } catch (error) {
      throw Error(origins[i] + ' · ' + error.message + describe(sourceMap.rules[i]))
    }
  }
  const plan = { name: source.name, program: named, rules: flat }
  if (source.unitProgram)
    plan.unitProgram = source.unitProgram.map((pair, i) => {
      check(
        Array.isArray(pair) && pair.length === 2 && isUnitRegister(pair[0]),
        '赋值格式错误 · unitProgram[' + i + ']',
      )
      return [pair[0], expand(pair[1])]
    })
  if (advanced) {
    const code = source.planner ?? {}
    plan.planner = {}
    if ('feedback' in code) plan.planner.feedback = code.feedback
    if ('capacity' in code) plan.planner.capacity = code.capacity
    if ('coordination' in code) plan.planner.coordination = structuredClone(code.coordination)
    if ('tables' in code) plan.planner.tables = structuredClone(code.tables)
    for (const part of ['team', 'unit'])
      if (part in code) {
        const lines = statements(code[part], part, functions, context)
        check(Array.isArray(lines), 'planner.' + part + ' 需要语句块')
        walk(lines, 'planner.' + part, (row, path) => {
          const site = { path, ...(context.locations.get(row) ?? coords.get(path)) }
          sourceMap.statements[path] = site
          context.locations.set(row, site)
        })
        current = undefined
        plan.planner[part] = expand(lines)
        if (context.guards.length) {
          check(!Object.hasOwn(functions, 'ref'), 'first 不允许自定义函数遮蔽 ref')
          const spellings = new Map()
          for (const [name, i] of labels) {
            const folded = name.normalize('NFKC').toLowerCase()
            check(
              !spellings.has(folded),
              'first 规则标签易混淆' +
                describe(sourceMap.rules[spellings.get(folded)]) +
                describe(sourceMap.rules[i]),
            )
            spellings.set(folded, i)
          }
          // Only generated set/equality operands may name a latch, even via macros.
          const reserved = new Set(context.guards)
          function checkGuard(original, expanded) {
            if (!Array.isArray(expanded)) return
            expanded.forEach((value, i) => {
              if (reserved.has(value))
                check(
                  i === 1 && context.generated.has(original),
                  'first 临时名冲突 · ' + value + describe(context.locations.get(original)),
                )
              checkGuard(original?.[i], value)
            })
          }
          checkGuard(lines, plan.planner.unit)
          checkGuard(null, [
            plan.planner.team,
            plan.rules.flatMap(Object.values),
            plan.unitProgram,
            plan.program,
          ])
        }
      }
  }
  const shared = optimize ? shareConditions(plan) : []
  try {
    const map = allocate(plan)
    const lower = (e) => (Array.isArray(e) ? e.map(lower) : variable(e) ? map.get(e) : e)
    plan.program = plan.program.map(([dst, e]) => [map.get(dst), lower(e)])
    if (plan.unitProgram) plan.unitProgram = plan.unitProgram.map(([dst, e]) => [dst, lower(e)])
    if (plan.planner)
      for (const part of ['team', 'unit'])
        if (plan.planner[part]) plan.planner[part] = lower(plan.planner[part])
    for (const r of plan.rules) expressions(r, lower)
    if (!plan.program.length) delete plan.program
    const result = optimize && source.cache ? cacheRules(plan, expressions) : { plan }
    const info = await inspectPlan(result.plan)
    return {
      ...result,
      info,
      sourceMap,
      warnings: advisories(result.plan).map((w) => ({
        ...w,
        source: locate(sourceMap, w.path),
        target: sourceMap.rules[w.rule],
      })),
      variables: Object.fromEntries(map),
      labels: Object.fromEntries(labels),
      origins,
      shared,
    }
  } catch (err) {
    // An optional optimization must never make a legal original fail admission.
    if (shared.length) return compile(source, { optimize: false, text })
    err.message = explainName(plan, err.message)
    const index = err.message.match(/rules\[(\d+)\]/)?.[1]
    if (origins[index]) err.message += describe(sourceMap.rules[index])
    err.message += describe(
      locate(sourceMap, err.message.match(/planner\.(?:unit|team)(?:\[\d+\])+/)?.[0]),
    )
    throw err
  }
}
