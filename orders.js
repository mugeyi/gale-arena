import { begin, runBlock, commitPublications } from './planner.js'
import { signals } from './tactics.js'
import { profile, columnStride, formationFields, personalFields } from './plan-limits.js'
import { policies } from './cavalry.js'
import { bounded, numericLoop, execute, executeUnit, value, verifyProgram } from './program.js'
export const roles = ['guard', 'pike', 'bow', 'lance', 'rider', 'lord']
export const labels = ['刀盾兵', '枪兵', '弓手', '枪骑兵', '弓骑兵', '主帅']
export const roster = [14, 12, 10, 7, 6]
export const formations = {
  standard: roster,
  infantry: [18, 16, 10, 3, 2],
  mounted: [10, 8, 10, 11, 10],
  bows: [10, 8, 18, 7, 6],
}
// Keep the original four comparison cohorts stable for historical studies.
export const presets = { ...formations, line: [14, 12, 18, 3, 2], mixed: [14, 12, 14, 5, 4] }
const core = [
  { group: 'lord', mode: 'hold', at: [-14, 0], face: 0 },
  { group: 'bow', mode: 'hold', at: [-7, 0], cols: 10 },
  { group: '*', mode: 'attack' },
]
const closeOut = { group: '*', mode: 'attack', after: 90 }
const march = { group: 'lord', mode: 'hold', at: [-36, 0], until: 10 }
export const plans = [
  {
    name: '铁壁推进',
    // All coordinates are in the team's frame. Track the surviving shield line.
    program: [
      ['m0', ['sum', 'allies', ['=', 'it.role', 0]]],
      [
        'm1',
        [
          'if',
          'm0',
          ['/', ['sum', 'allies', ['if', ['=', 'it.role', 0], 'it.x', 0]], 'm0'],
          ['+', 'lord.x', 13],
        ],
      ],
      ['m2', ['min', 12, 'm1']],
      ['m3', ['sum', 'enemies', ['<', ['hypot', ['-', 'it.x', 'm2'], 'it.z'], 15]]],
      ['m4', ['if', ['<', 'danger', 12], ['+', 'time', 5], 'm4']],
      ['m5', ['or', 'm5', ['or', ['<', 'foes', 26], ['<', 'm0', 6]]]],
    ],
    rules: [
      closeOut,
      { group: 'lord', mode: 'attack', when: { own: 3 } },
      { group: 'lord', mode: 'hold', at: [['-', 'm2', 13], 0] },
      {
        group: 'pike',
        slice: [0, 5],
        mode: 'hold',
        anchor: 'lord',
        at: [2, 0],
        leash: 6,
        if: ['<', 'time', 'm4'],
      },
      // Rule 4 stays active until a detached rider has rejoined the line.
      {
        group: 'lance',
        mode: 'move',
        at: [['-', 'm2', 5], 10],
        cols: 4,
        if: [
          'and',
          ['and', ['>', 'foes', 14], ['>', 'm0', 5]],
          ['>', ['-', 'me.x', 'm2'], ['if', ['=', 'prev', 4], -2, 10]],
        ],
      },
      { group: '*', mode: 'attack', if: 'm5' },
      { group: 'lance', mode: 'attack', if: ['>', 'm3', 4] },
      { group: 'lance', mode: 'hold', at: [['-', 'm2', 7], 10], cols: 4, leash: 4 },
      { group: 'rider', mode: 'hold', at: [['-', 'm2', 4], -9], cols: 3 },
      { group: 'bow', mode: 'hold', at: [['-', 'm2', 5], 0], cols: 10 },
      { group: 'guard', mode: 'hold', at: [6, 0], cols: 14, gap: 1.14 },
      { group: 'pike', mode: 'hold', at: [['+', 'm2', 2], 0], cols: 12, gap: 1.17 },
    ],
  },
  {
    name: '双翼奔袭',
    program: [['m0', ['if', ['<', 'danger', 12], ['+', 'time', 4], 'm0']]],
    rules: [
      closeOut,
      march,
      { group: 'lance', mode: 'move', at: [6, 26], cols: 4, shape: 'wedge', until: 8.5 },
      { group: 'rider', mode: 'move', at: [6, -26], cols: 3, until: 9 },
      { group: ['lance', 'rider'], mode: 'attack', target: 'nearest', if: ['>', 'foes', 32] },
      { group: ['lance', 'rider'], mode: 'attack', target: 'lord', ignore: 1.6 },
      { group: 'lord', mode: 'hold', at: [-12, -4] },
      {
        group: 'pike',
        slice: [0, 6],
        mode: 'hold',
        anchor: 'lord',
        at: [1.7, 0],
        leash: 5,
        if: ['<', 'time', 'm0'],
      },
      { group: 'guard', mode: 'attack', target: 'bow', ignore: 3 },
      ...core,
    ],
  },
  {
    name: '诱敌回射',
    rules: [
      closeOut,
      march,
      { group: 'lord', mode: 'hold', at: [-18, 0], when: { danger: 15 } },
      {
        group: 'pike',
        slice: [0, 6],
        mode: 'hold',
        anchor: 'lord',
        at: [2, 0],
        when: { danger: 20 },
        leash: 6,
      },
      { group: 'lord', mode: 'hold', at: [-19, 1] },
      { group: 'rider', mode: 'kite', target: 'lance', range: 12 },
      { group: 'bow', mode: 'kite', range: 14 },
      { group: 'guard', mode: 'hold', at: [-8, 0], cols: 14, until: 30 },
      { group: 'pike', mode: 'hold', at: [-10, 0], cols: 12, until: 30 },
      { group: 'lance', mode: 'attack', target: 'rider', ignore: 3 },
      ...core,
    ],
  },
  {
    name: '游阵应变',
    program: [
      ['m0', ['sum', 'enemies', ['and', ['<', 'it.x', -3], ['>', 'it.role', 2]]]],
      ['m1', ['if', ['or', ['>', 'm0', 2], ['<', 'danger', 11]], ['+', 'time', 6], 'm1']],
      ['m2', ['sum', 'enemies', ['and', ['<', 'it.x', 0], ['>', 'it.z', 0]]]],
      ['m3', ['sum', 'enemies', ['and', ['<', 'it.x', 0], ['<', 'it.z', 0]]]],
      ['m4', ['if', ['>', 'm2', 'm3'], -1, 1]],
      ['m5', ['if', ['<', 'foes', 21], 1, 'm5']],
      ['m6', ['if', ['>', ['sum', 'allies', ['=', 'it.role', 1]], 2], 3, -3]],
    ],
    rules: [
      march,
      { group: 'lord', mode: 'attack', after: 88 },
      { group: 'lord', mode: 'hold', at: [-7, 'm6'] },
      { group: 'bow', mode: 'hold', at: [-8, 0], target: 'rider' },
      { group: 'lance', mode: 'attack', target: 'rider', ignore: 1.5 },
      { group: 'rider', mode: 'attack', target: 'rider' },
      { group: ['guard', 'pike'], mode: 'attack', if: ['or', 'm5', 'squad.blocked'] },
      {
        group: 'pike',
        mode: 'hold',
        if: ['<', 'time', 'm1'],
        anchor: 'lord',
        at: [2, 0],
        cols: 6,
        leash: 7,
      },
      {
        group: 'guard',
        slice: [0, 5],
        mode: 'hold',
        if: ['<', 'time', 'm1'],
        anchor: 'lord',
        at: [0, ['*', -4, 'm4']],
        leash: 6,
      },
      { group: 'guard', mode: 'hold', at: [-4, 0], cols: 12, until: 27 },
      { group: 'pike', mode: 'hold', at: [-6, 0], cols: 12, until: 27 },
      { group: '*', mode: 'attack' },
    ],
  },
  // Reserve release, local escort and timed regroup. The JSON example is checked in tests.
  {
    name: '纵深反击',
    program: [
      ['m0', ['sum', 'enemies', ['and', ['<', 'it.x', 6], ['>', 'it.role', 2]]]],
      ['m1', ['sum', 'enemies', ['<', 'it.x', 1]]],
      ['m2', ['if', ['<', 'danger', 12], ['+', 'time', 5], 'm2']],
      ['m3', ['or', 'm3', ['or', ['<', 'foes', 32], ['>', 'time', 30]]]],
      ['m4', ['sum', 'allies', ['=', 'it.role', 3]]],
      ['m5', ['sum', 'allies', ['and', ['=', 'it.role', 3], ['<', 'it.actual', 1.4]]]],
      [
        'm6',
        [
          'if',
          [
            'and',
            ['and', ['>', 'm4', 2], ['>', 'm5', ['*', 'm4', 0.55]]],
            ['and', ['>', 'time', 'm7'], ['and', 'm11', ['>', 'time', 'm11']]],
          ],
          ['+', 'time', 4],
          'm6',
        ],
      ],
      ['m7', ['max', 'm7', ['+', 'm6', 9]]],
      ['m8', ['or', 'm8', ['or', ['>', 'm0', 3], ['>', 'm1', 8]]]],
      ['m9', ['sum', 'enemies', ['<', 'it.x', -2]]],
      ['m10', ['or', 'm10', ['or', 'm3', ['>', 'm9', 7]]]],
      ['m11', ['if', ['and', 'm8', ['not', 'm11']], ['+', 'time', 4], 'm11']],
    ],
    rules: [
      { group: '*', mode: 'attack', after: 85 },
      { group: 'lord', mode: 'hold', at: [-34, 0], until: 10 },
      { group: 'lord', mode: 'hold', at: [-19, 0] },
      {
        group: 'pike',
        slice: [0, 5],
        mode: 'hold',
        anchor: 'lord',
        at: [2, 0],
        leash: 3,
        if: ['<', 'time', 'm2'],
      },
      {
        group: 'lance',
        mode: 'move',
        at: [-14, 16],
        cols: 4,
        if: [
          'and',
          ['and', ['<', 'time', 'm6'], ['>', 'foes', 16]],
          ['and', ['>', 'near', 3.2], ['or', ['=', 'prev', 4], ['>', 'me.x', -8]]],
        ],
      },
      { group: 'lance', mode: 'hold', at: [-15, 14], cols: 4, if: ['not', ['or', 'm8', 'm3']] },
      {
        group: 'lance',
        mode: 'attack',
        score: [
          '+',
          ['hypot', ['-', 'it.x', 'me.x'], ['-', 'it.z', 'me.z']],
          ['*', 'it.braced', 10],
        ],
      },
      { group: 'rider', mode: 'hold', at: [-11, -12], cols: 3, if: ['not', 'm3'] },
      { group: 'bow', mode: 'hold', at: [-12, 0], cols: 10, if: ['not', 'm3'] },
      { group: 'guard', mode: 'hold', at: [-6, 0], gap: 1.16, cols: 14, if: ['not', 'm10'] },
      {
        group: 'pike',
        mode: 'hold',
        at: [-7.4, 0],
        gap: 1.2,
        cols: 12,
        leash: 1,
        if: ['not', 'm10'],
      },
      { group: '*', mode: 'attack' },
    ],
  },
]
// Keep the first five rules in place: prev=4 is the existing regroup order.
const response = structuredClone(plans[4])
response.name = '机动补位'
response.program.push(
  [
    'm12',
    ['if', ['and', ['>', 'alert.deficit', 1], ['<', 'm12', 'time']], ['+', 'time', 4], 'm12'],
  ],
  ['m13', ['if', ['=', 'm12', ['+', 'time', 4]], 'alert.x', 'm13']],
  ['m14', ['if', ['=', 'm12', ['+', 'time', 4]], 'alert.z', 'm14']],
)
const distanceToAlert = ['hypot', ['-', 'me.x', 'm13'], ['-', 'me.z', 'm14']]
response.rules.splice(
  5,
  0,
  {
    group: 'pike',
    slice: [5, 10],
    mode: 'hold',
    at: [['+', 1, 'm13'], 'm14'],
    leash: 4,
    if: ['and', ['<', 'time', 'm12'], ['and', ['>', 'near', 2.7], ['<', distanceToAlert, 14]]],
  },
  {
    group: 'rider',
    mode: 'hold',
    at: [['-', 'm13', 6], 'm14'],
    cols: 4,
    slice: [0, 3],
    if: ['and', ['<', 'time', 'm12'], ['and', ['>', 'near', 7], ['<', distanceToAlert, 20]]],
  },
  {
    group: 'bow',
    mode: 'move',
    at: [4, 0],
    anchor: 'lord',
    cols: 8,
    if: [
      'and',
      ['>', 'me.support', 5],
      ['and', ['<', 'near', 6], ['>', 'me.hostiles', 'me.friends']],
    ],
  },
)
plans.push(response)
const relief = structuredClone(response)
relief.name = '择机增援'
for (const i of [5, 6]) {
  const rule = relief.rules[i]
  const safe = ['or', ['=', 'me.hostiles', 0], ['>', 'me.friends', 'me.hostiles']]
  const timely = ['<', ['eta', ...rule.at, 3], ['-', 'm12', 'time']]
  const available = ['and', ['=', 'me.wind', 0], ['>', 'near', i === 5 ? 2.7 : 7]]
  rule.if = [
    'and',
    ['<', 'time', 'm12'],
    ['or', ['=', 'prev', i], ['and', available, ['and', safe, timely]]],
  ]
}
// Do not cancel a nearly completed shot to retreat.
relief.rules[7].if = ['and', ['=', 'me.wind', 0], relief.rules[7].if]
plans.push(relief)
// Keep one rally flank for the entire withdrawal, including turns under pressure.
const regroup = structuredClone(relief)
regroup.name = '侧翼重整'
const windowEnd = regroup.program[6][1]
windowEnd[2] = ['+', 'time', 7]
const cavalryZ = ['sum', 'allies', ['if', ['=', 'it.role', 3], 'it.z', 0]]
regroup.program.push([
  'm15',
  ['if', ['=', 'm6', ['+', 'time', 7]], ['if', ['<', cavalryZ, 0], -20, 20], 'm15'],
])
regroup.rules[4] = {
  group: 'lance',
  mode: 'move',
  at: [-13, 'm15'],
  cols: 4,
  gap: 2.1,
  if: [
    'and',
    ['<', 'time', 'm6'],
    [
      'or',
      [
        'and',
        ['=', 'prev', 4],
        [
          'not',
          ['and', ['>', 'near', 10], ['or', 'squad.arrived', ['<', ['-', 'm6', 'time'], 1.5]]],
        ],
      ],
      [
        'and',
        ['>', ['-', 'm6', 'time'], 5],
        ['and', ['>', 'danger', 12], ['and', ['<', 'near', 6], ['=', 'me.wind', 0]]],
      ],
    ],
  ],
}
plans.push(regroup)
const rotation = structuredClone(regroup)
rotation.name = '步骑轮换'
const reliefOrder = rotation.rules[4]
const surplus = ['-', 'me.friends', 'me.hostiles']
const covered = ['and', ['>', 'me.foot', 1], ['>', surplus, 0]]
const remote = ['and', ['>', 'danger', 18], ['>', surplus, 1]]
reliefOrder.quota = ['max', 1, ['*', 'm4', 0.45]]
reliefOrder.priority = [
  'if',
  ['=', 'prev', 4],
  10000,
  ['-', ['+', ['*', surplus, 10], ['*', 'me.foot', 4]], 'me.hp'],
]
reliefOrder.if = [
  'and',
  ['>', 'danger', 9],
  ['and', reliefOrder.if, ['or', ['=', 'prev', 4], ['or', covered, remote]]],
]
plans.push(rotation)
// Stay within the supporting line when protected, retreat earlier when isolated.
const anchored = structuredClone(plans[2])
anchored.name = '依阵回射'
anchored.rules.splice(6, 0, {
  group: 'bow',
  mode: 'kite',
  range: 8,
  if: ['or', ['>', 'me.foot', 0], ['<', 'danger', 14]],
})
plans.push(anchored)
const paired = structuredClone(anchored)
paired.name = '盾枪合阵'
const compact = ['and', ['>', 'wall.size', 6], ['>', 'wall.width', 6]]
const approach = ['and', ['<', 'wall.x', 32], ['>', 'wall.x', 0]]
paired.program = [
  [
    'm0',
    [
      'or',
      'm0',
      ['and', ['and', compact, approach], ['and', ['>', 'time', 4], ['<', 'wall.ahead', 3]]],
    ],
  ],
]
paired.rules.splice(
  2,
  0,
  { group: 'pike', mode: 'hold', at: [-9.15, 0], leash: 2, gap: 1.16, until: 38, if: 'm0' },
  { group: 'guard', mode: 'hold', at: [-8, 0], leash: 1, gap: 1.16, until: 38, if: 'm0' },
)
plans.push(paired)
// Compare successive half-second observations. Commit only while redeployment is affordable.
const trend = structuredClone(paired)
trend.name = '审势合阵'
trend.program = [
  ['m1', ['-', 'm2', 'wall.x']],
  ['m2', 'wall.x'],
  [
    'm3',
    [
      'and',
      ['and', compact, approach],
      ['and', ['<', 'wall.ahead', 3], ['and', ['>', 'm1', 0.45], ['<', 'm1', 1.6]]],
    ],
  ],
  ['m4', ['if', ['and', ['>', 'time', 4], 'm3'], ['min', 3, ['+', 'm4', 1]], 0]],
  ['m5', ['if', ['>', 'wall.ahead', 4], ['min', 2, ['+', 'm5', 1]], 0]],
  ['m6', ['or', 'm6', ['and', ['<', 'time', 12], ['and', 'm0', ['=', 'm5', 2]]]]],
  ['m0', ['and', ['not', 'm6'], ['or', 'm0', ['and', ['<', 'time', 12], ['=', 'm4', 3]]]]],
]
plans.push(trend)
const valid = (x, min, max) => Number.isFinite(x) && x >= min && x <= max
export function validate(p, current = true, archery = current, horses = archery) {
  const limits = profile(p)
  const check = (b, k) => {
    if (!b) throw Error('策略格式错误 · ' + k)
  }
  check(typeof p?.name === 'string' && p.name.trim().length && p.name.length <= 14, 'name')
  check(
    Array.isArray(p.rules) && valid(p.rules.length, 1, limits.rules),
    'rules 上限 ' + limits.rules,
  )
  for (const r of p.rules) {
    check(
      r &&
        Object.keys(r).every((k) =>
          'wheel group slice mode at anchor shape face target cols gap until after when ignore range leash if score quota priority kitPolicy kitByRole mobility member assign targetLimit'
            .split(' ')
            .includes(k),
        ),
      'key',
    )
    check(
      r.group === '*' ||
        (Array.isArray(r.group)
          ? r.group.length > 0 && r.group.length <= 6 && r.group.every((x) => roles.includes(x))
          : roles.includes(r.group)),
      'group',
    )
    if ('mobility' in r)
      check(horses && ['foot', 'mounted', 'unhorsed'].includes(r.mobility), 'mobility')
    if ('kitPolicy' in r) check(current && policies.includes(r.kitPolicy), 'kitPolicy')
    if ('kitByRole' in r) {
      const map = r.kitByRole
      check(
        archery &&
          map &&
          typeof map === 'object' &&
          !Array.isArray(map) &&
          Object.keys(map).length > 0 &&
          Object.entries(map).every(
            ([role, pref]) =>
              ['lance', 'bow', 'rider'].includes(role) &&
              policies.includes(pref) &&
              (r.group === '*' ||
                r.group === role ||
                (Array.isArray(r.group) && r.group.includes(role))),
          ),
        'kitByRole',
      )
    }
    check(['hold', 'move', 'attack', 'kite'].includes(r.mode), 'mode')
    if (['move', 'hold'].includes(r.mode) || 'at' in r)
      check(
        Array.isArray(r.at) &&
          r.at.length === 2 &&
          r.at.every((v, i) => typeof v !== 'number' || valid(v, i ? -48 : -72, i ? 48 : 72)),
        'at',
      )
    if ('slice' in r)
      check(
        Array.isArray(r.slice) &&
          r.slice.length === 2 &&
          r.slice.every((v) => Number.isInteger(v) && valid(v, 0, 50)) &&
          r.slice[0] < r.slice[1],
        'slice',
      )
    if ('wheel' in r)
      check(
        valid(r.wheel, 5, 90) && ['hold', 'move'].includes(r.mode) && typeof r.face === 'number',
        'wheel',
      )
    if ('anchor' in r) check(['field', 'lord', 'target'].includes(r.anchor), 'anchor')
    if ('shape' in r) check(['line', 'wedge'].includes(r.shape), 'shape')
    if ('target' in r) check([...roles, 'nearest', 'weak'].includes(r.target), 'target')
    for (let [k, min, max] of [
      ['face', -360, 360],
      ['cols', 1, 50],
      ['gap', 0.8, 5],
      ['until', 0, 120],
      ['after', 0, 120],
      ['ignore', 0, 60],
      ['range', 1, 24],
      ['leash', 0, 40],
      ['targetLimit', 1, 50],
    ])
      if (
        k in r &&
        !(['face', ...formationFields, ...personalFields].includes(k) && typeof r[k] !== 'number')
      )
        check(
          valid(r[k], min, max) && (!['cols', 'targetLimit'].includes(k) || Number.isInteger(r[k])),
          k,
        )
    if ('when' in r)
      check(
        r.when &&
          typeof r.when === 'object' &&
          !Array.isArray(r.when) &&
          Object.entries(r.when).every(
            ([k, v]) => ['danger', 'hp', 'own', 'foes', 'near'].includes(k) && valid(v, 0, 200),
          ),
        'when',
      )
  }
  verifyProgram(p, current, archery, horses)
  return p
}

