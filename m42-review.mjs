// Read-only diagnostics. Run from the AIPK root with node m42-review.mjs.
// All test inputs, including the isolated loss, are local to this process.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { registerHooks } from 'node:module'
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const read = (n) => JSON.parse(readFileSync(n, 'utf8'))
const r = (n) => +n.toFixed(4)
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const runs = (times) => {
  const out = []
  for (const t of times) {
    if (out.at(-1)?.[1] === t - 1) out.at(-1)[1] = t
    else out.push([t, t])
  }
  return out
}
// Same passive observation point as passage-contacts.js. Compare each step-600
// report with the previously archived, uninstrumented SHA-256.
const hook = registerHooks({
  load(url, ctx, next) {
    const file = next(url, ctx)
    if (url === new URL('./sim.js', import.meta.url).href) {
      const s = file.source.toString(),
        line = 'if (d >= r) continue'
      assert.equal(s.split(line).length, 2)
      file.source = s.replace(line, line + '; globalThis.m42Contact?.(u,v,x,z)')
    }
    return file
  },
})
const { init, step, report } = await import('./sim.js')
hook.deregister()
const { plans, presets } = await import('./orders.js')
const { trial, distance: D } = await import('./passage-trial.js')
const turn = await import('./turn-trial.js')
const { mountChapters } = await import('./mount-scenes.js')
const old = await import('./mounts-v24/kit/sim.js')
const oldOrder = await import('./mounts-v24/kit/orders.js')
const prior = read('passage-results.json').results
const review = {}
function repeatPassage(row, before) {
  const { seed, slopes, join } = row
  const ref = before ? row.before : row.after
  const trace = [],
    afterFirst = [],
    collisions = {},
    series = {},
    peaks = {},
    endBlocked = {}
  const guardsOut = [],
    bowShots = {},
    lastJams = {}
  let t = 0
  if (seed === 8681 && !slopes)
    globalThis.m42Contact = (u, v, x, z) => {
      if (u.id === 24 && t >= join && t <= 600 && (u.x - u.cmd.x) * x + (u.z - u.cmd.z) * z > 0)
        (collisions[v.id] ??= new Set()).add(t)
    }
  const shot = trial(
    row,
    before,
    false,
    (b) => {
      t = b.tick + 1
      const u = b.units[24]
      if (seed === 8681 && !slopes && b.tick === join - 1)
        trace.push([b.tick, u.cmd.x, u.cmd.z, r(D(u)), u.jam])
      if (b.tick < join) return
      if (seed === 8681 && !slopes) {
        if ([391, 450, 463, 480, 488, 489, 490, 491, 510, 600].includes(b.tick))
          trace.push([b.tick, u.cmd.x, u.cmd.z, r(D(u)), u.jam])
        if (b.tick >= ref.first)
          for (const v of b.units.slice(18, 34))
            if (v.hp && D(v) >= 1.2) afterFirst.push([b.tick, v.id, r(D(v))])
      }
      for (const v of b.units.slice(0, 50)) {
        if (!v.hp || ![0, 2].includes(v.k)) continue
        const g = v.cmd.group
        if (b.tick === 600 && v.k === 0 && D(v) >= 1.2)
          guardsOut.push([v.id, r(D(v)), v.contact, !!v.wind])
        if (v.jam) {
          lastJams[v.id] = b.tick
          const q = (series[v.id] ??= { last: 0, current: 0, total: 0 })
          q.current = q.last === b.tick - 1 ? q.current + 1 : 1
          q.total++
          q.last = b.tick
          if ((peaks[g]?.length ?? 0) < q.current)
            peaks[g] = { length: q.current, id: v.id, end: b.tick }
          if (b.tick === 600)
            endBlocked[v.id] = {
              mode: v.cmd.mode,
              group: g,
              gap: v.k === 0 ? r(D(v)) : null,
              from: [v.x, v.z],
            }
        }
      }
    },
    false,
  )
  delete globalThis.m42Contact
  const { b, stats } = shot
  assert.equal(hash(report(b)), ref.state600)
  for (const key of ['byIndex', 'byGroup', 'off', 'ready', 'first'])
    assert.deepEqual(stats[key], ref[key])
  const p = b.units[24],
    contact = {},
    fired = {}
  const at600 = p.hp
  let newOrder, firstStrike, allOrders
  for (let tick = 601; tick <= (seed === 8681 && !slopes ? 1000 : 760); tick++) {
    step(b)
    if (tick === 601) {
      newOrder = [p.cmd.group, p.cmd.mode, p.hp]
      allOrders = b.units.slice(18, 34).filter((u) => u.hp && u.cmd.mode === 'attack').length
    }
    for (const v of b.units.slice(18, 34)) if (v.hp && v.contact) contact[v.id] ??= tick
    for (const [id, item] of Object.entries(endBlocked)) {
      const v = b.units[id]
      if (!v.hp) continue
      if (!v.jam) item.jamCleared ??= tick
      if (dist(v, { x: item.from[0], z: item.from[1] }) >= 1) item.moved1m ??= tick
    }
  }
  for (const [tick, kind, id, target, amount] of b.events) {
    if (kind === 'fire' && id >= 34 && id < 49 && lastJams[id] && tick > lastJams[id])
      bowShots[id] ??= tick
    if (tick <= 600) continue
    if (id >= 18 && id < 34 && amount > 0) {
      firstStrike ??= tick
      fired[id] ??= tick
    }
    if (endBlocked[id] && kind === 'fire') endBlocked[id].shot ??= tick
  }
  const study = {
    stable: stats.ready,
    off: stats.off,
    jam: stats.jam,
    army: stats.army,
    byGroup: stats.byGroup,
    byIndex: stats.byIndex,
    peaks,
    endBlocked,
    guardsOut,
    lastJams,
    bowShots,
  }
  if (trace.length)
    Object.assign(study, {
      first: stats.first,
      stable: stats.ready,
      trace,
      afterFirst,
      opposingPairs: Object.fromEntries(Object.entries(collisions).map(([id, s]) => [id, runs(s)])),
      at600,
      newOrder,
      allOrders,
      contact24: contact[24],
      firstHit24: fired[24],
      firstStrike,
      contactsBy760: Object.values(contact).filter((t) => t <= 760).length,
      death24: p.dead,
    })
  return study
}
review.passage = prior.map((row) => ({
  seed: row.seed,
  slopes: row.slopes,
  join: row.join,
  before: repeatPassage(row, true),
  current: repeatPassage(row, false),
}))

