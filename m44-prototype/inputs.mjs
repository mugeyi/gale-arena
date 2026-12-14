import fs from 'node:fs'
import { roles, roster } from '../orders.js'
const read = (name) => JSON.parse(fs.readFileSync('m43-round3/plans/' + name + '.json'))
const rule = (k, j, at, opt = {}) => ({ group: roles[k], slice: [j, j + 1], mode: 'move', at, ...opt })
const idle = [{ group: '*', mode: 'hold', at: [-60, 46], after: 119.9 }]
const empty = [0, 0, 0, 0, 0]
const cells = []
function lab(id, end, army, rules, foes = empty, opponent = idle, slopes = false) {
  const job = {
    id,
    end,
    seed: 83031467,
    slopes,
    counts: [army, foes],
    plans: [
      { name: 'Probe', rules },
      { name: 'Other', rules: opponent },
    ],
    placement: [],
  }
  cells.push(job)
  return (team, k, j, x, z, a = 0) => job.placement.push({ team, k, j, x, z, a })
}
{
  const rules = []
  const put = lab('straight', 1110, [0, 0, 0, 2, 2], rules)
  for (const [k, j, z, turn] of [
    [3, 0, -35, 18],
    [3, 1, -20, 27],
    [4, 0, -5, 20],
    [4, 1, 10, 29],
    [5, 0, 25, 36],
  ]) {
    put(0, k, j, -60, z)
    rules.push(rule(k, j, [60, z], { until: turn, face: 180 }), rule(k, j, [-60, z], { face: 180 }))
  }
  put(1, 5, 0, 63, 46)
}
{
  const rules = [],
    put = lab('quiet', 820, [0, 0, 0, 6, 0], rules)
  for (let j = 0; j < 6; j++) {
    const z = -35 + 13 * j
    put(0, 3, j, -60, z)
    rules.push(rule(3, j, [60, z], { until: 19, face: 180 }))
    const go = (x, until) => rule(3, j, [x, z], { face: 180, ...(until ? { until } : {}) })
    if (j === 0) rules.push(go(60))
    if (j === 1) rules.push(go(['-', 'me.x', 0.42]))
    if (j === 2) rules.push(go(['-', 'me.x', 1.7]))
    if (j === 3) for (let i = 0; i < 6; i++) rules.push(go(60 - 12 * (i + 1), 22.5 + i * 3.5))
    if (j === 4) rules.push(go(-60))
    if (j === 5) rules.push(go(-60, 23), go(-60, 29), go(-60))
  }
  put(1, 5, 0, 63, 46)
}
{
  const rules = [],
    other = []
  const put = lab('crowd', 520, [0, 0, 0, 6, 0], rules, [0, 0, 0, 3, 0], other)
  for (const [j, x, z, dest] of [
    [0, -60, -30, 60],
    [1, -60, -10, 60],
    [2, -60, 12, 60],
    [3, -60, 32, 60],
    [4, 42, 32, 42],
  ]) {
    put(0, 3, j, x, z)
    rules.push(rule(3, j, [dest, z]))
  }
  put(0, 3, 5, -60, -40)
  for (let i = 0; i < 8; i++)
    rules.push(rule(3, 5, [i % 2 === 0 ? ['+', 'me.x', 20] : 'me.x', -40], { until: 2 * (i + 1) }))
  rules.push(rule(3, 5, [60, -40]))
  for (const [j, z] of [
    [0, -10],
    [1, 11.5],
    [2, 12.8],
  ]) {
    put(1, 3, j, 40, z)
    other.push(rule(3, j, [-40, -z]))
  }
}
for (const exit of [false, true]) {
  const n = exit ? 10 : 3,
    rules = [],
    other = []
  const put = lab(
    exit ? 'exit' : 'line',
    470,
    [0, 0, 0, exit ? 5 : 2, exit ? 5 : 1],
    rules,
    [0, 3 * n, 0, 0, 0],
    other,
  )
  for (let i = 0; i < n; i++) {
    const z = exit ? -36 + i * 8 : -22 + 22 * i,
      gap = i === 1 && !exit ? 3.2 : 1.2
    const k = i < (exit ? 5 : 2) ? 3 : 4,
      j = k === 3 ? i : i - (exit ? 5 : 2)
    put(0, k, j, k === 3 ? -18 : -10, z)
    if (k === 4) rules.push(rule(k, j, [0, z], { until: 2 }))
    rules.push({
      group: roles[k],
      slice: [j, j + 1],
      mode: 'attack',
      kitPolicy: exit || k === 3 ? 'preferPrimary' : 'auto',
    })
    for (let h = 0; h < 3; h++) put(1, 1, 3 * i + h, 0, z + (h - 1) * gap)
    other.push({
      group: 'pike',
      slice: [3 * i, 3 * i + 3],
      mode: 'hold',
      at: [0, -z],
      gap,
      cols: 3,
      leash: 0.1,
    })
  }
}
{
  const rules = [
    { group: 'guard', mode: 'move', at: [-40, 0], face: 90, cols: 7, until: 5 },
    { group: 'guard', mode: 'move', at: [-30, 0], face: 0, cols: 7 },
    { group: ['lance', 'rider'], mode: 'move', at: [60, 25], cols: 2, gap: 4 },
    rule(5, 0, [60, -25]),
  ]
  const put = lab('hill', 560, [14, 0, 0, 1, 1], rules, empty, idle, true)
  put(0, 3, 0, -60, 23)
  put(0, 4, 0, -60, 27)
  put(0, 5, 0, -60, -25)
}
export const labs = cells
function variant(name) {
  const p = read('K')
  p.name = name
  function shift(expr) {
    if (!Array.isArray(expr)) return
    if (expr[1] === 'prev' && Number.isInteger(expr[2]) && expr[2] >= 0) expr[2] += 2
    expr.forEach(shift)
  }
  for (const r of p.rules) for (const v of Object.values(r)) shift(v)
  const hold = { group: 'lance', mobility: 'mounted', mode: 'hold', at: [-28, 18], cols: 3, leash: 1 }
  const never = name === 'U' ? { if: 0 } : {}
  const stay = [
    'or',
    ['<', 'time', 20.5],
    ['and', ['=', 'prev', 1], ['or', ['<', 'me.quietTicks', 40], ['>', 'me.mountLoad', 3500]]],
  ]
  p.rules.unshift(
    { ...hold, slice: [3, 6], until: 20, ...never },
    { ...hold, slice: [0, 3], after: 20, until: 36, ...never, ...(name === 'F' ? { if: stay } : {}) },
  )
  return p
}
export const plans = { U: variant('U'), R: variant('R'), F: variant('F'), O0: read('O0'), O1: read('O1') }
export function fight(id) {
  const [v, op, mode, side] = id.split('-')
  const p = [plans[v], plans[op]]
  if (side === '1') p.reverse()
  return {
    id,
    seed: 73024193,
    end: 2400,
    counts: [roster, roster],
    plans: p,
    slopes: false,
    placement: [],
    mode,
    side: +side,
  }
}
export const games = []
for (const v of ['U', 'R', 'F'])
  for (const op of ['O0', 'O1'])
    for (const mode of v === 'F' ? ['on'] : ['off', 'on'])
      for (const side of [0, 1]) games.push(fight([v, op, mode, side].join('-')))