const distance = (u, v) => Math.hypot(u.x - v.x, u.z - v.z)
const mean = (g, fn) => g.reduce((a, u) => a + fn(u), 0) / g.length
const round = (n) => Math.round(n * 1e5) / 1e5 || 0

// Command feedback is sampled from the previous order before dispatching either team's next orders.
export function feedback(members) {
  let cx = mean(members, (u) => u.x),
    cz = mean(members, (u) => u.z)
  let ox = mean(members, (u) => u.cmd.ox),
    oz = mean(members, (u) => u.cmd.oz)
  let error = mean(members, (u) => Math.hypot(u.x - cx - u.cmd.ox + ox, u.z - cz - u.cmd.oz + oz))
  let engaged = members.some((u) => u.contact || u.wind)
  let arrived = mean(members, (u) => +(distance(u, u.cmd) < 1.2)) >= 0.75
  let blocked = !arrived && !engaged && mean(members, (u) => +(u.jam >= 14)) >= 0.4
  return {
    cx: round(cx),
    cz: round(cz),
    size: members.length,
    cohesion: round(1 / (1 + error * 0.35)),
    width: round(Math.max(...members.map((u) => u.z)) - Math.min(...members.map((u) => u.z))),
    blocked: +blocked,
    arrived: +arrived,
    engaged: +engaged,
  }
}
// A fixed field destination and a shared, rotated line give every member
// the same slot grid. Dynamic targets and wedges keep their own assignments.
const fixedRanks = (r) =>
  r.mode === 'move' &&
  Number.isFinite(r.cols) &&
  Number.isFinite(r.gap ?? 1) &&
  !r.wheel &&
  r.shape !== 'wedge' &&
  (!r.anchor || r.anchor === 'field') &&
  r.at?.every(Number.isFinite) &&
  Number.isFinite(r.face ?? 0)
