import { variant } from './wall.js'
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { init, finish, step, hz } from './sim.js'
import { plans, formations } from './orders.js'
import { effectiveHits } from './returns.js'
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
function run({ seed, j, f, name, mirror }) {
  const team = structuredClone(plans[2])
  if (name === 'bow' || name === 'screen') {
    const wing = JSON.parse(readFileSync('wing-static.json'))
    const i = name === 'bow' ? 6 : 9
    team.rules.splice(i, 0, wing.rules[i === 6 ? 6 : 10])
  }
  if (name === 'new' || name === 'guard') Object.assign(team, JSON.parse(readFileSync('wing.json')))
  if (name === 'guard') team.rules.splice(7, 1)
  if (['line', 'steady', 'lock'].includes(name)) {
    if (name !== 'line') {
      team.rules[7].until = 42
      team.rules[8].until = 42
    }
    if (name !== 'steady')
      team.rules.splice(6, 0, { group: 'bow', mode: 'hold', at: [-15, 0], cols: 10, until: 38, leash: 1 })
  }
  if (name === 'static') Object.assign(team, JSON.parse(readFileSync('wing-static.json')))
  if (name === 'bow') {
    team.name = plans[9].name
    assert.deepEqual(team, plans[9])
  }
  const frames = []
  if (name.startsWith('wall:')) Object.assign(team, variant(name.slice(5)))
  const counts = formations[f]
  const b = init(seed, team, plans[j], counts, counts, false, false, true, name !== 'old')
  const lord = b.units[49],
    bows = b.units.filter((u) => !u.team && u.k === 2)
  let samples = 0,
    ready = 0,
    retreat = 0,
    unsupported = 0,
    press = null,
    flank = null,
    silence = null,
    last = 0,
    alive40 = 0,
    melee40 = 0
  while (!b.result) {
    step(b)
    if (name.startsWith('wall:') && [400, 600, 800].includes(b.tick)) {
      const own = b.units.filter((u) => !u.team && u.hp),
        front = own.filter((u) => u.k === 0),
        support = own.filter((u) => u.k === 1)
      frames.push({
        t: b.tick,
        guard: front.length,
        pike: support.length,
        bow: own.filter((u) => u.k === 2).length,
        horse: own.filter((u) => u.k === 3 || u.k === 4).length,
        covered: front.filter((u) => support.some((v) => Math.hypot(v.x - u.x, v.z - u.z) <= 2.5)).length,
      })
    }
    if (b.tick % 10 !== 1) continue
    const foes = b.units.filter((v) => v.hp && v.team),
      foot = b.units.filter((v) => v.hp && !v.team && v.k <= 1)
    const alive = bows.filter((u) => u.hp)
    if (b.tick === 791) {
      alive40 = alive.length
      melee40 = foot.length
    }
    if (
      !flank &&
      foes.some((v) => v.k === 3 && dist(v, lord) <= 12 && Math.abs(v.z - lord.z) > Math.abs(v.x - lord.x))
    )
      flank = b.tick
    if (!press && alive.some((u) => foes.some((v) => dist(u, v) < 4))) press = b.tick
    const fire = b.events.findLast((e) => e[1] === 'fire' && b.units[e[2]].k === 2 && !b.units[e[2]].team)
    if (fire) last = fire[0]
    let inside = 0
    for (const u of alive) {
      const v = b.units[u.cmd?.target]
      if (!v?.hp || dist(u, v) > 21) continue
      inside++
      if (b.tick > 800) continue
      samples++
      if (!foot.some((v) => dist(u, v) <= 7)) unsupported++
      if (!u.wind && u.ready <= b.tick) {
        ready++
        if (u.cmd.mode === 'kite' && dist(u, v) < u.cmd.range - 1) retreat++
      }
    }
    if (!silence && last && inside >= 3 && b.tick - last >= 6 * hz) silence = b.tick
  }
  const hits = effectiveHits(b)
  const own = (e) => !b.units[e.id].team
  const sources = hits.filter((h) => h.target === lord.id)
  const dmg = (k) =>
    hits.filter((h) => h.tick <= 800 && own(h) && b.units[h.id].k === k).reduce((s, h) => s + h.amount, 0)
  if (mirror) {
    const a = finish(init(seed, plans[j], team, counts))
    assert.deepEqual(a.result, { ...b.result, winner: b.result.winner < 0 ? -1 : 1 - b.result.winner })
    for (const u of b.units) {
      const v = a.units[(u.id + 50) % 100]
      assert(u.hp === v.hp && u.x === -v.x && u.z === -v.z && u.dead === v.dead)
    }
  }
  return {
    seed,
    j,
    f,
    name,
    ...b.result,
    press,
    flank,
    silence,
    first: sources[0]?.tick ?? null,
    source: sources[0] ? b.units[sources[0].id].k : null,
    samples,
    ready,
    retreat,
    unsupported,
    alive40,
    melee40,
    pairedAt: ['wall:adaptive', 'wall:trend'].includes(name)
      ? (b.decisions.find((d) => d.groups.some((g) => !g.team && g.id === 2))?.tick ?? null)
      : null,
    frames,
    guard: dmg(0),
    pike: dmg(1),
    bow: dmg(2),
    horse: dmg(3),
    rider: dmg(4),
    shots: b.events.filter(
      (e) => e[0] <= 800 && e[1] === 'fire' && b.units[e[2]].k === 2 && !b.units[e[2]].team,
    ).length,
  }
}
if (!isMainThread) {
  for (const job of workerData) parentPort.postMessage(run(job))
} else {
  const mode = process.argv[2] || 'audit',
    jobs = [],
    rows = []
  const mirror = mode === 'wall-trend' || mode === 'verify' || mode === 'wall-check'
  if (mode.startsWith('wall-')) {
    for (const key of process.argv.slice(3))
      for (const j of mirror ? [0, 1, 3, 6] : [0])
        for (const f of mirror ? Object.keys(formations) : ['standard', 'bows'])
          for (const seed of mode === 'wall-trend'
            ? [901, 902, 903, 904]
            : mirror
              ? [801, 802, 803, 804]
              : [1, 4, 7, 10])
            jobs.push({ name: 'wall:' + key, j, f, seed, mirror })
    if (!jobs.length) throw Error('请提供方案')
  } else
    for (const name of mirror
      ? ['base', 'bow', 'new']
      : mode === 'audit'
        ? ['old', 'base']
        : ['base', 'bow', 'screen', 'static', 'guard', 'new', 'line', 'steady', 'lock'])
      for (const f of mirror ? Object.keys(formations) : ['standard'])
        for (const j of mirror
          ? [0, 1, 3, 6]
          : mode === 'audit'
            ? [0, 1, 3, 4, 5, 6, 7, 8]
            : [0, 1, 3, 4, 6])
          for (const seed of mirror
            ? [701, 702, 703, 704]
            : mode === 'audit'
              ? Array.from({ length: 12 }, (_, i) => i + 1)
              : [2, 4, 8, 12])
            jobs.push({ seed, j, name, f, mirror })
  await Promise.all(
    Array.from(
      { length: 6 },
      (_, k) =>
        new Promise((ok, fail) => {
          const w = new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, t) => t % 6 === k) })
          w.on('message', (r) => rows.push(r))
          w.on('error', fail)
          w.on('exit', (code) => (code ? fail(code) : ok()))
        }),
    ),
  )
  rows.sort(
    (a, b) => a.name.localeCompare(b.name) || a.f.localeCompare(b.f) || a.j - b.j || a.seed - b.seed,
  )
  writeFileSync('wing-' + mode + '.json', JSON.stringify(rows, null, 2))
  for (const [k, a] of Object.entries(Object.groupBy(rows, (r) => r.name))) {
    const sum = (x) => a.reduce((s, r) => s + r[x], 0)
    console.log(
      k,
      a.length,
      a.filter((x) => x.winner === 0).length,
      a.filter((x) => x.winner === -1).length,
      ...['shots', 'bow', 'horse', 'rider', 'retreat', 'ready', 'unsupported', 'samples'].map(sum),
    )
  }
}
