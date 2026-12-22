// Structured numeric programs. The admission walk checks every path and
// prices the longest arm of each branch and every possible loop iteration.
import { isTag, isUnitRegister, profile } from './plan-limits.js'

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
const capacity = (n, limits) => Number.isInteger(n) && n >= 1 && n <= limits.cells

export function declarations(code) {
  valid(
    code &&
      typeof code === 'object' &&
      !Array.isArray(code) &&
      Object.keys(code).every((k) =>
        ['tables', 'team', 'unit', 'coordination', 'capacity', 'feedback'].includes(k),
      ),
    'planner',
    '只允许 tables、team、unit、coordination、capacity、feedback',
  )
  valid(
    !Object.hasOwn(code, 'capacity') || code.capacity === 'expanded',
    'planner.capacity',
    '只能声明 expanded',
  )
  valid(
    !Object.hasOwn(code, 'feedback') || code.feedback === true,
    'planner.feedback',
    '仅可显式声明 true',
  )
  const limits = profile({ planner: code })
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
        capacity(length, limits) &&
          (!Array.isArray(init) || init.every((x) => Number.isFinite(x) && Math.abs(x) <= 1e6)),
        path,
        '长度或初始值无效',
      )
      cells += length
      valid(cells <= limits.cells, path, '数组合计最多 ' + limits.cells + ' 格')
      tables.add(name)
    }
  }
  // Each publication buffer reuses an existing 50-cell array in the save.
  const coordinated = Object.hasOwn(code, 'coordination')
  const channels = new Set()
  if (coordinated) {
    valid(Array.isArray(code.coordination), 'planner.coordination', '需要协同表名列表')
    const sizes = new Map(code.tables)
    for (const name of code.coordination) {
      valid(
        sizes.get(name) === 50 && !channels.has(name),
        'planner.coordination',
        '协同表须互异且声明为 50 格零初值数组',
      )
      channels.add(name)
    }
  }
  return {
    coordinated,
    limits,
    channels,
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
  const { limits } = model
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
        valid(!model.channels.has(a), at, '协同表只能用 publish 写入本人槽位')
        cost += expr(2) + expr(3)
      } else if (op === 'order' || op === 'orders') {
        valid(self, at, '仅单兵段可选令')
        if (op === 'order') size(2)
        else {
          valid(model.coordinated, at, 'orders 需要 planner.coordination')
          valid(
            line.length > 1 && line.length <= limits.rules + 1,
            at,
            '候选数量必须为 1 至 ' + limits.rules,
          )
        }
        for (let i = 1; i < line.length; i++) {
          const n = line[i]
          if (typeof n === 'number')
            valid(Number.isInteger(n) && n >= -1 && n < ruleCount, at, '命令下标越界')
          // Normalization and at most one proposal per distinct choice.
          cost += expr(i) + (op === 'orders' ? 2 : 0)
        }
        model.dispatch = true
      } else if (op === 'prefer' || op === 'publish') {
        valid(self && model.coordinated, at, op + ' 仅限启用 planner.coordination 的单兵段')
        if (op === 'prefer') {
          size(2)
          if (typeof a === 'number')
            valid(Number.isInteger(a) && a >= -1 && a < 50, at, '敌方槽位越界')
          model.preference = true
          cost += expr(1)
        } else {
          size(3)
          valid(model.channels.has(a), at, 'publish 需要已声明的协同表')
          cost += expr(2)
        }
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
          op === 'for' ? capacity(b, limits) : b === 'allies' || b === 'enemies',
          at,
          '循环需要 1 至 ' + limits.cells + ' 的常量次数或公开名册',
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
export function begin(code, arrays, trace, ruleCount) {
  const tables = new Map((code.tables ?? []).map(([name], i) => [name, arrays[i]]))
  const vm = { tables, team: new Map(), units: new Map(), loops: new Map() }
  if (code.coordination) {
    vm.ruleCount = ruleCount
    vm.pending = new Map(code.coordination.map((name) => [name, Array(50).fill(0)]))
  }
  if (trace)
    vm.log = trace.planner = { writes: 0, outOfBounds: 0, invalidReads: 0, bounds: [], sample: [] }
  return vm
}
export function commitPublications(vm) {
  // Readers (including priority, score and formation) used only the old buffers.
  for (const [name, values] of vm.pending) {
    const table = vm.tables.get(name)
    for (let i = 0; i < 50; i++) table[i] = values[i]
  }
}
export function lookup(vm, name) {
  const dot = name.indexOf('.')
  if (dot !== -1) return vm.loops.get(name.slice(0, dot))[name.slice(dot + 1)] ?? 0
  return vm.loops.get(name) ?? vm.actor?.vars.get(name) ?? vm.team.get(name) ?? 0
}

// Validated blocks are data. Only this interpreter can update their state.
// The same expression evaluator is used by ordinary rules and both blocks.
export function runBlock(lines, ctx, value, bounded, lower) {
  const vm = ctx.vm
  const val = (e) => bounded(value(e, ctx))
  function run(list) {
    for (const line of list) {
      const [op, a, b, c] = line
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
          vm.actor.choices = undefined
          break
        case 'orders': {
          const choices = new Set()
          for (let i = 1; i < line.length; i++) {
            const n = Math.floor(val(line[i]))
            if (n === -1) {
              choices.add(n)
              break
            }
            if (n >= 0 && n < vm.ruleCount) choices.add(n)
          }
          vm.actor.choices = [...choices]
          vm.actor.order = vm.actor.choices[0] ?? -1
          break
        }
        case 'prefer':
          vm.actor.prefer = Math.floor(val(a))
          break
        case 'publish': {
          const x = val(b)
          vm.pending.get(a)[ctx.me.slot] = x
          if (vm.log) (vm.actor.published ??= new Map()).set(a, x)
          break
        }
        case 'if': {
          const flow = run(value(a, ctx) ? b : (c ?? []))
          if (flow) return flow
          break
        }
        case 'each':
        case 'for': {
          if (lower && !vm.log && !vm.loops.size) {
            const kernels = (vm.kernels ??= new Map())
            if (!kernels.has(line)) kernels.set(line, lower(line, ctx))
            const kernel = kernels.get(line)
            if (kernel) {
              kernel()
              break
            }
          }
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