export const rankTurn = (r) => fixedRanks(r) && (r.face ?? 0) % 360 !== 0

// Zero is a turn only for a continuing column that actually came from
// a rotated multi-rank move. Keep projecting on later decisions of this
// order: the depth and lateral order can still change during the turn.
function returningRanks(rule, group, members, previous, plan) {
  if (!fixedRanks(rule) || (rule.face ?? 0) % 360 !== 0) return false
  const prior = members[0].cmd
  if (!prior || !members.every((u) => u.cmd?.group === prior.group && u.cmd.column == null))
    return false
  if (prior.group === group) return members.every((u) => u.cmd.rankReturn)
  const old = plan.rules[prior.group]
  return prior.face !== 0 && rankTurn(old) && previous.get(prior.group).length > old.cols
}

// A single line can become several ranks when a detachment returns. Only
// permute the existing grid, after rule selection and before pace/feedback.
export function retainRanks(commands, own, rule) {
  if (
    rule.mode !== 'hold' ||
    !Number.isFinite(rule.cols) ||
    !Number.isFinite(rule.gap ?? 1) ||
    commands.length <= rule.cols ||
    rule.wheel ||
    rule.shape === 'wedge' ||
    (rule.anchor && rule.anchor !== 'field') ||
    !rule.at.every(Number.isFinite) ||
    !Number.isFinite(rule.face ?? 0)
  )
    return false

  const key = (c) => c.ox + '/' + c.oz
  const slots = new Map()
  for (const c of commands) {
    if (c.column != null || own.get(c.id).mounted) return false
    const { ox, oz, x, z } = c
    slots.set(key(c), { ox, oz, x, z })
  }
  const keep = [],
    arrivals = []
  for (const c of commands) {
    const prev = own.get(c.id).cmd
    if (prev?.group !== c.group) {
      arrivals.push(c)
      continue
    }
    // If the grid no longer contains every incumbent's slot, leave the
    // original assignment intact. Never partly apply a failed match.
    const slot = slots.get(key(prev))
    if (!slot || prev.column != null) return false
    keep.push([c, slot])
    slots.delete(key(prev))
  }
  if (!keep.length) return false
  const angle = commands[0].face
  const side = (u) => u.z * Math.cos(angle) - u.x * Math.sin(angle)
  const vacant = [...slots.values()].sort((a, b) => side(a) - side(b))
  arrivals.sort((a, b) => side(own.get(a.id)) - side(own.get(b.id)))
  arrivals.forEach((c, i) => keep.push([c, vacant[i]]))
  if (keep.every(([c, slot]) => key(c) === key(slot))) return false
  for (const [c, slot] of keep) Object.assign(c, slot)
  return true
}