const turnOld = read('turn-before.json'),
  turnNew = read('turn-results.json').after
review.turn = turn.cases.map((config, i) => {
  const current = turn.trial(config)
  assert.deepEqual(current.data, turnNew[i].data)
  assert.equal(hash(report(current.b)), turnNew[i].state)
  const b = old.init(17, ...config.map(turn.plan), [14, 0, 0, 0, 0])
  for (let t = 1; t <= 200; t++) old.step(b)
  assert.equal(hash(old.report(b)), turnOld[i].state)
  return {
    config,
    arrival: current.data.map((d) => d.settled),
    jam: current.data.map((d) => d.jam),
    kitArrival: turnOld[i].data.map((d) => d.settled),
    kitJam: turnOld[i].data.map((d) => d.jam),
  }
})
const kit = old.init(
  30251,
  oldOrder.plans[9],
  oldOrder.plans[11],
  presets.infantry,
  undefined,
  false,
  false,
  true,
  true,
  true,
)
for (let t = 1; t <= 600; t++) old.step(kit)
const original = prior.find((p) => p.index === 95)
assert.equal(hash(old.report(kit)), original.before.state600)
review.kit = {
  kitState: original.before.state600,
  headState: original.after.state600,
  off: kit.units
    .slice(18, 34)
    .filter((u) => D(u) >= 1.2)
    .map((u) => u.id),
}

// Symmetric empty-field probes. Check live individuals even when a group says arrived.
const blank = { name: 'Idle', rules: [{ group: '*', mode: 'hold', at: [-52, 0], after: 119.9 }] }
const cmd = (group, x, z, cols, face = 0, until, mode = 'move') => ({
  group,
  mode,
  at: [x, z],
  cols,
  face,
  ...(until ? { until } : {}),
})
const g = (...args) => cmd('guard', ...args),
  p = (...args) => cmd('pike', ...args)
