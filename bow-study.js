// Matched 50v50 observations. Witnesses never mutate game objects. Each row
// includes only the forward leg in the totals; reversed legs are independent checks.
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync, unlinkSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const mode = process.argv[2] ?? 'after'
const source = mode === 'before' ? './baseline-v22/' : './'
const { init, step, finish, report, stats, hz } = await import(source + 'sim.js')
const { plans, presets } = await import(source + 'orders.js')
const { mirror } = await import(source + 'arena.js')
const { currentRules } = await import(source + 'cavalry.js')
const tests = ['before', 'after', 'foot', 'horse', 'fresh', 'policy', 'maneuver']
assert(tests.includes(mode))
const seedBank = mode === 'fresh' ? [2221, 3109, 4481, 7001] : [17, 53, 901, 2027]
const fields = mode === 'fresh' ? Object.keys(presets) : ['standard', 'mounted', 'bows']
const indices = [0, 1, 9, 11]
const mask = mode === 'foot' ? 15 : mode === 'horse' ? 23 : currentRules
const digest = (data) => createHash('sha256').update(data).digest('hex')
const packet = (b) => {
  const r = report(b)
  return {
    state: digest(JSON.stringify(r)),
    events: digest(JSON.stringify(r.events)),
    count: r.events.length,
  }
}
function fingerprint() {
  return Object.fromEntries(
    [
      'sim',
      'orders',
      'conditions',
      'cavalry',
      'local',
      'program',
      'terrain',
      'classic',
      'arena',
      'riding-display',
      'bow-study',
    ].map((n) => [n, digest(readFileSync((n === 'bow-study' ? '' : source) + n + '.js'))]),
  )
}
const cases = indices.flatMap((a, i) => indices.slice(i + 1).map((b) => [a, b]))
const jobs = []
for (const field of fields)
  for (const slopes of [false, true])
    for (const seed of seedBank) {
      if (mode === 'policy') {
        for (const who of ['bow', 'rider'])
          for (const pair of [
            ['auto', 'preferPrimary'],
            ['auto', 'preferSidearm'],
            ['preferPrimary', 'preferSidearm'],
          ])
            for (const i of [0, 1]) jobs.push({ i, j: i, who, pair, field, slopes, seed })
      } else if (mode === 'maneuver') {
        for (const who of ['bow', 'rider'])
          for (const i of [0, 1])
            jobs.push({ i, j: i, who, pair: ['attack', 'kite'], field, slopes, seed })
      } else for (const [i, j] of cases) jobs.push({ i, j, field, slopes, seed })
    }
