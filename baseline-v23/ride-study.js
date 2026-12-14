// Replays the same inputs against the snapshot of v21 and the active rules.
// Speed always means displacement after the collision solver, in map metres per second.
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const old = process.argv.includes('--v21')
const root = old ? './baseline-v21/' : './'
const { init, step, hz } = await import(root + 'sim.js')
const { actual } = await import(root + 'conditions.js')
const { plans, roles, presets } = await import(root + 'orders.js')
const round = (x) => +x.toFixed(3)
const mean = (xs) => round(xs.reduce((s, n) => s + n, 0) / Math.max(1, xs.length))
const idle = { name: 'idle', rules: [{ group: 'rider', mode: 'hold', at: [0, 0] }] }
const attack = { name: 'advance', rules: [{ group: '*', mode: 'attack' }] }
const only = (k) => Array.from({ length: 5 }, (_, i) => +(i === k))
const single = (k, kind) => {
  const turn = kind === 'turn',
    engage = kind === 'engage'
  const red = engage
    ? attack
    : {
        name: 'track',
        rules: [
          { group: roles[k], mode: 'move', at: [50, 0], until: turn ? 3.5 : 120 },
          { group: roles[k], mode: 'move', at: [-22, 42] },
        ],
      }
  const b = init(17, red, idle, only(k), only(0)),
    u = b.units[0],
    v = b.units[2]
  Object.assign(u, { x: -44, z: 0 })
  Object.assign(v, { x: engage ? 0 : 61, z: 0 })
  Object.assign(b.units[1], { x: -56, z: -32 })
  const track = [],
    samples = {},
    times = {}
  let first = null
  if (turn) {
    const base = single(k, 'line')
    red.rules[1].at[0] = -44 + base.samples['3.5s'].path
  }
  for (let t = 1; t <= 210; t++) {
    step(b)
    const speed = round(actual(u))
    const a = { tick: t, speed, path: round(u.path), yaw: round(u.a), run: round(u.run), wind: u.wind }
    track.push(a)
    if (t % 10 === 0 && t <= 120) samples[t / hz + 's'] = a
    if (!engage && !turn)
      for (const at of [10, 20, 40]) if (!times[at] && u.path >= at) times[at] = t / hz
    const hit = b.events.find((e) => e[2] === 0 && e[4] > 0)
    if (hit && !first) first = { ...a, attack: hit[1], damage: hit[4] }
  }
  const corner = track.slice(70, 110)
  return {
    k,
    kind,
    samples,
    times,
    first,
    cruise: mean(track.slice(70, 100).map((v) => v.speed)),
    ...(turn
      ? {
          min: Math.min(...corner.map((v) => v.speed)),
          turnMean: mean(corner.map((v) => v.speed)),
          to80: round((corner.find((v) => v.yaw >= (Math.PI * 4) / 9)?.tick - 70) / hz),
        }
      : {}),
  }
}
const singleRuns = [1, 3, 4].flatMap((k) =>
  ['line', 'turn', ...(k === 3 ? ['engage'] : [])].map((role) => single(k, role)),
)
console.table(
  singleRuns.map((c) => ({
    k: c.k,
    type: c.kind,
    one: c.samples['1s'].speed,
    two: c.samples['2s'].speed,
    cruise: c.cruise,
    tu: c.turnMean,
    to80: c.to80,
    min: c.min,
    reach40: c.times[40],
    contact: c.first?.tick,
    speed: c.first?.speed,
  })),
)
const samples = {},
  add = (key, speed) => {
    const s = (samples[key] ??= { n: 0, sum: 0, atPace: 0 })
    s.n++
    s.sum += speed
    if (speed >= 5.8) s.atPace++
  }
let games = 0,
  charged = 0,
  total = 0
for (const seed of [17, 53, 901, 2027])
  for (const [i, j] of [
    [0, 1],
    [1, 9],
    [8, 11],
  ])
    for (const field of ['standard', 'mounted']) {
      const b = init(seed, plans[i], plans[j], presets[field])
      games++
      while (!b.result) {
        const start = b.events.length
        step(b)
        for (let ix = start; ix < b.events.length; ix++) {
          const [, kind, who, , ,] = b.events[ix],
            u = b.units[who]
          if (!u || u.k !== 3 || !b.events[ix][4]) continue
          total++
          add('impact', actual(u))
          if (kind.startsWith('charge')) {
            charged++
            add('charge', actual(u))
          }
        }
        for (const u of b.units) {
          if (!u.hp || (u.k !== 3 && u.k !== 4)) continue
          const key = u.k === 3 ? 'lance' : 'rider'
          const a = actual(u)
          let gap = Infinity,
            neighbours = 0
          for (const v of b.units)
            if (v !== u && v.hp) {
              const x = u.x - v.x,
                z = u.z - v.z
              const d2 = x * x + z * z
              if (d2 < 2.8 ** 2) neighbours++
              if (v.team !== u.team && d2 < gap) gap = d2
            }
          add(key + '.all', a)
          if (gap < 9) add(key + '.close', a)
          if (gap < 9 && neighbours >= 4) add(key + '.crowd', a)
          if (gap > 144 && b.tick > hz * 2 && u.wanted > 5) add(key + '.open', a)
          if (gap > 16 && gap <= 144 && u.cmd?.mode === 'attack') add(key + '.approach', a)
          if (gap > 144 && b.tick > 40 && u.wanted < 0.5) add(key + '.stand', a)
          if (u.cmd?.mode === 'kite' && gap <= 256 && gap > 16) add(key + '.kite', a)
          if (u.cmd?.mode === 'move') add(key + '.move', a)
        }
      }
    }
for (const s of Object.values(samples)) {
  s.mean = round(s.sum / s.n)
  s.fast = round(s.atPace / s.n)
  delete s.sum
}
console.table(samples)
console.log({ games, total, charged })
const data = { old, games, total, charged, singleRuns, samples }
assert.equal(games, 24)
writeFileSync('research/speed-' + (old ? 'v21' : 'v22') + '.json', JSON.stringify(data, null, 2) + '\n')
