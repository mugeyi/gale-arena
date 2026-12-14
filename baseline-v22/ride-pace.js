// Each surviving lance rider belongs to a single phase on every tick.
// Follow the first sustained crowd exposure per rider, including censored runs.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const read = (f) => JSON.parse(readFileSync(f + '.json'))
const round = (x) => +x.toFixed(6)
const bucketNames = ['crowd', 'near', 'middle', 'far']
const fresh = () =>
  Object.fromEntries(
    bucketNames.map((k) => [k, { n: 0, speed: 0, fast: 0, waiting: 0, slow: 0, walking: 0 }]),
  )
async function run(version) {
  const root = version === 'v21' ? './baseline-v21/' : './'
  const { init, step, hz } = await import(root + 'sim.js')
  const { presets, plans } = await import(root + 'orders.js')
  assert.equal(hz, 20)
  const speed = read('research/speed-' + version).samples
  const fixtures = read('ride-v22/traffic-' + version).rows
  const games = [],
    firsts = []
  let riders = 0
  for (const { seed, i, j, field, result } of fixtures) {
    const b = init(seed, plans[i], plans[j], presets[field])
    const rows = fresh()
    const mounts = b.units.filter((u) => u.k === 3).map((u) => ({ u, streak: 0, escape: 0, pace: 0 }))
    riders += mounts.length
    while (!b.result) {
      step(b)
      for (const m of mounts) {
        const { u } = m
        const f = m.first
        if (!u.hp) {
          if (f && !f.end) {
            f.end = 'death'
            f.until = b.tick
          }
          continue
        }
        let gap = Infinity,
          nearby = 0
        for (const v of b.units)
          if (v.hp && v !== u) {
            const d2 = (v.x - u.x) ** 2 + (v.z - u.z) ** 2
            if (d2 < 2.8 ** 2) nearby++
            if (v.team !== u.team) gap = Math.min(gap, d2)
          }
        const label = gap < 9 ? (nearby >= 4 ? 'crowd' : 'near') : gap <= 144 ? 'middle' : 'far'
        const row = rows[label]
        const s = Math.hypot(u.vx, u.vz)
        row.n++
        row.speed += s
        row.fast += +(s >= 5.8)
        row.waiting += +(u.wanted < 1)
        row.slow += +(s < 0.5)
        row.walking += +(u.wanted >= 1 && s < 0.5)
        if (!f) {
          m.streak = label === 'crowd' ? m.streak + 1 : 0
          if (m.streak > hz) {
            m.first = {
              seed,
              i,
              j,
              field,
              id: u.id,
              team: u.team,
              at: b.tick,
              mode: u.cmd?.mode,
              clear: null,
              fast: null,
              end: null,
              until: null,
            }
            firsts.push(m.first)
          }
        } else if (!f.end) {
          const forward = Math.min(u.speed, u.sign * (Math.cos(u.a) * u.vx + Math.sin(u.a) * u.vz))
          m.escape = gap > 16 ? m.escape + 1 : 0
          m.pace = gap > 16 && forward >= 5.8 ? m.pace + 1 : 0
          if (m.escape >= hz / 2) f.clear ??= b.tick
          if (m.pace >= hz / 2) f.fast ??= b.tick
          if (b.tick - f.at >= 10 * hz) {
            f.end = 'observed'
            f.until = b.tick
          }
        }
      }
    }
    assert.deepEqual(b.result, result)
    for (const { first } of mounts)
      if (first && !first.end) {
        first.end = 'finish'
        first.until = b.tick
      }
    games.push({ i, j, seed, field, result, rows })
  }
  const sum = fresh()
  for (const { rows } of games)
    for (const label of bucketNames)
      for (const key of Object.keys(rows[label])) sum[label][key] += rows[label][key]
  const all = Object.values(sum).reduce((s, r) => s + r.n, 0)
  const total = Object.values(sum).reduce((s, r) => s + r.speed, 0)
  const fast = Object.values(sum).reduce((s, r) => s + r.fast, 0)
  const crowd = sum.crowd.n
  assert.equal(all, speed['lance.all'].n)
  assert.equal(crowd, speed['lance.crowd'].n)
  assert.equal(crowd + sum.near.n, speed['lance.close'].n)
  assert.equal(fast, speed['lance.all'].atPace)
  assert.equal(+(total / all).toFixed(3), speed['lance.all'].mean)
  for (const r of Object.values(sum)) {
    r.p = r.n / all
    r.v = r.speed / r.n
  }
  const follow = { riders, count: firsts.length }
  for (const end of ['death', 'finish', 'observed', 'all']) {
    const list = firsts.filter((f) => end === 'all' || f.end === end)
    follow[end] = {
      n: list.length,
      clear: list.filter((f) => f.clear).length,
      fast: list.filter((f) => f.fast).length,
    }
  }
  for (const f of firsts) {
    assert(f.until >= f.at && f.until - f.at <= 200)
    if (f.fast) assert(f.clear && f.clear <= f.fast && f.fast <= f.until)
  }
  return { version, all, mean: total / all, fast, phases: sum, follow, games, firsts }
}
const before = await run('v21')
const after = await run('v22')
const parts = bucketNames.map((k) => {
  const a = before.phases[k],
    b = after.phases[k]
  const speed = ((a.p + b.p) / 2) * (b.v - a.v)
  const time = ((b.v + a.v) / 2) * (b.p - a.p)
  return { k, speed, time, delta: time + speed }
})
const speed = parts.reduce((s, r) => s + r.speed, 0)
const time = parts.reduce((s, r) => s + r.time, 0)
const delta = after.mean - before.mean
assert(Math.abs(speed + time - delta) < 1e-10)
const split = { speed, time, delta, parts }
for (const d of [before, after]) {
  console.log(d.version, d.mean, d.follow)
  console.table(
    Object.fromEntries(
      bucketNames.map((k) => {
        const r = d.phases[k]
        return [
          k,
          {
            share: round(r.p),
            speed: round(r.v),
            waiting: round(r.waiting / r.n),
            slow: round(r.slow / r.n),
            walking: round(r.walking / r.n),
          },
        ]
      }),
    ),
  )
}
console.log(split)
writeFileSync('ride-v22/pace.json', JSON.stringify({ before, after, split }, null, 2) + '\n')
