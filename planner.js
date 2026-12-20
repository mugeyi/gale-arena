// Structured numeric programs. The admission walk checks every path and
// prices the longest arm of each branch and every possible loop iteration.
import { isTag, isUnitRegister, limits } from './plan-limits.js'

export const math = new Map(
  Object.entries({
    '!=': (a, b) => +(a !== b),
    '<=': (a, b) => +(a <= b),
    '>=': (a, b) => +(a >= b),
    '%': (a, b) => (b === 0 ? 0 : a % b),
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    sqrt: (x) => Math.sqrt(Math.max(0, x)),
    clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
  }),
)
const publicFields = new Set(
  (
    'slot x z hp vx vz face role index speed actual braced rising ' +
    'unhorsed reach mounted kit switching buckler level'
  ).split(' '),
)
const localName = (name) => typeof name === 'string' && name.startsWith('@') && isTag(name.slice(1))
const valid = (condition, path, message) => {
  if (!condition) throw Error(path + ' · ' + message)
}
const capacity = (n) => Number.isInteger(n) && n >= 1 && n <= limits.cells

export function declarations(code) {
  valid(
    code &&
      typeof code === 'object' &&
      !Array.isArray(code) &&
      Object.keys(code).every((k) => ['tables', 'team', 'unit'].includes(k)),
    'planner',
    '只允许 tables、team、unit',
  )
  const tables = new Set()
  let cells = 0
  if ('tables' in code) {
    valid(Array.isArray(code.tables), 'planner.tables', '需要数组声明列表')
    for (const [i, pair] of code.tables.entries()) {
      const path = 'planner.tables[' + i + ']'
      valid(
        Array.isArray(pair) && pair.length === 2 && isTag(pair[0]) && !tables.has(pair[0]),
        path,
        '数组名无效或重复',
      )
      const [name, init] = pair
      const length = Array.isArray(init) ? init.length : init
      valid(
        capacity(length) &&
          (!Array.isArray(init) || init.every((x) => Number.isFinite(x) && Math.abs(x) <= 1e6)),
        path,
        '长度或初始值无效',
      )
      cells += length
      valid(cells <= limits.cells, path, '数组合计最多 ' + limits.cells + ' 格')
      tables.add(name)
    }
  }
  return {
    tables,
    cells,
    definitions: new Map(),
    team: new Set(),
    unit: new Set(),
    loops: new Map(),
    writes: new Set(),
    dispatch: false,
  }
}

// No arbitrary member lookup. Loop aliases can only project the same public
// fields as it.* in the original observation language.
export function readable(model, name, self, phase) {
  if (phase === 'program') return false
  const dot = name.indexOf('.')
  if (dot !== -1)
    return model.loops.get(name.slice(0, dot)) === 'each' && publicFields.has(name.slice(dot + 1))
  return (
    model.loops.get(name) === 'for' ||
    model.team.has(name) ||
    (self && phase !== 'unitProgram' && model.unit.has(name))
  )
}

