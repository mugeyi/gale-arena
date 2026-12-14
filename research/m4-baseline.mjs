// Read-only observations of the existing simulation. Run with node research/m4-baseline.mjs
// Results exclude mirrors from sample sizes. The two flags below never issue commands.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { init, step, finish, hz } from '../baseline-v21/sim.js'
import { plans, presets, roles } from '../baseline-v21/orders.js'
import { mirror, rules } from '../baseline-v21/arena.js'

const seeds = [17, 53, 901, 2027]
const indices = [0, 1, 9, 11]
const rosters = ['standard', 'mounted', 'bows']
const tracked = ['bow', 'lance', 'rider']
const near = 0.5,
  clear = 1.5,
  enter = 6,
  leave = hz
const sha256 = (url) => createHash('sha256').update(readFileSync(url)).digest('hex')
const fingerprint = () =>
  Object.fromEntries(
    ['sim.js', 'conditions.js', 'orders.js', 'program.js', 'terrain.js', 'arena.js'].map((f) => [
      f,
      sha256(new URL('../baseline-v21/' + f, import.meta.url)),
    ]),
  )
const inputs = fingerprint()
const fields = () => ({
  people: 0,
  touched: 0,
  halfSecond: 0,
  second: 0,
  twoSeconds: 0,
  clearedAfterSecond: 0,
  oneSecondNoJam: 0,
  livingTicks: 0,
  nearTicks: 0,
  fire: 0,
  fireAtNear: 0,
  fireWhileNear: 0,
  hits: 0,
  compressed: 0,
  charges: 0,
  checked: 0,
  directChanges: 0,
  directQuickReverse: 0,
  delayedChanges: 0,
  delayedQuickReverse: 0,
})
const blank = () => Object.fromEntries(tracked.map((k) => [k, fields()]))
const total = blank()
const byRoster = Object.fromEntries(rosters.map((k) => [k, blank()]))
const examples = {}
const rows = []
function accumulate(dst, src) {
  for (const k of tracked) for (const f of Object.keys(src[k])) dst[k][f] += src[k][f]
}
function toggle(t, sample, flag, desired, tick) {
  if (t[flag] === desired) return
  sample[flag + 'Changes']++
  if (tick - t[flag + 'Tick'] <= hz) sample[flag + 'QuickReverse']++
  t[flag] = desired
  t[flag + 'Tick'] = tick
}
function range(u, v) {
  const d2 = (u.x - v.x) ** 2 + (u.z - v.z) ** 2
  const r = u.r + v.r
  return d2 <= (r + near) ** 2 ? 0 : d2 >= (r + clear) ** 2 ? 2 : 1
}
// A single recorded example for the offline chart. Intervals are inclusive, in simulation ticks.
// Each pair [start, zone] remains in effect until the next start, or last, whichever comes first.
function trace() {
  const b = init(17, plans[0], plans[1])
  const tracks = [36, 44, 29].map((id) => ({
    id,
    role: roles[b.units[id].k],
    zones: [],
    actions: [],
    last: 0,
  }))
  while (!b.result) {
    const n = b.events.length
    step(b)
    for (const t of tracks) {
      const u = b.units[t.id]
      for (const [tick, kind, id, target, , , penalty] of b.events.slice(n)) {
        if (id === u.id && /^(strike|charge|checked|fire)(-block)?$/.test(kind))
          t.actions.push([tick, kind, target, penalty || 0])
      }
      if (!u.hp) continue
      let zone = 2
      for (const v of b.units) if (v.hp && v.team !== u.team) zone = Math.min(zone, range(u, v))
      if (zone !== t.zones.at(-1)?.[1]) t.zones.push([b.tick, zone])
      t.last = b.tick
    }
  }
  return tracks
}
function inspect(b, job) {
  const data = blank()
  const actors = b.units.filter((u) => tracked.includes(roles[u.k]))
  const state = new Map(
    actors.map((u) => [
      u.id,
      {
        streak: 0,
        longest: 0,
        free: 0,
        direct: false,
        delayed: false,
        directTick: -Infinity,
        delayedTick: -Infinity,
      },
    ]),
  )
  const others = [1, 0].map((team) => b.units.filter((u) => u.team === team))
  const sampleAt = (u) => ({ ...job, id: u.id, team: u.team, tick: b.tick })
  while (!b.result) {
    const prev = b.events.length
    step(b)
    // Releases occur before simultaneous damage, so include actors killed this very tick.
    for (let i = prev; i < b.events.length; i++) {
      const [, kind, id, target, , , penalty] = b.events[i]
      if (kind === 'end' || kind === 'death') continue
      const u = b.units[id]
      const k = roles[u.k]
      const sample = data[k]
      if (!sample) continue
      if (kind === 'fire') {
        sample.fire++
        if (others[u.team].some((v) => (v.hp || v.dead === b.tick) && !range(u, v)))
          sample.fireWhileNear++
        if (!range(u, b.units[target])) {
          sample.fireAtNear++
          examples[k + 'Fire'] ??= { ...sampleAt(u), target }
        }
      }
      if (k === 'lance' && /^(strike|charge|checked)(-block)?$/.test(kind)) {
        sample.hits++
        if (penalty > 0) sample.compressed++
        if (kind.startsWith('charge')) sample.charges++
        if (kind.startsWith('checked')) sample.checked++
      }
    }
    // Contacts use post-damage survivors only. A death/end never counts as regaining space.
    for (const u of actors) {
      if (u.hp <= 0) continue
      const t = state.get(u.id)
      const k = roles[u.k],
        sample = data[k]
      let zone = 2
      for (const v of others[u.team])
        if (v.hp) {
          zone = Math.min(zone, range(u, v))
          if (!zone) break
        }
      sample.livingTicks++
      if (!zone) sample.nearTicks++
      t.streak = !zone ? t.streak + 1 : 0
      t.free = zone === 2 ? t.free + 1 : 0
      t.longest = Math.max(t.longest, t.streak)
      if (t.streak === hz && t.first === undefined) {
        t.first = b.tick
        if (u.jam === 0) sample.oneSecondNoJam++
      }
      if (t.first && !t.clear && t.free === hz) {
        t.clear = b.tick
        examples[k + 'Return'] ??= {
          ...sampleAt(u),
          closeFrom: t.first - hz + 1,
          clearFrom: t.clear - hz + 1,
        }
      }
      toggle(t, sample, 'direct', !zone, b.tick)
      toggle(t, sample, 'delayed', t.delayed ? t.free < leave : t.streak >= enter, b.tick)
    }
  }
  for (const u of actors) {
    const sample = data[roles[u.k]]
    const t = state.get(u.id)
    sample.people++
    if (t.longest > 0) sample.touched++
    if (t.longest >= hz / 2) sample.halfSecond++
    if (t.first) sample.second++
    if (t.longest >= hz * 2) sample.twoSeconds++
    if (t.clear) sample.clearedAfterSecond++
  }
  return data
}
for (const field of rosters)
  for (const slopes of [false, true])
    for (const seed of seeds)
      for (const i of indices)
        for (const j of indices)
          if (i < j) {
            const setup = (a, b) =>
              init(
                seed,
                plans[a],
                plans[b],
                presets[field],
                presets[field],
                false,
                false,
                true,
                true,
                slopes,
              )
            const job = { field, slopes, seed, i, j }
            const direct = setup(i, j)
            assert.equal(direct.units.length, 100)
            const data = inspect(direct, job)
            mirror(direct, finish(setup(j, i)))
            accumulate(total, data)
            accumulate(byRoster[field], data)
            rows.push({ ...job, result: direct.result, data })
            if (rows.length % 12 === 0) console.log(rows.length, 'paired comparisons')
          }
