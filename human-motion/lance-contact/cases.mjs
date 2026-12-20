export function passing(trials, side) {
  const input = structuredClone(trials.rideThrough.input)
  input.ticks = 42
  const h = side * 0.35,
    z = 0.05,
    d = 8
  input.red = [[3, -d, 0, 0, { speed: 7.6, vx: 7.6, run: 10, straight: 10, level: 11 }]]
  input.blue = [
    [
      3,
      0,
      z * side,
      h,
      { speed: 7.6, vx: -7.6 * Math.cos(h), vz: -7.6 * Math.sin(h), level: 11, run: 10, straight: 10 },
    ],
  ]
  input.rules[1].rules[1] = {
    group: '*',
    mode: 'move',
    at: [24 * Math.cos(h), 24 * Math.sin(h) - z * side],
    face: h,
  }
  return input
}

export const originals = [
  'lineCav',
  'point',
  'horseFront',
  'opposed',
  'horseSide',
  'charge',
  'rideThrough',
  'checked',
]
export function cases(trials) {
  const stock = originals.map((key) => ({ key, id: 0 }))
  const cases = stock.concat(
    stock.map((c) => ({ ...c, reverse: true, id: trials[c.key].input.blue.length + 1 })),
  )
  for (const side of [1, -1]) cases.push({ key: 'rideThrough', id: 0, side, input: passing(trials, side) })
  for (const [key, id] of [
    ['opposed', 2],
    ['crossRide', 0],
    ['crossRide', 2],
    ['rushCav', 0],
    ['rushCav', 1],
    ['rushCav', 2],
    ['trot', 0],
    ['pell', 0],
    ['horseAway', 0],
    ['lineCav', 1],
    ['lineCav', 2],
  ])
    cases.push({ key, id })
  for (const key of ['point', 'pell'])
    for (let id = 1; id <= 5; id++) {
      const input = structuredClone(trials[key].input)
      input.red.unshift(...Array.from({ length: id }, (_, j) => [0, -22, j * 2, 0, { ready: 999 }]))
      cases.push({ key, id, input })
    }
  return cases
}

export function contact(trial, id) {
  const event = trial.notes.find(
    (n) => n.id === id && n.field && n.hit?.t > 0 && ['charge', 'point'].includes(n.mode),
  )
  if (!event) throw Error('No lance contact for ' + id)
  const field = trial.tape.seek(event.tick).units[id].field
  return { event, field }
}

export function shots(trials) {
  const full = {
    key: 'opposed',
    id: 0,
    az: -0.12,
    el: 0.14,
    x: 1.6,
    y: 1.55,
    width: 7.3,
    pre: 4,
    post: 6,
    speed: 0.19,
  }
  return [
    { ...full, title: '正面对冲', subtitle: '平枪到顶停', pair: true, width: 8.15, wide: true },
    {
      ...full,
      key: 'rideThrough',
      shape: '马颈',
      title: '对冲特写',
      subtitle: '枪尖与对方马颈',
      x: 2.75,
      y: 1.65,
      z: 0.1,
      az: -0.14,
      el: 0.24,
      width: 1.65,
      pre: 1.35,
      post: 0.8,
      speed: 0.055,
    },
    {
      ...full,
      key: 'rideThrough',
      input: passing(trials, 1),
      wide: true,
      title: '斜向穿越',
      subtitle: '向左交错后收枪',
      variantName: '左偏',
      pair: true,
      el: 0.57,
      az: -0.29,
      width: 7.45,
      pre: 4.2,
      post: 12.5,
      speed: 0.24,
    },
    {
      ...full,
      key: 'rideThrough',
      input: passing(trials, -1),
      wide: true,
      title: '反向穿越',
      subtitle: '转身时让开马颈',
      variantName: '右偏',
      pair: true,
      el: 0.97,
      az: -0.14,
      width: 6.15,
      pre: 2.6,
      post: 11.6,
      speed: 0.22,
    },
    {
      ...full,
      key: 'point',
      title: '低速骑枪',
      subtitle: '原地蓄势与前送',
      az: -0.08,
      el: 0.15,
      x: 1.06,
      y: 1.62,
      width: 5.65,
      pre: 5.9,
      post: 6.2,
      speed: 0.14,
    },
    {
      ...full,
      key: 'point',
      shape: '躯干',
      title: '刺枪特写',
      subtitle: '首次接触与偏角',
      az: -0.36,
      el: 0.25,
      x: 2.7,
      y: 1.5,
      width: 2.05,
      z: 0.17,
      pre: 1.08,
      post: 0.88,
      speed: 0.035,
    },
    {
      ...full,
      key: 'trot',
      title: '短助跑出枪',
      subtitle: '枪杆先触及对手',
      az: -0.42,
      el: 0.59,
      x: 1.1,
      y: 1.56,
      width: 5.7,
      pre: 5.1,
      post: 7.6,
      speed: 0.14,
    },
    {
      ...full,
      key: 'trot',
      title: '握枪侧特写',
      subtitle: '右臂与护手净空',
      az: -0.36,
      el: 0.67,
      x: 0.39,
      y: 1.63,
      z: 0.24,
      width: 2.87,
      detail: true,
      pause: 50,
      pre: 2.3,
      post: 8.2,
      speed: 0.12,
    },
  ]
}
