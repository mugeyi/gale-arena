// Compare mounted travel and early encounters on the original input grid.
// The same time window is used for all candidates. Counts exclude no casualties.
import { Worker, workerData, parentPort, isMainThread } from 'node:worker_threads'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const active = process.argv.includes('--active')
const moduleRoot = active ? './' : './mounts-v24/tuning/'
const { init, step, finish, report } = await import(moduleRoot + 'sim.js')
const { plans, presets } = await import(moduleRoot + 'orders.js')
const { mountRules, bowRules } = await import(moduleRoot + 'cavalry.js')
const read = (path) => JSON.parse(readFileSync(path + '.json')).rows
const path = 'mounts-v24/tuning/mounts-v24/'
const middle = process.argv.includes('--middle')
assert(!(active && middle))
const inputs = active
  ? { v23: read('bows-v23/after'), v24: read('mounts-v24/after') }
  : middle
    ? { middle: read(path + 'middle') }
    : { v23: read('bows-v23/after'), medium: read(path + 'after'), heavy: read(path + 'heavy') }
const jobs = Object.keys(inputs).flatMap((tag) => inputs[tag].map(({ index }) => ({ tag, index })))
function travel({ tag, index }) {
  const { field, i, j, seed, slopes, hashes } = inputs[tag][index]
  const roster = presets[field]
  const b = init(
    seed,
    plans[i],
    plans[j],
    roster,
    roster,
    false,
    false,
    true,
    true,
    slopes,
    tag === 'v23' ? bowRules : mountRules,
  )
  if (middle) for (const m of b.mounts) m.hp = m.capacity = 60
  if (tag === 'heavy') for (const m of b.mounts) m.hp = m.capacity = 66
  const units = b.units.filter((u) => u.k === 3 || u.k === 4)
  const crew = units.map((u) => ({
    id: u.id,
    k: u.k,
    team: u.team,
    peak: 0,
    freeTime: 0,
    freePath: 0,
    first: null,
    acted: 0,
    received: 0,
    ended: 0,
    cause: null,
  }))
  const byId = new Map(crew.map((c) => [c.id, c]))
  let cursor = 0
  const phases = {}
  const streak = new Map()
  const collect = () => {
    for (const u of units) {
      if (!u.hp || !u.mounted) continue
      let gap = Infinity,
        around = 0
      for (const v of b.units) {
        if (!v.hp || v === u) continue
        const d2 = (u.x - v.x) ** 2 + (u.z - v.z) ** 2
        if (d2 < 2.8 ** 2) around++
        if (u.team !== v.team && d2 < gap) gap = d2
      }
      const speed = Math.hypot(u.vx, u.vz)
      const forward = Math.max(
        0,
        Math.min(u.speed, u.sign * (Math.cos(u.a) * u.vx + Math.sin(u.a) * u.vz)),
      )
      const kind = gap < 9 ? (around >= 4 ? 'crowd' : 'near') : gap <= 144 ? 'middle' : 'far'
      const count = kind === 'crowd' ? (streak.get(u.id) ?? 0) + 1 : 0
      streak.set(u.id, count)
      function add(name) {
        const r = (phases[u.k + '-' + name] ??= {
          steps: 0,
          distance: 0,
          progress: 0,
          desired: 0,
          waiting: 0,
          blocked: 0,
          fast: 0,
          levelled: 0,
        })
        r.steps++
        r.distance += speed / 20
        r.progress += forward / 20
        r.desired += u.wanted / 20
        r.waiting += +(u.wanted < 1)
        r.blocked += +(u.wanted >= 1 && speed < 0.5)
        r.fast += +(forward >= 5.8)
        r.levelled += +(u.level === 11)
      }
      add(kind)
      if (count > 20) add('sustained')
      if (u.k === 3 && !u.kit && !u.pending && forward >= 6.25 && gap >= 64) add('approach')
    }
  }
  while (!b.result && (active || b.tick < 200)) {
    step(b)
    if (active) collect()
    if (b.tick > 200) continue
    for (const u of units) {
      const row = byId.get(u.id)
      if (row.ended) continue
      const nearest = b.units.some(
        (v) =>
          v.team !== u.team &&
          (v.hp || v.dead === b.tick) &&
          Math.abs(u.x - v.x) < 3.4 &&
          (u.x - v.x) ** 2 + (u.z - v.z) ** 2 <= 3.4 ** 2,
      )
      if (!row.first && nearest) row.first = b.tick
      if (!nearest && !row.first && u.mounted && u.hp) {
        const speed = Math.hypot(u.vx, u.vz)
        row.freeTime++
        row.freePath += speed / 20
        row.peak = Math.max(row.peak, speed)
      }
      if (!u.hp || u.fall) {
        row.ended = b.tick
        row.cause = u.hp ? 'mount' : b.mounts?.[u.mount]?.dead === b.tick ? 'joint' : 'person'
        row.mode = u.cmd?.mode
        row.jam = u.jam
        row.kinds = []
      }
    }
    for (; cursor < b.events.length; cursor++) {
      const [tick, type, id, to, n, , , horse] = b.events[cursor]
      const a = byId.get(id),
        d = byId.get(to)
      if (a && (n || horse || type === 'fire') && !a.acted) a.acted = tick
      if (d && (n || horse)) {
        if (!d.received) d.received = tick
        if (d.ended === tick) d.kinds.push(type)
      }
    }
  }
  finish(b)
  assert.equal(
    createHash('sha256')
      .update(JSON.stringify(report(b)))
      .digest('hex'),
    hashes[0].state,
  )
  for (const c of crew) {
    const u = b.units[c.id]
    c.end = u.fall || u.dead || b.tick
    c.died = u.dead
  }
  return { tag, index, crew, ...(active ? { phases } : {}) }
}
if (!isMainThread) {
  for (const job of workerData) parentPort.postMessage(travel(job))
} else {
  const records = []
  await Promise.all(
    [0, 1, 2, 3, 4].map(
      (i) =>
        new Promise((ok, fail) => {
          const w = new Worker(new URL(import.meta.url), {
            argv: active ? ['--active'] : middle ? ['--middle'] : [],
            workerData: jobs.filter((_, m) => m % 5 === i),
          })
          w.on('message', (r) => {
            records.push(r)
            if (records.length % 24 === 0) console.log(records.length, '/', jobs.length)
          })
          w.on('error', fail)
          w.on('exit', (code) => (code ? fail(Error('exit ' + code)) : ok()))
        }),
    ),
  )
  records.sort((a, b) => a.tag.localeCompare(b.tag) || a.index - b.index)
  const add = (a, key) => a.reduce((n, x) => n + (x[key] ?? 0), 0)
  const round = (x) => +x.toFixed(3)
  const counts = (a, key) =>
    Object.fromEntries(Array.from(Map.groupBy(a, key), ([k, v]) => [k, v.length]))
  const data = []
  for (const tag of Object.keys(inputs))
    for (const k of [3, 4]) {
      const list = records
        .filter((r) => r.tag === tag)
        .flatMap((r) => r.crew)
        .filter((x) => x.k === k)
      const early = list.filter((r) => r.ended)
      const s = {
        tag,
        k,
        n: list.length,
        avgTime: round(add(list, 'end') / 20 / list.length),
        travelBeforeFirst: round(add(list, 'freePath') / list.length),
        meanPace: round((20 * add(list, 'freePath')) / add(list, 'freeTime')),
        early: early.length,
        earlyCause: counts(early, (r) => r.cause),
        preContact: early.filter((r) => !r.first).length,
        beforeAttack: early.filter((r) => !r.acted || r.acted > r.ended).length,
        charge: early.filter((r) => r.kinds.some((name) => name.startsWith('charge'))).length,
        order: counts(early, (r) => r.mode),
        openingUnder5m: early.filter((r) => r.freePath < 5).length,
        maxVelocity: round(Math.max(...list.map((r) => r.peak))),
      }
      console.log(JSON.stringify(s))
      data.push(s)
    }
  writeFileSync(
    active
      ? 'mounts-v24/pace-active.json'
      : middle
        ? 'mounts-v24/pace-middle.json'
        : 'mounts-v24/pace.json',
    JSON.stringify({ data, records }),
  )
}
