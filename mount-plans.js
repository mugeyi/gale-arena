// Matched variants for the six audited built-ins. Both spend one extra rule.
// General third-party plans can use mobility directly without this helper.
export function adapt(p, mode) {
  const q = structuredClone(p)
  q.name = mode === 'hold' ? '失马接应' : '失马接敌'
  // Preserve the old prev expressions. Both entries gain exactly one rule.
  const group = ['lance', 'rider']
  const common = {
    group,
    mobility: 'unhorsed',
    target: 'nearest',
    at: [3, 0],
    anchor: 'lord',
    leash: 5,
    cols: 6,
  }
  // Rule zero is kept out of the program's prev tests by rebasing all
  // references to original rule indices in the matched plans.
  const shift = (x) => {
    if (!Array.isArray(x)) return x
    if (x.length === 3 && x[0] === '=' && x[1] === 'prev' && Number.isInteger(x[2]) && x[2] >= 0)
      return ['=', 'prev', x[2] + 1]
    return x.map(shift)
  }
  for (const r of q.rules)
    for (const k of ['if', 'score', 'priority', 'face', 'at']) if (k in r) r[k] = shift(r[k])
  q.rules.unshift({ ...common, mode })
  return q
}