const { kitPlan } = await import(source + 'riding-display.js')
function entry(i, who, variant) {
  if (!who) return plans[i]
  if (mode === 'policy') return kitPlan(plans[i], { [who]: variant })
  const p = structuredClone(plans[i])
  // A single changed order. Both have the same priority, opportunity to move,
  // target, equipment policy and programme. This leaves all prev= references intact.
  const idx = i === 0 ? 5 : 4
  const rule = { group: who, mode: variant, target: 'nearest', range: who === 'rider' ? 12 : 14 }
  p.rules.splice(idx, 0, rule)
  return p
}
const blank = () => ({
  people: 0,
  survived: 0,
  near: 0,
  sustained: 0,
  alive3s: 0,
  observed3s: 0,
  nearTicks: 0,
  fired: 0,
  atClose: 0,
  nearShots: 0,
  arrowHits: 0,
  arrowHP: 0,
  cutHits: 0,
  cutHP: 0,
  cutLord: 0,
  cutLordHP: 0,
  open: 0,
  blocks: 0,
  unshielded: 0,
  draw: 0,
  drawReady: 0,
  personsReady: 0,
  cancelDraw: 0,
  exit: 0,
  exitReady: 0,
  cancelExit: 0,
  swingUsed: 0,
  resumed: 0,
  short: 0,
  earlyReturn: 0,
  changingAtEnd: 0,
  deadBeforeCut: 0,
  spent: 0,
  waiting: 0,
  finalSword: 0,
})
function watch(b) {
  const data = [0, 1].map(() => ({ bow: blank(), rider: blank() }))
  const kit = b.units.map((u) => (u.k === 2 ? 'bow' : u.k === 4 ? 'rider' : null))
  const actor = b.units.filter((u) => kit[u.id])
  const team = b.units.map((u) => data[u.team][kit[u.id]])
  const on = b.units.map(() => ({
    streak: 0,
    longest: 0,
    entered: 0,
    seen: false,
    cut: false,
    canCut: false,
    canFire: false,
    ready: 0,
  }))
  const enemy = [1, 0].map((t) => b.units.filter((u) => u.team === t))
  const hp = b.units.map((u) => stats[u.k][0])
  const examples = {}
  let fatal = null
  while (!b.result) {
    const offset = b.events.length
    step(b)
    const t = b.tick
    for (const u of actor) {
      if (!u.hp && u.dead !== t) continue
      const w = on[u.id],
        s = team[u.id]
      w.close = false
      for (const v of enemy[u.team])
        if (v.hp || v.dead === t) {
          const dx = u.x - v.x,
            dz = u.z - v.z
          if (dx * dx + dz * dz <= (u.r + v.r + 0.5) ** 2) {
            w.close = true
            break
          }
        }
      if (u.change && u.pending) s.spent++
      if (u.kit && !u.pending && u.ready > t && !u.wind) s.waiting++
      if (!u.hp) continue
      if (w.close) {
        s.nearTicks++
        w.longest = Math.max(w.longest, ++w.streak)
      } else w.streak = 0
      if (w.streak === hz && !w.entered) w.entered = t
    }
    for (let n = offset; n < b.events.length; n++) {
      const [, kind, id, to, amount] = b.events[n]
      const s = team[id],
        w = on[id],
        u = b.units[id]
      if (kind === 'end') continue
      let lost = 0
      if (amount) {
        lost = Math.min(hp[to], amount)
        hp[to] -= lost
        if (team[to]) {
          const e = team[to]
          if (b.units[to].buckler) e[kind.endsWith('-block') ? 'blocks' : 'open']++
          else {
            e.unshielded++
            assert(!kind.endsWith('-block'))
          }
        }
        if (b.units[to].k === 5 && lost && hp[to] === 0) fatal = { role: u.k, kind, tick: t, id }
      }
      if (!s) continue
      const k = kit[id]
      const point = (tag) => {
        examples[k + tag] ??= { tick: t, id }
      }
      if (kind === 'fire') {
        s.fired++
        if (w.canFire) {
          s.resumed++
          w.canFire = false
          point('Resume')
        }
        if (w.close) s.nearShots++
        const v = b.units[to]
        if ((u.x - v.x) ** 2 + (u.z - v.z) ** 2 <= (u.r + v.r + 0.5) ** 2) s.atClose++
      }
      if (kind.startsWith('arrow')) {
        s.arrowHits++
        s.arrowHP += lost
      }
      if (kind === 'draw-sword') {
        s.draw++
        w.canFire = false
      }
      if (kind === 'sword-ready') {
        s.drawReady++
        w.ready = t
        w.canCut = true
        w.cut = false
        if (!w.seen) s.personsReady++
        w.seen = true
        point('Draw')
      }
      if (kind.startsWith('cut')) {
        assert(w.canCut)
        if (!w.cut) s.swingUsed++
        w.cut = true
        s.cutHits++
        s.cutHP += lost
        point('Cut')
        if (b.units[to].k === 5) {
          s.cutLord++
          s.cutLordHP += lost
        }
      }
      if (kind === 'draw-bow') {
        assert(w.canCut)
        s.exit++
        w.canCut = false
        if (!w.cut) s.earlyReturn++
        if (t - w.ready <= hz) s.short++
      }
      if (kind === 'bow-ready') {
        s.exitReady++
        w.canFire = true
        point('Return')
      }
      if (kind === 'kit-cancel') s[u.change.to ? 'cancelDraw' : 'cancelExit']++
      if (kind === 'death' && w.canCut && !w.cut) s.deadBeforeCut++
    }
  }
  for (const u of actor) {
    const w = on[u.id],
      s = team[u.id]
    s.people++
    if (u.hp) s.survived++
    if (w.longest) s.near++
    if (w.longest >= hz) s.sustained++
    if (w.entered && (u.dead || b.tick >= w.entered + 3 * hz)) {
      s.observed3s++
      if ((u.dead || b.tick + 1) > w.entered + 3 * hz) s.alive3s++
    }
    if (u.pending) s.changingAtEnd++
    if (u.kit && u.hp && !u.pending) s.finalSword++
  }
  for (const d of data)
    for (const s of Object.values(d)) {
      assert.equal(
        s.draw + s.exit,
        s.drawReady + s.exitReady + s.cancelDraw + s.cancelExit + s.changingAtEnd,
      )
      assert(s.resumed <= s.exitReady && s.exit <= s.drawReady)
    }
  return { data, examples, fatal }
}
function run(index) {
  const job = jobs[index]
  const { seed, i, j, who, pair, field, slopes } = job
  const a = entry(i, who, pair?.[0]),
    d = entry(j, who, pair?.[1]),
    counts = presets[field]
  const start = (p, q) => init(seed, p, q, counts, counts, false, false, true, true, slopes, mask)
  const b = start(a, d)
  const witness = watch(b)
  const reverse = finish(start(d, a))
  mirror(b, reverse)
  return { index, ...job, ...b.result, ...witness, hashes: [packet(b), packet(reverse)] }
}
if (!isMainThread) {
  for (const i of workerData) parentPort.postMessage(run(i))
} else {
  mkdirSync('bows-v23', { recursive: true })
  const file = 'bows-v23/' + mode + '.json',
    part = file + '.partial',
    inputs = fingerprint()
  const info = { mode, mask, version: process.version, inputs }
  const rows = existsSync(part) ? JSON.parse(readFileSync(part)) : { info, rows: [] }
  assert.deepEqual(rows.info, info, 'partial has different inputs')
  const remaining = jobs.map((_, i) => i).filter((i) => !rows.rows.some((r) => r.index === i))
  const size = Math.min(4, availableParallelism(), remaining.length)
  await Promise.all(
    Array.from(
      { length: size },
      (_, idx) =>
        new Promise((ok, fail) => {
          const worker = new Worker(new URL(import.meta.url), {
            workerData: remaining.filter((_, n) => n % size === idx),
            argv: [mode],
          })
          worker.on('message', (r) => {
            rows.rows.push(r)
            if (rows.rows.length % 12 === 0) {
              writeFileSync(part + '.new', JSON.stringify(rows))
              renameSync(part + '.new', part)
              console.log(mode, rows.rows.length, '/', jobs.length)
            }
          })
          worker.on('error', fail)
          worker.on('exit', (code) => (code ? fail(Error('worker ' + code)) : ok()))
        }),
    ),
  )
  assert.deepEqual(inputs, fingerprint())
  rows.rows.sort((a, b) => a.index - b.index)
  assert.deepEqual(
    rows.rows.map((r) => r.index),
    jobs.map((_, i) => i),
  )
  writeFileSync(file + '.new', JSON.stringify(rows))
  renameSync(file + '.new', file)
  if (existsSync(part)) unlinkSync(part)
  console.log('PASS', mode, rows.rows.length, 'matched pairs')
}