export function weigh(code, part, model, expression, rows, ruleCount) {
  if (!(part in code)) return
  const self = part === 'unit'
  function block(list, path, depth) {
    valid(
      depth <= limits.nesting && Array.isArray(list),
      path,
      '语句块应为数组，最多嵌套 ' + limits.nesting + ' 层',
    )
    let total = 0
    for (const [index, line] of list.entries()) {
      const at = path + '[' + index + ']'
      valid(Array.isArray(line), at, '需要语句')
      const [op, a, b, c] = line
      const expr = (i) => expression(line[i], at + '[' + i + ']', self)
      const size = (n) =>
        valid(
          line.length === n,
          at,
          op + ' 参数数量不符，需要 ' + (n - 1) + '，收到 ' + (line.length - 1),
        )
      const previous = model.definitions.get(a)
      const conflict = previous ? ' · ' + a + ' 首次定义于 ' + previous : ''
      let cost = 1
      if (op === 'set') {
        size(3)
        const personal = self && isUnitRegister(a)
        valid(
          personal || (localName(a) && !model.loops.has(a) && !(self && model.team.has(a))),
          at,
          '只能写本段局部变量或本人 u 寄存器' + conflict,
        )
        if (personal) model.writes.add(a)
        else {
          model[part].add(a)
          if (!previous) model.definitions.set(a, at)
        }
        cost += expr(2)
      } else if (op === 'put') {
        size(4)
        valid(!self && model.tables.has(a), at, '仅全军段可写已声明的数组')
        cost += expr(2) + expr(3)
      } else if (op === 'order') {
        size(2)
        valid(self, at, '仅单兵段可选令')
        if (typeof a === 'number')
          valid(Number.isInteger(a) && a >= -1 && a < ruleCount, at, '命令下标越界')
        model.dispatch = true
        cost += expr(1)
      } else if (op === 'if') {
        valid(line.length === 3 || line.length === 4, at, '分支需要条件和语句块')
        cost +=
          expr(1) +
          Math.max(
            block(b, at + '[2]', depth + 1),
            line.length === 4 ? block(c, at + '[3]', depth + 1) : 0,
          )
      } else if (op === 'for' || op === 'each') {
        size(4)
        valid(
          localName(a) && !model.team.has(a) && !model.unit.has(a) && !model.loops.has(a),
          at,
          '循环变量无效或重名' + conflict,
        )
        valid(
          op === 'for' ? capacity(b) : b === 'allies' || b === 'enemies',
          at,
          '循环需要 1 至 8192 的常量次数或公开名册',
        )
        model.loops.set(a, op)
        model.definitions.set(a, at)
        cost += (op === 'for' ? b : 50) * (1 + block(c, at + '[3]', depth + 1))
        model.loops.delete(a)
        model.definitions.delete(a)
      } else if (op === 'break' || op === 'continue') {
        size(1)
        valid(model.loops.size, at, '只能在循环内使用')
      } else throw Error(at + ' · 不支持的语句')
      valid(Number.isSafeInteger(cost), at, '循环开销过大')
      total += cost
      if (depth === 0) rows.push({ path: at, cost: cost * (self ? 50 : 1) })
    }
    return total
  }
  block(code[part], 'planner.' + part, 0)
}

export function tableState(code) {
  return (code.tables ?? []).map(([, init]) =>
    Array.isArray(init) ? init.slice() : Array(init).fill(0),
  )
}
export function begin(code, arrays, trace) {
  const tables = new Map((code.tables ?? []).map(([name], i) => [name, arrays[i]]))
  const vm = { tables, team: new Map(), units: new Map(), loops: new Map() }
  if (trace)
    vm.log = trace.planner = { writes: 0, outOfBounds: 0, invalidReads: 0, bounds: [], sample: [] }
  return vm
}
export function lookup(vm, name) {
  const dot = name.indexOf('.')
  if (dot !== -1) return vm.loops.get(name.slice(0, dot))[name.slice(dot + 1)] ?? 0
  return vm.loops.get(name) ?? vm.actor?.vars.get(name) ?? vm.team.get(name) ?? 0
}

// Validated blocks are data. Only this interpreter can update their state.
// The same expression evaluator is used by ordinary rules and both blocks.
export function runBlock(lines, ctx, value, bounded) {
  const vm = ctx.vm
  const val = (e) => bounded(value(e, ctx))
  function run(list) {
    for (const [op, a, b, c] of list) {
      switch (op) {
        case 'set': {
          const x = val(b)
          if (isUnitRegister(a)) ctx.personal.memory[+a.slice(1)] = x
          else (vm.actor?.vars ?? vm.team).set(a, x)
          break
        }
        case 'put': {
          const table = vm.tables.get(a),
            i = Math.floor(val(b)),
            x = val(c)
          if (i >= 0 && i < table.length) {
            table[i] = x
            if (vm.log) {
              vm.log.writes++
              if (vm.log.sample.length < 16) vm.log.sample.push([a, i, x])
            }
          } else if (vm.log) {
            vm.log.outOfBounds++
            if (vm.log.bounds.length < 16)
              vm.log.bounds.push({ op, table: a, index: i, length: table.length })
          }
          break
        }
        case 'order':
          vm.actor.order = Math.floor(val(a))
          break
        case 'if': {
          const flow = run(value(a, ctx) ? b : (c ?? []))
          if (flow) return flow
          break
        }
        case 'each':
        case 'for': {
          const roster = op === 'each' ? ctx[b] : null
          const n = roster ? roster.length : b
          for (let i = 0; i < n; i++) {
            vm.loops.set(a, roster ? roster[i] : i)
            if (run(c) === 'break') break
          }
          vm.loops.delete(a)
          break
        }
        case 'break':
        case 'continue':
          return op
      }
    }
  }
  run(lines)
}
