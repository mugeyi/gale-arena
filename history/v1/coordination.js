import { init, step, hz } from './classic.js'
import { plans } from './orders.js'
import { readFileSync, writeFileSync } from 'node:fs'
const previous = JSON.parse(readFileSync('baseline-v4/plans.json'))
function inspect(plan, j, seed) {
  const b = init(seed, plan, previous[j])
  let rows = [],
    firstLoss = {},
    firstHit = null,
    firstBow = null,
    isolated = 0,
    contacts = 0,
    last = 0
  const near = (a, c) => Math.hypot(a.x - c.x, a.z - c.z)
  while (!b.result && b.tick < 20 * hz) {
    step(b)
    const own = b.units.filter((u) => !u.team && u.hp)
    for (let i = last; i < b.events.length; i++) {
      const [t, kind, id, to, n] = b.events[i],
        u = b.units[id],
        v = b.units[to]
      if (kind === 'death' && !u.team) firstLoss[u.k] ??= t / hz
      if (kind === 'fire' && !u.team && u.k === 2) firstBow ??= t / hz
      if (n && !v.team && v.k === 5) firstHit ??= t / hz
      if (n && !v.team && [3, 4].includes(v.k) && t <= 20 * hz) {
        contacts++
        if (!own.some((a) => a.k < 3 && near(a, v) <= 12)) isolated++
      }
    }
    last = b.events.length
    if (b.tick % (5 * hz) === 0 || b.result) {
      const byRole = Array.from({ length: 6 }, (_, k) => own.filter((u) => u.k === k))
      rows.push([
        b.tick / hz,
        own.length,
        b.units.filter((u) => u.team && u.hp).length,
        ...byRole.map((a) => a.length),
        ...byRole.map((a) => (a.length ? Math.round(a.reduce((x, u) => x + u.x, 0) / a.length) : null)),
      ])
    }
  }
  return { seed, j, firstLoss, firstHit, firstBow, isolated, contacts, rows, ...b.result }
}

const results = []
for (const [version, plan] of [
  ['v4', previous[0]],
  ['v5', plans[0]],
])
  for (const j of [1, 2, 3]) {
    const matches = Array.from({ length: 12 }, (_, i) => inspect(plan, j, 21 + i))
    const total = (f) => matches.reduce((s, m) => s + f(m), 0)
    const summary = {
      version,
      j,
      isolated: total((m) => m.isolated),
      contacts: total((m) => m.contacts),
      riders: total((m) => m.rows.at(-1)[7]),
      lances: total((m) => m.rows.at(-1)[6]),
      own: total((m) => m.rows.at(-1)[1]),
      foes: total((m) => m.rows.at(-1)[2]),
    }
    console.log(summary)
    results.push({ summary, matches })
  }
writeFileSync(
  'coordination.json',
  JSON.stringify(
    {
      columns: [
        'seconds',
        'own',
        'foes',
        'guard',
        'pike',
        'bow',
        'lance',
        'rider',
        'lord',
        'guardX',
        'pikeX',
        'bowX',
        'lanceX',
        'riderX',
        'lordX',
      ],
      results,
    },
    null,
    2,
  ),
)


