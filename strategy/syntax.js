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

function parse(text, part, functions, one) {
  let token = '',
    pos = 0,
    start = 0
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
    if (take('else')) row.push(take('if') ? [branch(depth + 1)] : block(depth + 1))
    return row
  }
  function block(depth) {
    if (depth > 16) fail('语句嵌套过深')
    if (depth) need('{')
    const rows = []
    while (token && token !== '}') {
      if (take('if')) {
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
export function statements(body, section, functions) {
  if (Array.isArray(body) && body.every((x) => typeof x === 'string')) body = body.join('\n')
  return typeof body === 'string' ? parse(body, 'planner.' + section, functions, false) : body
}