const wall = (n) => g(-40, 0, n, 0, undefined, 'hold')
const entries = [g(-40, 0, 7, 90, 5), g(-37, 3, 7, 45, 7)]
const specs = [
  ...[1, 2, 3, 4, 5, 7].map((n) => ['pass' + n, [n, 1, 0, 0, 0], [wall(n), p(-31, 0, 1)]]),
  [
    'viaOutside',
    [3, 1, 0, 0, 0],
    [
      wall(3),
      p(-31, 0, 1, 0, 30),
      p(-42, 0.3, 1, 0, 32),
      p(-42, 3, 1, 0, 34),
      p(-37, 3, 1, 0, 37),
      p(-31, 0, 1),
    ],
  ],
  [
    'exchange',
    [7, 7, 0, 0, 0],
    [g(-40, 0, 7, 0, 5), p(-45, 0, 7, 0, 5), g(-47, 0, 7), p(-32, 0, 7)],
  ],
  ...[-34, -30, -26, -22].map((x) => ['return' + x, [14, 0, 0, 0, 0], [entries[0], g(x, 0, 7)]]),
  ['wheel', [14, 0, 0, 0, 0], [entries[0], { ...g(-30, 0, 7), wheel: 90 }]],
  ['chain0', [14, 0, 0, 0, 0], [...entries, g(-30, 0, 7)]],
  ['chain90', [14, 0, 0, 0, 0], [...entries, g(-30, 0, 7, 90)]],
  ['loss', [14, 0, 0, 0, 0], [wall(7)]],
]
function probe([name, counts, rules], side, seed = 17, engine = { init, step }) {
  const active = { name: 'Probe', rules }
  const b = engine.init(seed, side ? blank : active, side ? active : blank, counts)
  const digest = createHash('sha256')
  const samples = {},
    miss = {},
    targets = new Set()
  const collisions = {},
    positions = {}
  let now = 0
  if (name === 'pass3' && !side)
    globalThis.m42Contact = (u, v) => {
      if (now >= 300 && u.team === 0 && u.idx === 3) (collisions[v.idx] ??= new Set()).add(now)
    }
  let stable = null,
    enemyRange = Infinity,
    through600,
    across
  for (let t = 1; t <= 2399; t++) {
    now = t
    if (t === 301 && name === 'loss') {
      const v = b.units.find((u) => u.team === side && u.idx === 1)
      v.hp = 0
      v.dead = 300
    }
    engine.step(b)
    assert.equal(b.tick, t)
    const team = b.units.filter((u) => u.team === side && u.k !== 5 && u.hp)
    assert.equal(team.length, counts[0] + counts[1] - (name === 'loss' && t >= 301 ? 1 : 0))
    const out = team.filter((u) => D(u) >= 1.2)
    stable = out.length ? null : (stable ?? t)
    const row = team.map((u) => [
      u.idx,
      u.x * u.sign,
      u.z * u.sign,
      u.hp,
      u.jam,
      u.cmd.x * u.sign,
      u.cmd.z * u.sign,
      u.cmd.group,
    ])
    digest.update(JSON.stringify(row))
    if (t === 600) through600 = digest.copy().digest('hex')
    if (name === 'return-30' && [100, 101].includes(t)) positions[t] = row.map((q) => q.map(r))
    if (t >= 300)
      targets.add(
        JSON.stringify(team.map((u) => [u.idx, u.cmd.mode, u.cmd.group, u.cmd.x, u.cmd.z])),
      )
    if (t === 600 || t === 2399 || t === 100 || t === 101 || t === 300 || t === 301 || t === 1200) {
      samples[t] = {
        stable,
        out: out.map((u) => [u.idx, r(D(u))]),
        status: b.groups[side].map((g) => [g.id, g.status]),
      }
      if (t === 600) across = row.map((q) => q.map(r))
    }
    for (const u of team) {
      assert(!u.contact && !u.wind)
      for (const v of b.units) if (v.team !== side) enemyRange = Math.min(enemyRange, dist(v, u))
      if (t < 300) continue
      const rec = (miss[u.idx] ??= {
        outside: 0,
        jam: 0,
        min: Infinity,
        max: 0,
        speeds: [Infinity, 0],
        bounds: [Infinity, -Infinity, Infinity, -Infinity],
        changes: 0,
        blockers: new Set(),
        flips: 0,
      })
      rec.outside += +(D(u) >= 1.2)
      rec.jam += +(u.jam > 0)
      rec.min = Math.min(rec.min, D(u))
      rec.max = Math.max(rec.max, D(u))
      const speed = Math.hypot(u.vx, u.vz)
      rec.speeds = [Math.min(rec.speeds[0], speed), Math.max(rec.speeds[1], speed)]
      rec.bounds = [
        Math.min(rec.bounds[0], u.x),
        Math.max(rec.bounds[1], u.x),
        Math.min(rec.bounds[2], u.z),
        Math.max(rec.bounds[3], u.z),
      ]
      if (u.passId != null) {
        if (rec.lastId != null && rec.lastId !== u.passId) rec.changes++
        if (rec.lastSide != null && rec.lastSide !== u.passSide) rec.flips++
        rec.blockers.add(b.units[u.passId].idx)
        rec.lastId = u.passId
        rec.lastSide = u.passSide
      }
    }
  }
  delete globalThis.m42Contact
  return {
    stable,
    enemyRange: r(enemyRange),
    targetSets: targets.size,
    through600,
    digest: digest.digest('hex'),
    samples,
    across,
    positions,
    collisions: Object.fromEntries(Object.entries(collisions).map(([i, s]) => [i, s.size])),
    members: Object.entries(miss)
      .filter(([, a]) => a.outside || a.jam)
      .map(([idx, m]) => ({
        idx: +idx,
        outside: m.outside,
        min: r(m.min),
        max: r(m.max),
        jam: m.jam,
        speeds: m.speeds.map(r),
        bounds: m.bounds.map(r),
        blockers: [...m.blockers],
        changes: m.changes,
        flips: m.flips,
      })),
  }
}
review.probes = {}
for (const spec of specs) {
  const [name, counts, rules] = spec
  const a = probe(spec, 0)
  assert.equal(a.digest, probe(spec, 1).digest, name + ' swap')
  if (['pass3', 'return-30', 'chain0'].includes(name)) {
    assert.equal(a.digest, probe(spec, 0).digest)
    a.seed73 = probe(spec, 0, 73).samples[2399]
    a.kit = probe(spec, 0, 17, old).samples[2399]
    const legacy = probe(spec, 0, 17, {
      step,
      init(...args) {
        const b = init(...args)
        delete b.rankTurns
        return b
      },
    })
    a.turnDisabled = { at100: legacy.samples[100], atEnd: legacy.samples[2399] }
  } else delete a.across
  review.probes[name] = { counts, rules, ...a }
}
assert.equal(review.probes.pass3.through600, review.probes.viaOutside.through600)
// Minimum centre distances to the other 13 guards for an axis-aligned
// route in a static snapshot. This is a geometry check, not a movement command.
const snapshot = review.probes['return-30'].across
const [, x, z, , , tx, tz] = snapshot[11]
const route = [
  [x, z],
  [x, 5.6],
  [-33, 5.6],
  [-33, tz],
  [tx, tz],
]
const gap = (v, a, b) => Math.max(0, Math.min(a, b) - v, v - Math.max(a, b))
review.space11 = {
  route,
  min: route
    .slice(1)
    .map(([x, z], i) =>
      r(
        Math.min(
          ...snapshot
            .filter((q) => q[0] !== 11)
            .map(([, a, b]) => Math.hypot(gap(a, x, route[i][0]), gap(b, z, route[i][1]))),
        ),
      ),
    ),
}

