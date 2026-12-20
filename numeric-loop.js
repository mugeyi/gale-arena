// Lower checked numeric loops to a closed set of operations, never executable
// source. A kernel only lives in this team's current decision. No timeouts or
// machine-dependent limits. Unsupported constructs keep the reference interpreter.
import { ground, uphill } from './terrain.js'
import { isUnitRegister } from './plan-limits.js'

export function countInRoster(roster, x, z, radius) {
  let n = 0
  if (radius >= 0) for (const u of roster) if ((u.x - x) ** 2 + (u.z - z) ** 2 <= radius ** 2) n++
  return n
}

const unsupported = Symbol()
export function prepareLoop(line, ctx, value, bounded, ops, math) {
  const vm = ctx.vm
  const names = new Map(),
    iterators = new Map()
  function local(name) {
    if (!names.has(name)) names.set(name, { n: 0, written: false })
    return names.get(name)
  }
  function expr(e) {
    if (typeof e === 'number') return () => e
    if (typeof e === 'string') {
      if (!e.startsWith('@')) return () => value(e, ctx)
      const [name, field] = e.split('.')
      const loop = iterators.get(name)
      if (loop) return field ? () => loop.unit[field] ?? 0 : () => loop.n
      const cell = local(name)
      return () => cell.n
    }
    const [op, a, b, c, d] = e
    if (op === 'get') {
      const table = vm.tables.get(a),
        index = expr(b)
      return () => table[Math.floor(bounded(index()))] ?? 0
    }
    if (op === 'countIn') {
      const roster = ctx[a],
        x = expr(b),
        z = expr(c),
        r = expr(d)
      return () => countInRoster(roster, x(), z(), r())
    }
    if (op === 'if') {
      const test = expr(a),
        yes = expr(b),
        no = expr(c)
      return () => (test() ? yes() : no())
    }
    if (op === 'height') {
      const x = expr(a),
        z = expr(b)
      return () => bounded(ground(x(), z()))
    }
    if (op === 'pace') {
      const x = expr(a),
        z = expr(b),
        dx = expr(c),
        dz = expr(d)
      return ctx.slopes ? () => bounded(uphill(x(), z(), dx(), dz())) : () => 1
    }
    const fn = ops.get(op) ?? math.get(op)
    if (!fn) throw unsupported
    const x = expr(a)
    if (e.length === 2) return () => bounded(fn(x()))
    const y = expr(b)
    if (e.length === 3) return () => bounded(fn(x(), y()))
    const z = expr(c)
    return () => bounded(fn(x(), y(), z()))
  }
  function block(lines) {
    const steps = lines.map(compile)
    return () => {
      for (let i = 0; i < steps.length; i++) {
        const flow = steps[i]()
        if (flow) return flow
      }
    }
  }
  function compile([op, a, b, c]) {
    switch (op) {
      case 'set': {
        const calc = expr(b)
        if (isUnitRegister(a)) {
          const slot = Number(a.slice(1))
          return () => {
            ctx.personal.memory[slot] = bounded(calc())
          }
        }
        const cell = local(a)
        return () => {
          cell.n = bounded(calc())
          cell.written = true
        }
      }
      case 'put': {
        const table = vm.tables.get(a),
          index = expr(b),
          calc = expr(c)
        return () => {
          const i = Math.floor(bounded(index())),
            x = bounded(calc())
          if (i >= 0 && i < table.length) table[i] = x
        }
      }
      case 'if': {
        const test = expr(a),
          yes = block(b),
          no = c && block(c)
        return () => (test() ? yes() : no?.())
      }
      case 'for':
      case 'each': {
        const cursor = { n: 0, unit: null }
        iterators.set(a, cursor)
        const body = block(c)
        iterators.delete(a)
        const roster = op === 'each' ? ctx[b] : null
        const n = roster ? roster.length : b
        return () => {
          for (let i = 0; i < n; i++) {
            if (roster) cursor.unit = roster[i]
            else cursor.n = i
            if (body() === 'break') break
          }
        }
      }
      case 'continue':
      case 'break':
        return () => op
      default:
        throw unsupported
    }
  }
  try {
    const run = compile(line)
    return () => {
      const vars = vm.actor?.vars ?? vm.team
      for (const [name, cell] of names) {
        cell.n = vars.get(name) ?? vm.team.get(name) ?? 0
        cell.written = false
      }
      run()
      for (const [name, cell] of names) if (cell.written) vars.set(name, cell.n)
    }
  } catch (error) {
    if (error !== unsupported) throw error
    return null
  }
}
