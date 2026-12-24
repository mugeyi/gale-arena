// Source-only grammar. Compile into the same checked JSON as hand-written
// strategies. No evaluation of source text or lookup of host properties.
const binary = new Map([
  ['||', [1, 'or']],
  ['&&', [2, 'and']],
  ['==', [3, '=']],
  ['!=', [3, '!=']],
  ['<', [4, '<']],
  ['>', [4, '>']],
  ['<=', [4, '<=']],
  ['>=', [4, '>=']],
  ['+', [5, '+']],
  ['-', [5, '-']],
  ['*', [6, '*']],
  ['/', [6, '/']],
  ['%', [6, '%']],
])
const name = /^[@$]?[\p{L}_][\p{L}\p{N}_]*(?:\.[a-zA-Z]+)?$/u
const number = /^(?:\d+(?:\.\d+)?|\.\d+)$/
const scan =
  /\s+|\/\/[^\n]*|[@$]?[\p{L}_][\p{L}\p{N}_]*(?:\.[a-zA-Z]+)?|\d+(?:\.\d+)?|\.\d+|"(?:\\.|[^"\\\n])*"|==|!=|<=|>=|&&|\|\||[+\-*/%<>!()[\]{},;=]/uy

function parse(text, part, functions, one, context) {
  let token = '',
    pos = 0,
    start = 0
  const starts = [0]
  for (const m of text.matchAll(/\n/g)) starts.push(m.index + 1)
  function location(offset) {
    let lo = 0,
      hi = starts.length
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1
      if (starts[mid] <= offset) lo = mid
      else hi = mid
    }
    return { part, line: lo + 1, column: offset - starts[lo] + 1 }
  }
  function fail(message) {
    const lines = text.slice(0, start).split('\n')
    throw Error(
      part + ' 第 ' + lines.length + ' 行第 ' + (lines.at(-1).length + 1) + ' 列 · ' + message,
    )
  }
  function advance() {
    const last = token
    for (;;) {
      start = pos
      if (pos === text.length) {
        token = ''
        return last
      }
      scan.lastIndex = pos
      const hit = scan.exec(text)
      if (!hit) fail('无法识别字符 ' + text[pos])
      pos = scan.lastIndex
      token = hit[0]
      if (!/^\s/.test(token) && !token.startsWith('//')) return last
    }
  }
  function take(t) {
    if (token !== t) return false
    advance()
    return true
  }
  function need(t) {
    if (!take(t)) fail('需要 ' + t)
  }
  function identifier() {
    if (!name.test(token)) fail('需要名字')
    return advance()
  }
  function expression(min = 0, depth = 0) {
    if (depth > 80) fail('表达式过深')
    const sub = () => expression(0, depth + 1)
    let e
    if (take('(')) {
      e = sub()
      need(')')
    } else if (take('!')) e = ['not', expression(7, depth + 1)]
    else if (take('-')) {
      const value = expression(7, depth + 1)
      e = typeof value === 'number' ? -value : ['-', 0, value]
    } else if (number.test(token)) e = Number(advance())
    else if (token.startsWith('"')) e = JSON.parse(advance())
    else {
      const key = identifier()
      if (take('[')) {
        e = ['get', key, sub()]
        need(']')
      } else if (take('(')) {
        const args = []
        if (!take(')')) {
          do {
            args.push(sub())
          } while (take(','))
          need(')')
        }
        e = Object.hasOwn(functions, key) ? ['call', key, ...args] : [key, ...args]
      } else e = key
    }
    while (binary.has(token) && binary.get(token)[0] >= min) {
      const [prec, op] = binary.get(advance())
      e = [op, e, expression(prec + 1, depth + 1)]
    }
    return e
  }
  function branch(depth) {
    if (depth > 16) fail('语句嵌套过深')
    need('(')
    const cond = expression()
    need(')')
    const row = ['if', cond, block(depth + 1)]
    if (take('else')) {
      const offset = start
      if (take('if')) {
        const child = branch(depth + 1)
        context?.locations.set(child, location(offset))
        row.push([child])
      } else row.push(block(depth + 1))
    }
    return row
  }
  // One local per block. It is reset on every visit, including inside loops.
  function first(rows) {
    if (part !== 'planner.unit' || !context) fail('first 仅限单兵段')
    const guard = '@first_' + context.guards.length
    context.guards.push(guard)
    const branches = (context.branches[guard] = [])
    const init = ['set', guard, 0]
    context.generated.add(init)
    rows.push(init)
    need('{')
    if (token !== 'when') fail('first 需要 when')
    while (token === 'when' || token === 'otherwise') {
      const site = location(start)
      const fallback = advance() === 'otherwise'
      let test = ['=', guard, 0]
      context.generated.add(test)
      if (!fallback) {
        need('(')
        test = ['if', test, expression(), 0]
        need(')')
      }
      if (!['order', 'orders'].includes(token)) fail('分支只能派令')
      const dispatch = [advance()]
      need('(')
      do {
        const arg = expression()
        if (!Number.isInteger(arg) && !(Array.isArray(arg) && arg[0] === 'ref' && arg.length === 2))
          fail('派令需要常量下标或 ref')
        dispatch.push(arg)
      } while (take(','))
      need(')')
      need(';')
      branches.push(site)
      const hit = ['set', guard, branches.length],
        row = ['if', test, [hit, dispatch]]
      context.generated.add(hit)
      for (const stmt of [row, hit, dispatch]) context.locations.set(stmt, site)
      rows.push(row)
      if (fallback) break
    }
    need('}')
  }
  function block(depth) {
    if (depth > 16) fail('语句嵌套过深')
    if (depth) need('{')
    const rows = []
    while (token && token !== '}') {
      const offset = start,
        count = rows.length
      if (token === 'first' && /^first\s*\{/.test(text.slice(start))) {
        advance()
        first(rows)
      } else if (take('if')) {
        rows.push(branch(depth))
      } else if (token === 'each' || token === 'for') {
        const op = advance(),
          alias = identifier()
        need('in')
        const bound = op === 'each' ? identifier() : Number(advance())
        rows.push([op, alias, bound, block(depth + 1)])
      } else {
        const dest = identifier()
        if (dest === 'break' || dest === 'continue') rows.push([dest])
        else if (
          dest === 'order' ||
          (['orders', 'prefer', 'publish'].includes(dest) && token === '(')
        ) {
          need('(')
          const args = [expression()]
          while (take(',')) args.push(expression())
          need(')')
          rows.push([dest, ...args])
        } else if (take('[')) {
          const index = expression()
          need(']')
          need('=')
          rows.push(['put', dest, index, expression()])
        } else {
          need('=')
          rows.push(['set', dest, expression()])
        }
        need(';')
      }
      context?.locations.set(rows[count], location(offset))
    }
    if (depth) need('}')
    return rows
  }
  advance()
  const result = one ? expression() : block(0)
  if (token) fail('多余的符号 ' + token)
  return result
}

export const formula = (text, functions) => parse(text, '公式', functions, true)
export function statements(body, section, functions, context) {
  if (Array.isArray(body) && body.every((x) => typeof x === 'string')) body = body.join('\n')
  return typeof body === 'string'
    ? parse(body, 'planner.' + section, functions, false, context)
    : body
}
