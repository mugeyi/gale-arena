// Read positions from the already parsed JSON. Never locate a label by substring.
export function positions(text) {
  const result = new Map()
  if (!text) return result
  const stack = []
  let line = 1,
    base = 0
  for (const { 0: t, index } of text.matchAll(
    /"(?:[^"\\]|\\.)*"|\s+|[{}\[\],:]|[^"\s{}\[\],:]+/g,
  )) {
    if (/^\s/.test(t)) {
      for (const m of t.matchAll(/\n/g)) {
        line++
        base = index + m.index + 1
      }
      continue
    }
    const p = stack.at(-1)
    if (t === '}' || t === ']') {
      stack.pop()
      continue
    }
    if (t === ',' || t === ':') continue
    if (p?.object && p.key === undefined) {
      p.key = JSON.parse(t)
      continue
    }
    const path = !p
      ? ''
      : p.object
        ? (p.path ? p.path + '.' : '') + p.key
        : p.path + '[' + p.i++ + ']'
    if (p) p.key = undefined
    if (t === '{' || t === '[') {
      if (/^(rules|modules\.[^.\[]+|planner\.(unit|team))\[\d+\]/.test(path))
        result.set(path, { line, column: index - base + 1 })
      stack.push({ path: stack.length < 30 ? path : '', object: t === '{', i: 0 })
    }
  }
  return result
}

export function locate(map, path) {
  if (!path) return
  const index = /^rules\[(\d+)\]/.exec(path)?.[1]
  if (index !== undefined) return map.rules[index]
  while (path.endsWith(']')) {
    if (map.statements[path]) return map.statements[path]
    path = path.slice(0, path.lastIndexOf('['))
  }
}
export function describe(site) {
  return site
    ? ' · ' +
        (site.part ?? site.path) +
        (site.label ? ' ' + site.label : '') +
        (site.line ? ' 第 ' + site.line + ' 行第 ' + site.column + ' 列' : '')
    : ''
}
