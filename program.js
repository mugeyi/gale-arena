import { ground, uphill } from './terrain.js'
import { shieldLine, survey, localNames, travelTime } from './local.js'
// Numeric expression interpreter. Static worst-case metering, no host calls or arbitrary property access.
export const budget = 65536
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
const register = /^m(?:[0-9]|1[0-5])$/
const folds = ['sum', 'least', 'most']
const bounded = (x) => Math.round(Math.max(-1e6, Math.min(1e6, x)) * 1e5) / 1e5 || 0
export function verifyProgram(p, current = true, archery = current, horses = archery, load = false) {
  let personal = false
  let cost = 0,
    wall = false,
    local = false
  function check(e, scale, self = false, item = false, depth = 0) {
    cost += scale
    if (cost > budget) throw Error('策略超过每轮 65536 条表达式指令预算')
    if (depth > 14) throw Error('表达式嵌套超过 14 层')
    if (typeof e === 'number' && Math.abs(e) <= 1e6) return
    if (typeof e === 'string') {
      if (['wall.x', 'wall.z', 'wall.size', 'wall.width', 'wall.ahead'].includes(e)) {
        if (!wall) cost += 3000
        wall = true
        if (cost > budget) throw Error('策略超过每轮 65536 条表达式指令预算')
        return
      }
      if (
        ['alert.x', 'alert.z', 'alert.deficit'].includes(e) ||
        (self && localNames.some((k) => e === 'me.' + k))
      ) {
        if (!local) cost += 5000
        local = true
        if (cost > budget) throw Error('策略超过每轮 65536 条表达式指令预算')
        return
      }
      if (load && personal && self && !item && ['me.mountLoad', 'me.quietTicks'].includes(e)) return
      if (fields.has(e) || register.test(e)) return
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
      if ((op === 'height' && args.length === 2) || (op === 'pace' && args.length === 4)) {
        cost += scale * (op === 'height' ? 12 : 32)
        if (cost > budget) throw Error('策略超过每轮 65536 条表达式指令预算')
        for (const a of args) check(a, scale, self, item, depth + 1)
        return
      }
      if (op === 'eta' && self && args.length === 3) {
        cost += scale * 10
        for (const a of args) check(a, scale, self, item, depth + 1)
        return
      }
      if (folds.includes(op) && args.length === 2 && ['allies', 'enemies'].includes(args[0]) && !item)
        return check(args[1], scale * 50, self, true, depth + 1)
      if (ops.has(op) && ops.get(op).length === args.length) {
        for (let a of args) check(a, scale, self, item, depth + 1)
        return
      }
    }
    throw Error('不支持的表达式或观测字段')
  }
  if (p.program !== undefined) {
    if (!Array.isArray(p.program) || p.program.length > 32) throw Error('program 最多 32 次赋值')
    for (let a of p.program) {
      if (!Array.isArray(a) || a.length !== 2 || typeof a[0] !== 'string' || !register.test(a[0]))
        throw Error('仅允许写 m0 至 m15')
      check(a[1], 1)
    }
  }
  for (let r of p.rules) {
    if ('quota' in r) check(r.quota, 1)
    personal = true
    if ('priority' in r) {
      if (!('quota' in r)) throw Error('priority 需要 quota')
      check(r.priority, 50, true)
    }
    if ('if' in r) check(r.if, 50, true)
    personal = false
    if ('score' in r) check(r.score, 2500, true, true)
    if ('face' in r) check(r.face, 50, true)
    if (r.at) for (let e of r.at) check(e, 50, true)
  }
  return cost
}
export function value(e, ctx) {
  if (typeof e === 'number') return e
  if (typeof e === 'string') {
    if (register.test(e)) return ctx.memory[+e.slice(1)]
    let [k, f] = e.split('.')
    if (k === 'wall') return (ctx.wall ??= shieldLine(ctx.enemies))[f]
    if (k === 'alert' || (k === 'me' && localNames.includes(f))) {
      ctx.survey ??= survey(ctx.allies, ctx.enemies)
      return k === 'alert' ? ctx.survey.alert[f] : ctx.survey.byId.get(ctx.me.id)[f]
    }
    return f ? (ctx[k]?.[f] ?? 0) : ctx[k]
  }
  const [op, a, b, c] = e
  if (op === 'height') return bounded(ground(value(a, ctx), value(b, ctx)))
  if (op === 'pace')
    return ctx.slopes ? bounded(uphill(value(a, ctx), value(b, ctx), value(c, ctx), value(e[4], ctx))) : 1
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
export function execute(plan, ctx) {
  for (let [name, expr] of plan.program || []) ctx.memory[+name.slice(1)] = bounded(value(expr, ctx))
}
