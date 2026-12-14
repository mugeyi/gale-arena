import { plans, roster } from '../orders.js'
import { local, sites } from '../m45-terrain-study/shape.mjs'
const P = (u, v = 0) => local(sites[0], u, v).map((x) => +x.toFixed(6))
const flip = (p) => p.map((x) => -x)
const hold = (group, at, until = 120, extra = {}) => ({ group, mode: 'hold', at, until, leash: 1, ...extra })
const move = (group, at, until = 120, extra = {}) => ({ group, mode: 'move', at, until, ...extra })
const attack = { group: '*', mode: 'attack' }
const own = hold('lord', [-52, 0])
function post(name, rules) {
  return { name, rules: [...rules, own, attack] }
}
const redBow = [P(8), P(9, 8), [-40, 10]]
const targets = [P(-8), P(-9, 8), [-24, 10]]
const single = (i, target, at, until = 120) =>
  hold('bow', at, until, { slice: [i, i + 1], face: i < 2 ? 180 : 0, target, ignore: 0 })
const samples = [
  {
    name: 'window',
    ticks: 360,
    slopes: false,
    positions: [
      [...redBow, P(8, -3), [-52, 0]],
      [...targets, P(-8, -3), [52, 0]],
    ],
    counts: [
      [0, 0, 3, 0, 1],
      [2, 1, 0, 1, 0],
    ],
    plans: [
      post('试射转位', [
        single(0, 'guard', redBow[0], 6),
        single(0, 'guard', P(-6, 14)),
        single(1, 'guard', redBow[1]),
        single(2, 'pike', redBow[2]),
        hold('rider', P(8, -3), 120, { face: 180, target: 'lance' }),
      ]),
      post('横移目标', [
        ...targets.slice(0, 2).map((p, i) => hold('guard', flip(p), 120, { slice: [i, i + 1] })),
        move('pike', [24, -28]),
        hold('lance', flip(P(-8, -3))),
      ]),
    ],
  },
  {
    name: 'pass',
    ticks: 440,
    slopes: true,
    counts: [
      [14, 10, 0, 4, 3],
      [3, 4, 0, 2, 0],
    ],
    plans: [
      post('双列跨坡', [
        hold('guard', [-15, 6], 120, { cols: 14 }),
        hold('pike', [-18, 10], 120, { cols: 10 }),
        move('lance', [-12, 12], 6, { cols: 4 }),
        { group: 'lance', mode: 'attack', target: 'guard' },
        move('rider', [-12, ['if', ['>', ['height', -32, 10], 2], -24, -21]], 6),
        { group: 'rider', mode: 'kite', range: 14 },
      ]),
      post('对向成阵', [hold('guard', [4, -10]), hold('pike', [0, -15]), hold('lance', [8, 22])]),
    ],
  },
  {
    name: 'volley',
    ticks: 420,
    slopes: false,
    counts: [
      [0, 0, 36, 0, 0],
      [0, 0, 36, 0, 0],
    ],
    positions: [1, -1].map((side) => [
      ...Array.from({ length: 36 }, (_, i) =>
        P(side * (8 + Math.floor(i / 12) * 1.15), ((i % 12) - 5.5) * 1.25),
      ),
      [-52 * side, 0],
    ]),
    plans: [1, -1].map((side) =>
      post(side > 0 ? '密射甲' : '密射乙', [
        hold('bow', side === 1 ? P(8) : flip(P(-8)), 120, { cols: 12, gap: 1.25, face: -172.875 }),
      ]),
    ),
  },
]
function open(name, rules) {
  const p = structuredClone(plans[0])
  // One prev comparison in the inherited lance return rule.
  const old = p.rules[4].if
  if (!JSON.stringify(old).includes('["=","prev",4]')) throw Error('parent')
  p.rules[4].if = JSON.parse(
    JSON.stringify(old).replace('["=","prev",4]', '["=","prev",' + (4 + rules.length) + ']'),
  )
  return { name, program: p.program, rules: [...rules, ...p.rules] }
}
function approach(z) {
  return open(z === -10 ? '沿脊直进' : '脊肩转进', [
    hold('guard', [10, z], 24, { cols: 7 }),
    hold('guard', [24, -10], 38, { cols: 7 }),
    hold('pike', [20, -9], 38, { cols: 6 }),
    hold('bow', [17, -7], 38, { cols: 10 }),
    hold('lord', [4, -3], 38),
    move('lance', [7, 23], 12),
    hold('rider', [15, -21], 32),
  ])
}
function battery(time) {
  return open(time === 34 ? '背坡转射' : '提前转射', [
    hold('bow', [-40, 9], time, { cols: 10 }),
    hold('bow', [-31, 0], 43, { cols: 10 }),
    hold('guard', [-36, 8], 38, { cols: 7 }),
    hold('pike', [-35, 16], 38, { cols: 6 }),
    hold('lord', [-46, 3], 38),
    hold('lance', [-23, 26], 25),
    hold('rider', [-24, -15], 32),
  ])
}
const quiet = open('相持反推', [
  hold('guard', [-27, 10], 45),
  hold('pike', [-29, 15], 45),
  hold('bow', [-39, 10], 45),
  hold('lord', [-46, 6], 45),
  hold('lance', [-18, 26], 29),
  hold('rider', [-16, -20], 23),
])
export function inputs() {
  const rows = [],
    seed = 83031467
  for (const item of samples)
    for (const [map, cover, base] of [
      ['A', false, true],
      ['A', false, false],
      ['C1', false, false],
      ['C1', true, false],
    ])
      rows.push({
        ...item,
        key: item.name + '-' + (base ? 'base' : map + +cover),
        seed: 17,
        map,
        base,
        cover,
        swap: false,
      })
  function pair(name, a, b, map, slopes, cover) {
    for (const swap of [false, true])
      rows.push({
        name,
        key: name + '-' + map + +slopes + +cover + (swap ? 'b' : 'a'),
        plans: swap ? [b, a] : [a, b],
        counts: [roster, roster],
        map,
        slopes,
        cover,
        swap,
        seed,
        ticks: 2400,
      })
  }
  for (const map of ['A', 'C1'])
    for (const slopes of [false, true])
      for (const cover of [false, true]) pair('main', approach(-10), battery(34), map, slopes, cover)
  for (const cover of [false, true]) {
    pair('route', approach(3), battery(34), 'C1', true, cover)
    pair('shift', approach(-10), battery(28), 'C1', true, cover)
    rows.push({
      key: 'quiet-' + +cover,
      name: 'quiet',
      plans: [quiet, quiet],
      counts: [roster, roster],
      map: 'C1',
      slopes: true,
      cover,
      seed: 73024193,
      swap: false,
      ticks: 2400,
    })
  }
  return rows
}