// Give author tools the actual first failed gate, in execution order.
function rejection(r, u, ctx) {
  if (
    r.group !== '*' &&
    !(Array.isArray(r.group) ? r.group.includes(roles[u.role]) : r.group === roles[u.role])
  )
    return 'group'
  if (
    r.mobility &&
    !(r.mobility === 'mounted' ? u.mounted : r.mobility === 'foot' ? !u.mounted : u.unhorsed)
  )
    return 'mobility'
  if ('member' in r && r.member !== ctx.personal.tag) return 'member'
  if (r.slice && !(u.index >= r.slice[0] && u.index < r.slice[1])) return 'slice'
  if (ctx.time < (r.after ?? 0)) return 'after'
  if (ctx.time >= (r.until ?? Infinity)) return 'until'
  const w = r.when
  if (w) {
    if (ctx.danger > (w.danger ?? Infinity)) return 'when.danger'
    if (ctx.near > (w.near ?? Infinity)) return 'when.near'
    if (u.hp > (w.hp ?? Infinity)) return 'when.hp'
    if (ctx.own > (w.own ?? 50)) return 'when.own'
    if (ctx.foes > (w.foes ?? 50)) return 'when.foes'
  }
  if ('if' in r && !value(r.if, ctx)) return 'if'
  return null
}