const fight = init(4, plans[2], plans[8], presets.standard)
review.contact = {}
let prev
for (let t = 1; t <= 601; t++) {
  step(fight)
  if (t < 360) continue
  const friends = fight.units.slice(0, 14).filter((u) => u.hp),
    foes = fight.units.filter((v) => v.team && v.hp)
  const orders = friends.map((u) => [u.id, u.cmd.group, u.cmd.x, u.cmd.z, u.cmd.mode])
  if (t === 360) prev = orders
  if (t <= 600) assert.deepEqual(orders, prev)
  const tied = (u) =>
    u.contact ||
    u.wind ||
    foes.some((v) => dist(u, v) <= 3.35 || dist(u.cmd, v) <= 3.35 || (v.wind && v.aim === u.id))
  const out = friends.filter((u) => D(u) >= 1.2)
  if (
    [360, 371, 385, 466, 467, 471, 476, 497, 518, 530, 578, 581, 587, 595, 597, 600, 601].includes(
      t,
    )
  )
    review.contact[t] = {
      group: friends[0].cmd.group,
      mode: friends[0].cmd.mode,
      live: friends.length,
      engaged: friends.filter(tied).map((u) => u.id),
      out: out.map((u) => u.id),
      freeOut: out.filter((u) => !tied(u)).map((u) => u.id),
    }
}
review.chapters = mountChapters()
  .filter((c) => !c.loose)
  .map(({ name, exit, up, tick }) => ({ name, exit, up, tick }))
// Isolate the same horse loss as in mount-tests.js; observe both the split
// under one quota and the subsequent independent order.
const mounted = {
  name: 'Split',
  rules: [
    { group: 'lance', mode: 'move', at: [20, 0], quota: 4, shape: 'wedge', cols: 3, until: 4 },
    { group: 'lance', mobility: 'unhorsed', mode: 'move', at: [-24, 8] },
    { group: 'lance', mobility: 'mounted', mode: 'move', at: [0, 0], cols: 4 },
  ],
}
const b = init(17, mounted, blank, [0, 0, 0, 5, 0], [0, 0, 1, 0, 0])
const v = b.units[0]
b.arrows.push({
  id: 6,
  start: -8,
  end: 1,
  power: 500,
  riding: false,
  sx: v.x + 10,
  sz: v.z,
  x: v.x + 0.57,
  z: v.z,
})
review.mount = { rules: mounted.rules, samples: {} }
let steady
for (let t = 1; t <= 600; t++) {
  step(b)
  if (t >= 81) {
    assert(v.hp && v.cmd.group === 1)
    steady = D(v) >= 1.2 ? null : (steady ?? t)
  }
  if ([1, 11, 31, 81, 300, 600].includes(t))
    review.mount.samples[t] = {
      hp: v.hp,
      group: v.cmd.group,
      column: v.cmd.column,
      dist: r(D(v)),
      groups: b.groups[0].map((g) => [g.id, g.ids, g.status]),
    }
}
review.mount.stable = steady
console.log(JSON.stringify(review, null, 2))
