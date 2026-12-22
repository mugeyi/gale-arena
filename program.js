import { prepareLoop, countInRoster } from './numeric-loop.js'
import { declarations, weigh, readable, lookup, math } from './planner.js'
import {
  profile,
  previous,
  isRegister,
  planBytes,
  isTag,
  isUnitRegister,
  formationFields,
  personalFields,
} from './plan-limits.js'
import { ground, uphill } from './terrain.js'
import { shieldLine, survey, localNames, travelTime } from './local.js'
// Numeric expression interpreter. Static worst-case metering, no host calls or arbitrary property access.
export const budget = profile().budget
const ops = new Map(
  Object.entries({
    '+': (a, b) => a + b,
    '-': (a, b) => a - b,
    '*': (a, b) => a * b,
    '/': (a, b) => (b === 0 ? 0 : a / b),
    '<': (a, b) => +(a < b),
    '>': (a, b) => +(a > b),
    '=': (a, b) => +(a === b),
    and: (a, b) => +(!!a && !!b),
    or: (a, b) => +(!!a || !!b),
    not: (a) => +!a,
    min: (a, b) => Math.min(a, b),
    max: (a, b) => Math.max(a, b),
    abs: (a) => Math.abs(a),
    hypot: (x, z) => Math.sqrt(x * x + z * z),
    if: (p, a, b) => (p ? a : b),
  }),
)
const unit = 'x z hp vx vz face role index speed actual braced'.split(' ')
const feedback = 'size cohesion blocked arrived engaged cx cz width'.split(' ')
const fields = new Set([
  'slopes',
  'time',
  'danger',
  'own',
  'foes',
  'lord.x',
  'lord.z',
  'lord.hp',
  'enemy.x',
  'enemy.z',
  'enemy.hp',
])
const folds = ['sum', 'least', 'most']
const arities = new Map([
  ...[...ops, ...math].map(([name, fn]) => [name, fn.length]),
  ...folds.map((name) => [name, 2]),
  ['member', 1],
  ['get', 2],
  ['signal', 2],
  ['height', 2],
  ['pace', 4],
  ['eta', 3],
  ['countIn', 4],
])
export const bounded = (x) => Math.round(Math.max(-1e6, Math.min(1e6, x)) * 1e5) / 1e5 || 0
// One traversal supplies both the official admission decision and the author's bill.
// The v5 sum is retained for verifying existing V2 tournaments and identifying v11 inputs.
export function meterProgram(p, current = true, archery = current, horses = archery) {
  const limits = profile(p),
    budget = limits.budget
  const model = p.planner === undefined ? null : declarations(p.planner)
  let phase = 'program'
  const items = [],
    scores = []
  let cost = 0,
    wall = false,
    local = false,
    tactical = !!model,
    depthMax = 0,
    highest = -1
  const remember = (name) => {
    highest = Math.max(highest, Number(name.slice(1)))
  }
  function check(e, scale, self = false, item = false, depth = 0) {
    cost += scale
    if (depth > limits.depth) throw Error('表达式嵌套超过 ' + limits.depth + ' 层')
    depthMax = Math.max(depthMax, depth)
    if (typeof e === 'number' && Math.abs(e) <= 1e6) return
    if (typeof e === 'string') {
      if (['wall.x', 'wall.z', 'wall.size', 'wall.width', 'wall.ahead'].includes(e)) {
        wall = true
        return
      }
      if (
        ['alert.x', 'alert.z', 'alert.deficit'].includes(e) ||
        (self && localNames.some((k) => e === 'me.' + k))
      ) {
        local = true
        return
      }
      if (
        model &&
        ((self &&
          p.planner.feedback &&
          ['me.lastDamage', 'me.lastHorseDamage', 'me.lastHits'].includes(e)) ||
          (self && e === 'me.slot') ||
          (item && e === 'it.slot') ||
          (e.startsWith('@') && readable(model, e, self, phase)))
      )
        return
      if (isRegister(e)) return remember(e)
      if ((self && isUnitRegister(e)) || (item === 'score' && e === 'it.claims')) {
        tactical = true
        return
      }
      if (fields.has(e)) return
      if (
        horses &&
        ((self && ['me.rising', 'me.unhorsed', 'me.recover', 'me.horse', 'me.top'].includes(e)) ||
          (item && ['it.rising', 'it.unhorsed'].includes(e)))
      )
        return
      if (
        archery &&
        ((self && ['me.reach', 'me.ready', 'me.lock', 'me.pinned'].includes(e)) ||
          (item && e === 'it.reach'))
      )
        return
      if (current) {
        if (self && ['me.proximity', 'me.pressure', 'me.free', 'me.forward', 'me.wait'].includes(e))
          return
        if (
          ((self && e.startsWith('me.')) || (item && e.startsWith('it.'))) &&
          ['mounted', 'kit', 'switching', 'buckler', 'level'].includes(e.slice(3))
        )
          return
      }
      if (
        self &&
        (e === 'me.wind' ||
          e === 'me.penalty' ||
          e === 'me.transit' ||
          e === 'me.lane' ||
          e === 'me.run' ||
          e === 'near' ||
          e === 'prev' ||
          unit.some((k) => e === 'me.' + k) ||
          feedback.some((k) => e === 'squad.' + k))
      )
        return
      if (item && unit.some((k) => e === 'it.' + k)) return
    }
    if (Array.isArray(e)) {
      let [op, ...args] = e
      if (model && op === 'get' && args.length === 2 && model.tables.has(args[0]))
        return check(args[1], scale, self, item, depth + 1)
      if (model && math.has(op) && math.get(op).length === args.length) {
        for (const a of args) check(a, scale, self, item, depth + 1)
        return
      }
      if (op === 'member' && self && args.length === 1 && (args[0] === '' || isTag(args[0]))) {
        tactical = true
        return
      }
      if (
        op === 'signal' &&
        args.length === 2 &&
        isTag(args[0]) &&
        (['size', 'cx', 'cz', 'hp'].includes(args[1]) || isUnitRegister(args[1]))
      ) {
        tactical = true
        return
      }
      if (
        op === 'countIn' &&
        !item &&
        args.length === 4 &&
        ['allies', 'enemies'].includes(args[0])
      ) {
        tactical = true
        cost += scale * 50
        for (const a of args.slice(1)) check(a, scale, self, false, depth + 1)
        return
      }
      if ((op === 'height' && args.length === 2) || (op === 'pace' && args.length === 4)) {
        cost += scale * (op === 'height' ? 12 : 32)
        for (const a of args) check(a, scale, self, item, depth + 1)
        return
      }
      if (op === 'eta' && self && args.length === 3) {
        cost += scale * 10
        for (const a of args) check(a, scale, self, item, depth + 1)
        return
      }
      if (
        folds.includes(op) &&
        args.length === 2 &&
        ['allies', 'enemies'].includes(args[0]) &&
        !item
      )
        return check(args[1], scale * 50, self, true, depth + 1)
      if (ops.has(op) && ops.get(op).length === args.length) {
        for (let a of args) check(a, scale, self, item, depth + 1)
        return
      }
      // Report details only after the admission logic has rejected this node.
      const count = arities.get(op)
      if (count !== undefined && count !== args.length)
        throw Error('不支持的表达式 · ' + op + ' 需要 ' + count + ' 个参数，收到 ' + args.length)
      if (item === 'score' && (op === 'countIn' || folds.includes(op)))
        throw Error('不支持在候选表达式中嵌套 ' + op + '，可在 planner.team 预计算后查表')
      if (op === 'get' && model && typeof args[0] === 'string')
        throw Error('未声明的数组 · ' + args[0])
    }
    throw Error('不支持的表达式或观测字段' + (typeof e === 'string' ? ' · ' + e : ''))
  }
  function statementCost(expr, path, self) {
    cost = 0
    try {
      check(expr, 1, self)
    } catch (err) {
      throw Error(path + ' · ' + err.message)
    }
    return cost
  }
  function field(path, expr, scale, self, rule) {
    cost = 0
    try {
      check(expr, scale, self, rule ? 'score' : false)
    } catch (err) {
      throw Error(path + ' · ' + err.message)
    }
    const row = { path, cost }
    items.push(row)
    if (rule) {
      // Each actor gets at most one winning rule. A preferred target type can
      // fall back to all enemies, so keep 50 targets even on a narrow filter.
      const cap =
        typeof rule.quota === 'number' ? Math.max(0, Math.min(50, Math.floor(rule.quota))) : 50
      const lordOnly =
        rule.group === 'lord' ||
        (Array.isArray(rule.group) && rule.group.every((g) => g === 'lord'))
      row.capacity = lordOnly ? Math.min(1, cap) : cap
      // Per-candidate reservation checks belong to the same 50 winning
      // actors as scoring. Do not allocate a second team to each rule.
      if ('targetLimit' in rule) {
        row.reservation = 50
        if ('score' in rule) cost++
      }
      row.perActor = cost * 50
      scores.push(row)
    }
  }
  if (p.program !== undefined) {
    if (!Array.isArray(p.program) || p.program.length > limits.assignments)
      throw Error('program 最多 ' + limits.assignments + ' 次赋值')
    for (const [i, a] of p.program.entries()) {
      if (!Array.isArray(a) || a.length !== 2 || !isRegister(a[0]))
        throw Error('program[' + i + '] 仅允许写 m0 至 m' + (limits.registers - 1))
      remember(a[0])
      field('program[' + i + '][1]', a[1], 1, false)
    }
  }
  phase = 'team'
  if (model) weigh(p.planner, phase, model, statementCost, items, p.rules.length)
  phase = 'unitProgram'
  if (p.unitProgram !== undefined) {
    tactical = true
    if (
      !Array.isArray(p.unitProgram) ||
      p.unitProgram.length < 1 ||
      p.unitProgram.length > limits.unitAssignments
    )
      throw Error('unitProgram 需要 1 至 ' + limits.unitAssignments + ' 次赋值')
    for (const [i, a] of p.unitProgram.entries()) {
      if (!Array.isArray(a) || a.length !== 2 || !isUnitRegister(a[0]))
        throw Error('unitProgram[' + i + '] 仅允许写 u0 至 u15')
      field('unitProgram[' + i + '][1]', a[1], 50, true)
    }
  }
  phase = 'unit'
  if (model) weigh(p.planner, phase, model, statementCost, items, p.rules.length)
  if (model?.coordinated) {
    // One zero-fill and one commit per channel. One preference comparison
    // per possible actor/target pair, independent of the number of rules.
    if (model.channels.size)
      items.push({ path: 'planner.coordination', cost: 100 * model.channels.size })
    if (model.preference) items.push({ path: 'planner.prefer', cost: 50 * 50 })
  }
  phase = 'rules'
  for (const [i, r] of p.rules.entries()) {
    const prefix = 'rules[' + i + '].'
    for (const k of ['member', 'assign'])
      if (k in r) {
        if (r[k] !== '' && !isTag(r[k])) throw Error(prefix + k + ' 需要编组名或空串')
        tactical = true
        items.push({ path: prefix + k, cost: 50 })
      }
    for (const k of [...formationFields, ...personalFields]) {
      if (!(k in r) || (typeof r[k] === 'number' && k !== 'targetLimit')) continue
      tactical = true
      const shared = formationFields.includes(k)
      field(prefix + k, r[k], shared ? 1 : 50, !shared)
    }
    if ('targetLimit' in r && !('score' in r)) field(prefix + 'claims', 1, 1, true, r)
    if ('quota' in r) field(prefix + 'quota', r.quota, 1, false)
    if ('priority' in r) {
      if (!('quota' in r)) throw Error('priority 需要 quota')
      field(prefix + 'priority', r.priority, 50, true)
    }
    if ('if' in r) field(prefix + 'if', r.if, 50, true)
    if ('score' in r) field(prefix + 'score', r.score, 1, true, r)
    if ('face' in r) field(prefix + 'face', r.face, 50, true)
    if (r.at) for (const [j, e] of r.at.entries()) field(prefix + 'at[' + j + ']', e, 50, true)
  }
  // Fill 50 slots from the most expensive rule first, never discounting
  // repeated candidate tests (if/priority) or either arm of a conditional.
  let slots = 50
  for (const row of scores.sort((a, b) => b.perActor - a.perActor)) {
    row.charged = Math.min(row.capacity, slots)
    slots -= row.charged
    row.cost = row.perActor * row.charged
  }
  const shared = { wall: wall ? 3000 : 0, survey: local ? 5000 : 0 }
  if (tactical) shared.signals = 50 * (limits.unitRegisters + 6)
  let total = shared.wall + shared.survey + (shared.signals ?? 0),
    v5Cost = total,
    firstOver
  for (const row of items) {
    total += row.cost
    v5Cost += row.perActor === undefined ? row.cost : row.perActor * 50
    if (total > budget) firstOver ??= row.path
  }
  const v5 =
    !tactical &&
    v5Cost <= previous.budget &&
    highest < previous.registers &&
    depthMax <= previous.depth &&
    p.rules.length <= previous.rules &&
    (p.program?.length ?? 0) <= previous.assignments &&
    planBytes(p) <= previous.bytes
  const planner = model
    ? {
        ...(p.planner.feedback ? { feedback: true } : {}),
        ...(p.planner.capacity ? { capacity: p.planner.capacity } : {}),
        cells: model.cells,
        team: [...model.team],
        unit: [...model.unit],
        writes: [...model.writes],
        dispatch: model.dispatch,
        ...(model.coordinated ? { coordination: [...model.channels] } : {}),
      }
    : undefined
  return {
    cost: total,
    budget,
    shared,
    items,
    firstOver,
    tactical,
    planner,
    v5,
    v5Cost,
    depth: depthMax,
  }
}
export function verifyProgram(p, current = true, archery = current, horses = archery) {
  const bill = meterProgram(p, current, archery, horses)
  if (bill.cost > bill.budget) {
    const error = Error(
      '策略超过每轮表达式指令预算 ' + bill.cost + ' / ' + bill.budget + ' · ' + bill.firstOver,
    )
    error.bill = bill
    throw error
  }
  return bill.cost
}
export function value(e, ctx) {
  if (typeof e === 'number') return e
  if (typeof e === 'string') {
    if (e.startsWith('@')) return lookup(ctx.vm, e)
    if (isRegister(e)) return ctx.memory[+e.slice(1)]
    if (isUnitRegister(e)) return ctx.personal.memory[+e.slice(1)]
    if (e === 'it.claims') return ctx.claims.get(ctx.it.id) ?? 0
    let [k, f] = e.split('.')
    if (k === 'wall') return (ctx.wall ??= shieldLine(ctx.enemies))[f]
    if (k === 'alert' || (k === 'me' && localNames.includes(f))) {
      ctx.survey ??= survey(ctx.allies, ctx.enemies)
      return k === 'alert' ? ctx.survey.alert[f] : ctx.survey.byId.get(ctx.me.id)[f]
    }
    return f ? (ctx[k]?.[f] ?? 0) : ctx[k]
  }
  const [op, a, b, c] = e
  if (op === 'get') {
    const table = ctx.vm.tables.get(a),
      index = Math.floor(bounded(value(b, ctx)))
    if (ctx.vm.log && (index < 0 || index >= table.length)) {
      const log = ctx.vm.log
      log.invalidReads++
      if (log.bounds.length < 16) log.bounds.push({ op, table: a, index, length: table.length })
    }
    return table[index] ?? 0
  }
  if (ctx.vm && math.has(op))
    return bounded(
      math.get(op)(
        value(a, ctx),
        b === undefined ? 0 : value(b, ctx),
        c === undefined ? 0 : value(c, ctx),
      ),
    )
  if (op === 'member') return +(ctx.personal.tag === a)
  if (op === 'signal') return bounded(ctx.signals.get(a)?.[b] ?? 0)
  if (op === 'countIn') {
    const x = value(b, ctx),
      z = value(c, ctx),
      radius = value(e[4], ctx)
    return countInRoster(ctx[a], x, z, radius)
  }
  if (op === 'height') return bounded(ground(value(a, ctx), value(b, ctx)))
  if (op === 'pace')
    return ctx.slopes
      ? bounded(uphill(value(a, ctx), value(b, ctx), value(c, ctx), value(e[4], ctx)))
      : 1
  if (op === 'eta') return bounded(travelTime(ctx.me, value(a, ctx), value(b, ctx), value(c, ctx)))
  if (folds.includes(op)) {
    let old = ctx.it,
      x = op === 'sum' ? 0 : op === 'least' ? 1e6 : -1e6
    for (const u of ctx[a]) {
      ctx.it = u
      const n = value(b, ctx)
      x = op === 'sum' ? x + n : op === 'least' ? Math.min(x, n) : Math.max(x, n)
    }
    ctx.it = old
    return bounded(x)
  }
  if (op === 'if') return value(value(a, ctx) ? b : c, ctx)
  return bounded(ops.get(op)(value(a, ctx), b === undefined ? 0 : value(b, ctx)))
}
export function numericLoop(line, ctx) {
  return prepareLoop(line, ctx, value, bounded, ops, math)
}

export function execute(plan, ctx) {
  for (let [name, expr] of plan.program || [])
    ctx.memory[+name.slice(1)] = bounded(value(expr, ctx))
}

export function executeUnit(plan, ctx) {
  for (const [name, expr] of plan.unitProgram)
    ctx.personal.memory[+name.slice(1)] = bounded(value(expr, ctx))
}