assert.deepEqual(fingerprint(), inputs)
for (const row of [total, ...Object.values(byRoster), ...rows.map((r) => r.data)])
  for (const r of Object.values(row)) {
    assert.ok(r.clearedAfterSecond <= r.second && r.oneSecondNoJam <= r.second)
    assert.ok(
      r.twoSeconds <= r.second &&
        r.second <= r.halfSecond &&
        r.halfSecond <= r.touched &&
        r.touched <= r.people,
    )
    assert.ok(r.fireAtNear <= r.fireWhileNear && r.fireWhileNear <= r.fire)
    assert.ok(r.compressed + r.charges + r.checked <= r.hits)
  }
const meta = {
  rules,
  version: JSON.parse(readFileSync(new URL('../baseline-v21/package.json', import.meta.url))).version,
  hz,
  seeds,
  plans: Object.fromEntries(indices.map((i) => [i, plans[i].name])),
  counts: Object.fromEntries(rosters.map((f) => [f, presets[f]])),
  slopes: [false, true],
  near,
  clear,
  enter,
  leave,
  pairs: rows.length,
  mirrorChecks: rows.length,
  games: 2 * rows.length,
  mirrorsInTotals: false,
  node: process.version,
  inputs,
}
const report = { meta, total, byRoster, examples, rows }
const path = new URL('m4-baseline.json', import.meta.url)
if (process.argv.includes('--check')) {
  const stored = JSON.parse(readFileSync(path, 'utf8'))
  stored.meta.node = meta.node
  assert.deepEqual(report, stored)
  const page = readFileSync(new URL('m4.html', import.meta.url), 'utf8')
  const chart = JSON.parse(
    page.match(/<script id="metrics" type="application\/json">([\s\S]*?)<\/script>/)[1],
  )
  assert.deepEqual(chart, { total, byRoster, traces: trace() })
  console.log('Match data, chart traces and fingerprints reproduced.')
} else {
  const header = JSON.stringify({ meta, total, byRoster, examples }, null, 2).slice(0, -2)
  const samples = rows.map((r) => '    ' + JSON.stringify(r)).join(',\n')
  writeFileSync(path, header + ',\n  "rows": [\n' + samples + '\n  ]\n}\n')
}
console.log(JSON.stringify(total))