// The classic engine calls decide with five arguments. Keep its original
// projection default; only the current simulator may opt into return turns.
export function decide(
  plan,
  allies,
  enemies,
  time,
  memory,
  slopes = false,
  rankTurns = true,
  allowReturn = false,
  trace,
  state,
  tables,
) {
  const lord = allies.find((u) => u.role === 5),
    enemy = enemies.find((u) => u.role === 5)
  const danger = Math.min(...enemies.map((e) => distance(lord, e)))
  const ctx = {
    lord,
    enemy,
    allies,
    enemies,
    time,
    danger,
    slopes: +slopes,
    own: allies.length,
    foes: enemies.length,
    memory,
  }
  if (state) {
    ctx.signals = signals(allies, state)
    ctx.claims = new Map()
    if (trace) trace.signals = Object.fromEntries(ctx.signals)
  }
  const vm = plan.planner ? begin(plan.planner, tables, trace, plan.rules.length) : null
  if (vm) ctx.vm = vm
  const previous = Map.groupBy(
    allies.filter((u) => u.cmd),
    (u) => u.cmd.column ?? u.cmd.group,
  )
  const status = new Map([...previous].map(([i, g]) => [i, feedback(g)]))
  const nearest = new Map(allies.map((u) => [u, Math.min(...enemies.map((e) => distance(u, e)))]))
  const enter = (u) => {
    ctx.near = nearest.get(u)
    ctx.prev = u.cmd?.group ?? -1
    ctx.squad = status.get(u.cmd?.column ?? ctx.prev)
    ctx.me = u
    if (state) ctx.personal = state[u.role][u.index]
    if (vm) vm.actor = vm.units.get(u)
  }
  const watches = trace?.members ?? (trace ? new Map([[trace.id, trace]]) : null)
  if (state && watches) {
    for (const u of allies) {
      const row = watches.get(u.id)
      if (row) row.personalBefore = structuredClone(state[u.role][u.index])
    }
  }
  execute(plan, ctx)
  const lower = vm ? numericLoop : null
  if (plan.planner?.team) runBlock(plan.planner.team, ctx, value, bounded, lower)
  if (vm && trace) vm.log.team = Object.fromEntries(vm.team)
  if (plan.unitProgram || vm)
    for (const u of allies) {
      if (vm) vm.units.set(u, { vars: new Map() })
      enter(u)
      if (plan.unitProgram) executeUnit(plan, ctx)
      if (plan.planner?.unit) runBlock(plan.planner.unit, ctx, value, bounded, lower)
      const row = watches?.get(u.id)
      if (vm && row) {
        row.planner ??= {}
        if (plan.planner.feedback)
          row.feedback = {
            lastDamage: u.lastDamage,
            lastHorseDamage: u.lastHorseDamage,
            lastHits: u.lastHits,
          }
        row.planner.unit = Object.fromEntries(vm.actor.vars)
        row.planner.order = vm.actor.order
        if (vm.actor.choices) row.planner.choices = vm.actor.choices
        if (vm.actor.prefer !== undefined) row.planner.prefer = vm.actor.prefer
        if (vm.actor.published) row.planner.published = Object.fromEntries(vm.actor.published)
      }
    }
  const param = (expr, min, max) => Math.max(min, Math.min(max, value(expr, ctx)))
  if (watches) for (const row of watches.values()) row.rules = []
  const groups = new Map(),
    out = []
  const assigned = new Map(),
    allocations = new Map()
  const remaining = vm?.pending ? new Map() : null
  function offer(i, r, roster, quota, round) {
    const stage = round ? { round: round + 1 } : {}
    if (quota <= 0) {
      remaining?.set(i, 0)
      if (watches)
        for (const u of roster)
          if (!assigned.has(u))
            watches.get(u.id)?.rules.push({ rule: i, ...stage, rejected: 'quota', quota })
      return
    }
    const candidates = []
    for (const u of roster) {
      if (assigned.has(u)) continue
      enter(u)
      const selected = vm?.actor.order
      const rejected =
        !round && selected !== undefined && selected !== i ? 'order' : rejection(r, u, ctx)
      if (rejected) {
        watches?.get(u.id)?.rules.push({ rule: i, ...stage, rejected })
        continue
      }
      candidates.push({ u, rank: 'priority' in r ? value(r.priority, ctx) : 0 })
    }
    if ('quota' in r) {
      if (round) allocations.get(i).candidates += candidates.length
      else allocations.set(i, { quota, candidates: candidates.length })
    }
    remaining?.set(i, quota - Math.min(quota, candidates.length))
    if (candidates.length > quota) candidates.sort((a, b) => b.rank - a.rank)
    for (const { u } of candidates.slice(0, quota)) assigned.set(u, i)
    if (watches)
      for (const [position, { u, rank }] of candidates.entries()) {
        const row = watches.get(u.id)
        if (!row) continue
        const accepted = position < quota
        row.rules.push({
          rule: i,
          ...stage,
          candidates: candidates.length,
          quota,
          priority: rank,
          position,
          ...(accepted ? { selected: true } : { rejected: 'priority/quota' }),
        })
        if (accepted) row.winner = i
      }
  }
  // Ordinary matching, legacy single orders and all first choices compete
  // together. Quotas are evaluated once and never reset between rounds.
  for (const [i, r] of plan.rules.entries()) {
    if (assigned.size === allies.length) break
    const quota = 'quota' in r ? Math.min(50, Math.floor(value(r.quota, ctx))) : 50
    offer(i, r, allies, quota, 0)
  }
  if (remaining && assigned.size < allies.length) {
    let pending = allies.filter((u) => !assigned.has(u) && vm.units.get(u).choices)
    for (let round = 1; pending.length; round++) {
      const proposals = new Map()
      const next = []
      for (const u of pending) {
        if (assigned.has(u)) continue
        const choices = vm.units.get(u).choices
        const i = choices[round]
        if (i === undefined || i === -1) continue
        if (!proposals.has(i)) proposals.set(i, [])
        proposals.get(i).push(u)
        if (round + 1 < choices.length) next.push(u)
      }
      // Disjoint, roster-ordered groups. No candidate is evaluated twice
      // for the same rule, even if a computed list contains duplicates.
      for (const [i, roster] of proposals) offer(i, plan.rules[i], roster, remaining.get(i), round)
      pending = next
    }
  }
  // Preserve original roster order for formation geometry and replay histories.
  for (const u of allies) {
    const i = assigned.get(u)
    if (i === undefined) continue
    if (!groups.has(i)) groups.set(i, [])
    groups.get(i).push(u)
  }
  // Quota, ranking, assignment and rule identity have already been
  // resolved. Mixed commands now fit two queues, without another AI turn.
  const columns = []
  const layout = new Map()
  for (const [group, g] of groups) {
    const r = plan.rules[group]
    const width = r.cols === undefined ? null : Math.floor(param(r.cols, 1, 50))
    const gap = r.gap === undefined ? null : param(r.gap, 0.8, 5)
    layout.set(group, { width, gap })
    const mixed =
      g[0].unhorsed !== undefined && g.some((u) => u.mounted) && g.some((u) => !u.mounted)
    if (!mixed) columns.push([group, g, 0])
    else {
      const mounted = g.filter((u) => u.mounted)
      columns.push([group, mounted, 0])
      const cols = width ?? mounted.length
      const rows = Math.ceil(mounted.length / cols)
      const interval = gap ?? 1.82
      let rear = (rows - 1) * interval
      if (r.shape === 'wedge') {
        for (let row = 0; row < rows; row++) {
          const n = Math.min(cols, mounted.length - row * cols)
          rear = Math.max(rear, (row + 0.34 * (n - 1)) * interval)
        }
      }
      columns.push([group, g.filter((u) => !u.mounted), 2.05 + rear])
    }
  }
  for (const [group, g, trail] of columns) {
    let r = plan.rules[group]
    // Stable lateral order when casualties leave holes or a detachment joins another.
    const first = g[0]
    enter(first)
    let bearing = ((value(r.face ?? 0, ctx) % 360) * Math.PI) / 180
    if (r.wheel) {
      const prev =
        g.find((u) => u.cmd?.group === group)?.cmd?.face ??
        first.cmd?.face ??
        (first.face * Math.PI) / 180
      const delta = Math.atan2(Math.sin(bearing - prev), Math.cos(bearing - prev))
      const limit = (r.wheel * Math.PI) / 360
      bearing = prev + Math.max(-limit, Math.min(limit, delta))
    }
    let side = (u) => u.z * Math.cos(bearing) - u.x * Math.sin(bearing)
    const { width, gap } = layout.get(group)
    const cols = width ?? g.length
    // Roster order can send the near half through the far half on a turn.
    // Use the existing rank projection without changing the commanded angle.
    const footRanks = rankTurns && cols < g.length && g.every((u) => !u.mounted)
    const returning =
      allowReturn && footRanks && !trail && returningRanks(r, group, g, previous, plan)
    const turning = footRanks && (rankTurn(r) || returning)
    if ((r.wheel || turning) && cols < g.length) {
      const depth = (u) => u.x * Math.cos(bearing) + u.z * Math.sin(bearing)
      g.sort((a, b) => depth(b) - depth(a))
      for (let i = 0; i < g.length; i += cols) {
        const row = g.slice(i, i + cols).sort((a, b) => side(a) - side(b))
        g.splice(i, row.length, ...row)
      }
    } else if (r.at && cols >= g.length) g.sort((a, b) => side(a) - side(b))
    let preferred = enemies.filter((e) => roles[e.role] === r.target)
    let pool = preferred.length ? preferred : enemies
    let spacing = gap ?? (g.some((u) => u.mounted ?? u.role >= 3) ? 1.82 : 1.21)
    g.forEach((u, i) => {
      enter(u)
      let a = r.wheel || u === first ? bearing : ((value(r.face ?? 0, ctx) % 360) * Math.PI) / 180,
        c = Math.cos(a),
        s = Math.sin(a)
      const limit = 'targetLimit' in r ? Math.floor(param(r.targetLimit, 1, 50)) : 0
      const requested = vm?.actor.prefer
      let bestMatch = false
      let best = Infinity,
        bestTier = Infinity,
        target
      const watched = watches?.get(u.id)
      if (watched) {
        watched.sequence = out.length
        if (state) watched.layout = { cols, gap: spacing, trail, targetLimit: limit }
        watched.pool = []
        watched.preferred = preferred.length
        watched.scoring = 'score' in r ? 'score' : r.target === 'weak' ? 'weak' : 'nearest'
      }
      for (let e of pool) {
        ctx.it = e
        const n =
          'score' in r
            ? value(r.score, ctx)
            : r.target === 'weak'
              ? e.hp + distance(u, e) * 0.5
              : distance(u, e) - (u.cmd?.target === e.id ? 0.35 : 0)
        // Prefer candidates with space. Once full, choose the least overbooked
        // tier, then the same score and stable roster tie-break as before.
        const claims = ctx.claims?.get(e.id) ?? 0
        const tier = limit && claims >= limit ? claims - limit + 1 : 0
        if (watched) watched.pool.push({ id: e.id, score: n, ...(state ? { claims, tier } : {}) })
        const match = requested !== undefined && requested === e.slot
        if (tier < bestTier || (tier === bestTier && (match !== bestMatch ? match : n < best))) {
          bestMatch = match
          bestTier = tier
          best = n
          target = e
        }
      }
      if (watched && requested !== undefined) {
        watched.preference = {
          slot: requested,
          selected: target.slot,
          reason: bestMatch
            ? 'matched'
            : requested === -1
              ? 'disabled'
              : requested < 0 || requested >= 50
                ? 'invalid-slot'
                : !enemies.some((e) => e.slot === requested)
                  ? 'absent'
                  : !pool.some((e) => e.slot === requested)
                    ? 'outside-pool'
                    : 'higher-tier',
        }
      }
      if (limit) ctx.claims.set(target.id, (ctx.claims.get(target.id) ?? 0) + 1)
      let row = Math.floor(i / cols),
        dz = ((i % cols) - (Math.min(cols, g.length - row * cols) - 1) / 2) * spacing,
        dx = -row * spacing - (r.at ? trail : 0)
      if (r.shape === 'wedge') dx -= Math.abs(dz) * 0.68
      const ox = round(dx * c - dz * s),
        oz = round(dx * s + dz * c)
      let anchor = r.anchor === 'lord' ? lord : r.anchor === 'target' ? target : null
      let x = r.at ? value(r.at[0], ctx) + (anchor?.x ?? 0) : target.x
      let z = r.at ? value(r.at[1], ctx) + (anchor?.z ?? 0) : target.z
      const kitPolicy = r.kitByRole?.[roles[u.role]] ?? r.kitPolicy
      out.push({
        id: u.id,
        group,
        ...(returning ? { rankReturn: true } : {}),
        ...(trail ? { column: group + columnStride(plan) } : {}),
        ...allocations.get(group),
        ox,
        oz,
        mode: r.mode,
        ...(kitPolicy ? { kitPolicy } : {}),
        face: a,
        target: target.id,
        x: x + (r.at ? ox : 0),
        z: z + (r.at ? oz : 0),
        ignore: param(r.ignore ?? (r.target ? 2.2 : 0), 0, 60),
        range: param(r.range ?? 13, 1, 24),
        leash: param(r.leash ?? 3.3, 0, 40),
      })
    })
  }
  // Membership changes become visible together on the next beat.
  if (state)
    for (const u of allies) {
      const entry = state[u.role][u.index]
      const tag = plan.rules[assigned.get(u)]?.assign
      if (tag !== undefined) entry.tag = tag
      const row = watches?.get(u.id)
      if (row) row.personalAfter = structuredClone(entry)
    }
  if (vm?.pending) commitPublications(vm)
  return out
}
