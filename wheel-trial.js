// Matched policy trials. No direct engine edits or unit changes. Use the same
// pre-order cohort in both branches, even if it falls before moving a metre.
import { Worker, workerData, parentPort, isMainThread } from 'node:worker_threads'
import { readFileSync, writeFileSync, renameSync, existsSync, unlinkSync, mkdirSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { init, finish, step, report } from './sim.js'
import { plans, presets } from './orders.js'
import { mirror } from './arena.js'
import { summary } from './debrief.js'
import { destinations, peel } from './wheel-plan.js'
import { mountRules } from './cavalry.js'
const folder = 'mounts-v24/wheel/'
const tag = process.argv[2] ?? 'screen'
const trial = tag === 'screen' || tag === 'mini'
const relief = tag === 'relief'
assert(trial || relief || Object.hasOwn(destinations, tag))
const routes = trial ? Object.keys(destinations) : [relief ? 'slant' : tag]
const jobs = []
const fields = trial ? ['standard', 'mounted'] : Object.keys(presets)
const seeds = trial ? [173, 881] : [7901, 14549, 26041, 49363]
for (const j of trial ? [0, 4, 9] : relief ? [7] : [0, 4, 9, 11])
  for (const field of fields)
    for (const slopes of [false, true]) for (const seed of seeds) jobs.push({ j, field, slopes, seed })
if (tag === 'mini') jobs.length = 1
const version = mountRules
const digest = (x) => createHash('sha256').update(x).digest('hex')
const fingerprint = () =>
  Object.fromEntries(
    'wheel-trial wheel-plan classic returns mounts mount-contact mount-summary orders sim conditions cavalry arena program terrain local debrief'
      .split(' ')
      .map((name) => [name, digest(readFileSync(name + '.js'))]),
  )
const stamp = (b) => {
  const r = report(b)
  return { state: digest(JSON.stringify(r)), events: digest(JSON.stringify(r.events)) }
}
const makePath = (id) => ({
  id,
  first: 0,
  sorties: 0,
  moving: 0,
  charged: [],
  struck: [],
  clear: 0,
  fast: 0,
  second: 0,
  qualified: 0,
  near: 0,
  dense: 0,
  active: 0,
  travel: 0,
})
const distance2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2
function sample(b, route, initial) {
  const own = b.units.filter((u) => u.team === 0 && u.k === 3)
  const track = own.map((u) => makePath(u.id))
  const foes = b.units.filter((u) => u.team === 1)
  const byId = new Map(track.map((t) => [t.id, t]))
  const counters = track.map(() => ({ clear: 0, fast: 0 }))
  let start = initial
  let current = 0
  // The first changed decision is the exact same intervention point in all variants.
  // Hash positions, inventory, action timers, life and prior events before taking that step.
  let before = ''
  while (!b.result) {
    const when = b.tick
    const decide = when % 10 === 0
    if (decide && !start)
      before = JSON.stringify([
        when,
        b.events.length,
        b.arrows,
        b.mounts,
        b.units.map((u) => [u.hp, u.x, u.z, u.a, u.speed, u.wind, u.ready, u.kit, u.pending, u.level]),
      ])
    if (initial && when === initial.tick) {
      before = JSON.stringify([
        when,
        b.events.length,
        b.arrows,
        b.mounts,
        b.units.map((u) => [u.hp, u.x, u.z, u.a, u.speed, u.wind, u.ready, u.kit, u.pending, u.level]),
      ])
      assert.equal(digest(before), initial.prefix)
    }
    step(b)
    if (route !== 'base' && decide) {
      const now = own.filter(
        (u) =>
          u.cmd?.group === 4 &&
          u.cmd.mode === 'move' &&
          (!u.dead || u.dead === b.tick) &&
          (!u.fall || u.fall === b.tick),
      )
      if (now.length && !start) start = { tick: when, ids: now.map((u) => u.id), prefix: digest(before) }
      for (const u of now) {
        const t = byId.get(u.id)
        t.first ||= when
        t.sorties++
      }
    }
    for (let i = 0; i < own.length; i++) {
      const u = own[i],
        t = track[i],
        counter = counters[i]
      if (!u.hp || !u.mounted) continue
      let d2 = Infinity
      for (const v of foes) if (v.hp) d2 = Math.min(d2, distance2(u, v))
      if (d2 < 9) {
        t.near++
        let nearby = 0
        for (const v of b.units) if (v.hp && v !== u && distance2(u, v) < 2.8 ** 2) nearby++
        if (nearby >= 4) t.dense++
      }
      t.active++
      t.travel += Math.hypot(u.vx, u.vz) / 20
      if (route !== 'base' && u.cmd?.group >= 4 && u.cmd.group < 12 && u.cmd.mode === 'move') t.moving++
      if (start && b.tick > start.tick && b.tick <= start.tick + 200 && start.ids.includes(u.id)) {
        const w = (t.window ??= { open: 0, rate: 0 })
        w.open = d2 > 16 ? w.open + 1 : 0
        w.rate = d2 > 16 && u.forward >= 5.8 ? w.rate + 1 : 0
        if (w.open >= 10) w.clear ||= b.tick
        if (w.rate >= 10) w.fast ||= b.tick
      }
      if (!t.struck.length) continue
      counter.clear = d2 > 16 ? counter.clear + 1 : 0
      counter.fast = d2 > 16 && u.forward >= 5.8 ? counter.fast + 1 : 0
      if (counter.clear >= 10) t.clear ||= b.tick
      if (counter.fast >= 10) {
        t.fast ||= b.tick
        counter.lastFast = b.tick
      }
    }
    for (; current < b.events.length; current++) {
      const [tick, k, id, , human, , , horse] = b.events[current]
      if ((!human && !horse) || k === 'end') continue
      const t = byId.get(id)
      if (!t) continue
      const u = b.units[id]
      if (u.fall && tick > u.fall) continue
      t.struck.push(tick)
      if (k.startsWith('charge')) {
        t.charged.push(tick)
        if (t.fast && t.fast < tick) t.qualified ||= tick
        const last = counters[track.indexOf(t)].lastFast
        if (t.charged.length >= 2 && last > t.charged[0] && last < tick) t.second ||= tick
        if (t.window?.fast && t.window.fast < tick && tick <= start.tick + 200) t.window.charge ||= tick
      }
    }
  }
  const first = (start?.ids ?? []).map((id) => {
    const u = b.units[id],
      t = byId.get(id)
    const from = start.tick
    // Post-command observations are obtained from the exact same actors
    // regardless of whether the control chose a move, landed a hit or was idle.
    const end = Math.min(from + 200, b.tick)
    const span = t.window ?? {}
    return {
      id,
      from,
      end,
      clear: span.clear ?? 0,
      fast: span.fast ?? 0,
      charge: span.charge ?? 0,
      lost: +!!(u.fall && u.fall <= end),
      dead: +!!(u.dead && u.dead <= end),
      censored: +(end < from + 200 && u.mounted),
    }
  })
  for (const t of track) {
    const u = b.units[t.id]
    t.travel = +t.travel.toFixed(4)
    t.fall = u.fall
    t.died = u.dead
    t.riding = +!!(u.mounted && u.hp)
    delete t.window
  }
  const s = summary(b).sides[0]
  return { ...b.result, start, first, track, alive: s.alive, lord: s.lord, damage: s.byRole[3] }
}
function run(index) {
  const job = jobs[index]
  const { j, field, slopes, seed } = job
  const roster = presets[field]
  const foe = plans[j]
  const paired = (route, initial) => {
    const a = peel(route)
    const main = init(seed, a, foe, roster, roster, false, false, true, true, slopes, version)
    const entry = sample(main, route, initial)
    const other = finish(init(seed, foe, a, roster, roster, false, false, true, true, slopes, version))
    mirror(main, other)
    return { ...entry, hashes: [stamp(main), stamp(other)] }
  }
  const rows = Object.fromEntries(routes.map((name) => [name, paired(name, null)]))
  const start = rows[routes[0]].start
  for (const key of routes) assert.deepEqual(rows[key].start, start)
  const base = paired('base', start)
  if (!start)
    for (const row of Object.values(rows)) assert.equal(base.hashes[0].events, row.hashes[0].events)
  return { index, ...job, base, ...rows }
}

if (!isMainThread) {
  for (const index of workerData) parentPort.postMessage(run(index))
} else {
  mkdirSync(folder, { recursive: true })
  const target = folder + tag + '.json',
    partial = target + '.partial'
  const info = { tag, version, routes, inputs: fingerprint(), node: process.version }
  const saved = existsSync(partial) ? JSON.parse(readFileSync(partial)) : { info, rows: [] }
  assert.deepEqual(info, saved.info)
  const missing = jobs.map((_, i) => i).filter((i) => !saved.rows.some((r) => r.index === i))
  const n = Math.min(tag === 'mini' ? 1 : 5, availableParallelism(), missing.length)
  await Promise.all(
    Array.from(
      { length: n },
      (_, i) =>
        new Promise((res, rej) => {
          const w = new Worker(new URL(import.meta.url), {
            workerData: missing.filter((_, p) => p % n === i),
            argv: [tag],
          })
          w.on('error', rej)
          w.on('exit', (c) => (c ? rej(Error('worker ' + c)) : res()))
          w.on('message', (r) => {
            saved.rows.push(r)
            if (saved.rows.length % 12 === 0) {
              writeFileSync(partial + '.new', JSON.stringify(saved))
              renameSync(partial + '.new', partial)
              console.log(tag, saved.rows.length, '/', jobs.length)
            }
          })
        }),
    ),
  )
  assert.deepEqual(fingerprint(), info.inputs)
  saved.rows.sort((a, b) => a.index - b.index)
  assert.deepEqual(
    saved.rows.map((r) => r.index),
    jobs.map((_, i) => i),
  )
  writeFileSync(target + '.new', JSON.stringify(saved))
  renameSync(target + '.new', target)
  if (existsSync(partial)) unlinkSync(partial)
  for (const key of ['base', ...routes]) {
    writeFileSync(folder + key + '-plan.json', JSON.stringify(peel(key), null, 2) + '\n')
    const results = saved.rows.map((r) => r[key])
    const people = results.flatMap((r) => r.track)
    const subset = results.flatMap((r) => r.first)
    console.log(
      key,
      results.length,
      results.filter((r) => r.winner === 0).length,
      people.length,
      'riders',
      ['clear', 'fast', 'qualified', 'second', 'fall', 'died']
        .map((k) => people.filter((r) => r[k]).length)
        .join('/'),
      'first',
      subset.length,
      ['clear', 'fast', 'charge', 'lost', 'dead'].map((k) => subset.filter((r) => r[k]).length).join('/'),
    )
  }
  console.log('PASS', tag, saved.rows.length, 'scenarios')
}
