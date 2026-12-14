// Reproducible close views. Full initial health, no forced damage or animation.
import { init, step } from './sim.js'
import { mountRules } from './cavalry.js'
import { roles, labels } from './orders.js'
const chapters = [
  ['unseat', 3, '撞阵后步战', 1, 3, -18, 41, 'strike', '步战命中'],
  ['sidearm', 3, '起身后持盾', 0, 1, -10, 112, 'cut', '步战命中'],
  ['groundbow', 4, '离鞍后回弓', 0, 1, -10, 117, 'fire', '步射'],
  ['commander', 5, '主帅失马', 0, 1, -10, 114, 'strike', '步战命中'],
  ['loose', 4, '无主马退场', 1, 3, -10, 80, 'mount-loose', '离场'],
]
export function mountDrill(name = 'unseat') {
  const [, k, , other, n, x] = chapters.find((c) => c[0] === name)
  const g = roles[k],
    foe = roles[other]
  const candidate = {
    name: '赤旌接阵',
    rules: [
      ...(k === 4 ? [{ group: g, mode: 'move', at: [0, 0], until: 2 }] : []),
      {
        group: g,
        mode: 'attack',
        kitPolicy: name === 'sidearm' || name === 'groundbow' ? 'auto' : 'preferPrimary',
      },
    ],
  }
  const withdraw = name === 'groundbow'
  const target = {
    name: '苍羽守阵',
    rules: [
      {
        group: foe,
        mode: 'hold',
        at: [0, 0],
        gap: 1.2,
        cols: n,
        leash: 0.1,
        ...(withdraw ? { until: 7 } : {}),
      },
      ...(withdraw ? [{ group: foe, mode: 'move', at: [-28, 0] }] : []),
    ],
  }
  const group = (role, count) => [0, 1, 2, 3, 4].map((i) => (i === role ? count : 0))
  const b = init(
    17,
    candidate,
    target,
    group(k, 1),
    group(other, n),
    false,
    false,
    true,
    true,
    false,
    mountRules,
  )
  Object.assign(b.units[0], { x, z: 0 })
  for (let i = 0; i < n; i++)
    Object.assign(b.units[(k === 5 ? 1 : 2) + i], { x: 0, z: (i - (n - 1) / 2) * 1.2 })
  return b
}
function sample([name, k, label, defender, n, x, from, kind, tag]) {
  const b = mountDrill(name)
  while (!b.result && b.tick < 255) step(b)
  const u = b.units[0],
    m = b.mounts[0]
  const loose = !!m.loose
  const seek = b.events.find((e) => e[0] > u.up && e[1].startsWith(kind) && e[2] === 0)
  if (!seek || !m.exit || (!loose && !u.up)) throw Error('No mounted sequence ' + name)
  const tick = loose ? m.exit + 20 : seek[0]
  const to = loose ? m.exit + 49 : tick + 18
  return {
    name,
    k,
    mount: true,
    title: labels[k] + ' · ' + label,
    defender,
    n,
    from,
    tick,
    tag,
    exit: m.exit,
    up: u.up,
    loose,
    cueTick: m.exit,
    cueLabel: loose ? '阵亡' : '失马',
    cueFrame: (m.exit - from) * 6,
    before: (tick - from) * 6,
    length: (to - from) * 6,
  }
}
export const mountChapters = () => chapters.map(sample)
export function mountCaption(c, t, b) {
  const u = b.units[0]
  if (t < c.exit) return u.kit ? '剑盾在手' : '骑乘'
  if (c.loose) return t < c.exit + 12 ? '骑手阵亡' : '无主马退场'
  if (t < c.exit + 11) return '离鞍'
  if (t < c.exit + 17) return '落地'
  if (t < c.up) return '起身中'
  if (t >= c.tick) return c.tag
  if (u.pending) return '收剑回弓'
  return u.k === 4 && !u.kit ? '步行拉弓' : '恢复步战'
}
