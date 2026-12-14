// Frozen scenarios, fresh seeds, and matched one-variable ablations.
// Reports are saved atomically and partials resume only on identical inputs.
import { Worker, workerData, parentPort, isMainThread } from 'node:worker_threads'
import { readFileSync, writeFileSync, renameSync, existsSync, unlinkSync, mkdirSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { init, finish, report, stats } from './sim.js'
import { mountRules } from './cavalry.js'
import { plans, presets } from './orders.js'
import { mirror } from './arena.js'
import { summary } from './debrief.js'
import { horseLife } from './mounts.js'
const folder = 'mounts-v24/'
const tag = process.argv[2] ?? 'after'
const modes = ['middle','light', 'after', 'heavy', 'full', 'fresh', 'orders', 'reserves']
assert(modes.includes(tag))
const seeds = [17, 53, 901, 2027]
const policy = ['orders', 'reserves'].includes(tag)
const independent = tag === 'fresh' || tag === 'reserves'
const list = independent
  ? ['standard', 'infantry', 'mounted', 'bows', 'line', 'mixed']
  : ['standard', 'mounted', 'bows']
const schedule = independent ? [4069, 8681, 19319, 30251] : seeds
const ensemble = [0, 1, 9, 11]
const pairs = policy
  ? [0, 1, 2, 6, 9, 11].map((k) => [k, k])
  : ensemble.flatMap((k, n) => ensemble.slice(n + 1).map((j) => [k, j]))
const jobs = []
for (const field of list)
  for (const slopes of [false, true])
    for (const seed of schedule) for (const [i, j] of pairs) jobs.push({ i, j, field, slopes, seed })
const hp = tag==='middle'?60:tag === 'light' ? 44 : tag === 'heavy' ? 66 : horseLife
const digest = (x) => createHash('sha256').update(x).digest('hex')
function fingerprint() {
  const files = [
    'middle',
    'mounts',
    'mount-contact',
    'mount-summary',
    'orders',
    'sim',
    'conditions',
    'cavalry',
    'arena',
    'program',
    'terrain',
    'local',
    'debrief',
  ]
  return Object.fromEntries(files.map((k) => [k, digest(readFileSync(k + '.js'))]))
}
function stamp(b) {
  const p = report(b)
  return {
    state: digest(JSON.stringify(p)),
    events: digest(JSON.stringify(p.events)),
    count: p.events.length,
  }
}
const version = mountRules
export function adapt(p, mode) {
  const q = structuredClone(p)
  q.name = mode === 'hold' ? '失马接应' : '失马接敌'
  // Preserve the old prev expressions. Both entries gain exactly one rule.
  const group = ['lance', 'rider']
  const common = {
    group,
    mobility: 'unhorsed',
    target: 'nearest',
    at: [3, 0],
    anchor: 'lord',
    leash: 5,
    cols: 6,
  }
  // Rule zero is kept out of the program's prev tests by rebasing all
  // references to original rule indices in the matched plans.
  const shift = (x) => {
    if (!Array.isArray(x)) return x
    if (x.length === 3 && x[0] === '=' && x[1] === 'prev' && Number.isInteger(x[2]) && x[2] >= 0)
      return ['=', 'prev', x[2] + 1]
    return x.map(shift)
  }
  for (const r of q.rules)
    for (const k of ['if', 'score', 'priority', 'face', 'at']) if (k in r) r[k] = shift(r[k])
  q.rules.unshift({ ...common, mode })
  return q
}
function inspect(b) {
  const side = summary(b).sides
  const contacts = { person: 0, horse: 0, arrow: 0, horseArrow: 0, charge: 0, horseCharge: 0 }
  const crews = b.mounts.map((m) => {
    const u = b.units[m.owner]
    assert.equal(u.mount, m.id)
    assert.equal(u.mounted, !!(u.hp && m.hp))
    assert(!m.loose || !u.hp)
    if (u.fall) {
      assert.equal(m.dead, u.fall)
      assert(!u.fast && !u.run && !u.charge && !u.level)
      if (u.up) assert.equal(u.up, u.stand)
    }
    return {
      id: u.id,
      k: u.k,
      team: u.team,
      mount: m.id,
      hp: u.hp,
      mhp: m.hp,
      died: u.dead,
      lost: m.dead,
      loose: m.loose,
      fall: u.fall,
      up: u.up,
      first: null,
      blade: 0,
      spear: 0,
      fire: 0,
      lord: 0,
      shots: 0,
      handovers: 0,
      interrupted: 0,
      hit: 0,
      steps: 0,
    }
  })
  for (const [t, kind, id, to, n, , , horse] of b.events) {
    if (kind === 'end') continue
    const u = b.units[id],
      v = b.units[to]
    if (n || horse) {
      assert.notEqual(!!n, !!horse)
      const target = b.mounts[v.mount]
      if (target && (!target.exit || target.exit >= t)) {
        contacts[horse ? 'horse' : 'person']++
        if (kind.startsWith('arrow')) contacts[horse ? 'horseArrow' : 'arrow']++
        if (kind.startsWith('charge')) contacts[horse ? 'horseCharge' : 'charge']++
      } else assert(!horse)
    }
    const q = crews[u.mount]
    if (!q) continue
    if (kind === 'kit-cancel' && q.fall === t) q.interrupted++
    if ((n || horse) && !kind.startsWith('arrow')) q.hit++
    if (kind === 'fire') q.shots++
    if (!q.fall || t <= q.fall) continue
    assert(!kind.startsWith('charge'))
    if (kind.startsWith('arrow')) continue
    if (n || horse || kind === 'fire') {
      assert(q.up && t >= q.up)
      q.first ??= { t, kind }
      q[kind === 'fire' ? 'fire' : q.k === 5 ? 'lord' : kind.startsWith('cut') ? 'blade' : 'spear']++
    }
    if (['sword-ready', 'lance-ready', 'bow-ready'].includes(kind)) q.handovers++
  }
  for (const { tick, groups } of b.decisions)
    for (const g of groups)
      for (const id of g.ids) {
        const c = crews[b.units[id].mount]
        if (c?.fall && tick >= c.fall) c.steps++
      }
  for (const [team, s] of side.entries()) {
    const theirs = b.units.filter((v) => v.team !== team)
    assert.equal(
      s.damage,
      theirs.reduce((n, v) => n + (v.capacity ?? stats[v.k][0]) - v.hp, 0),
    )
    const own = crews.filter((c) => c.team === team)
    const m = s.mounts
    assert.equal(
      m.horseDamage,
      b.mounts.filter((v) => v.team !== team).reduce((n, v) => n + v.capacity - v.hp, 0),
    )
    assert.equal(m.fought, own.filter((c) => c.first).length)
    assert.equal(
      m.footActions,
      own.reduce((a, c) => a + c.blade + c.fire + c.spear + c.lord, 0),
    )
    assert.equal(m.total, m.lost + m.loose + m.riding)
    assert.equal(m.fallen, m.recovered + m.interrupted + m.stillDown)
    assert.equal(m.lost, m.fallen + m.joint)
  }
  return {
    contacts,
    crews,
    sides: side.map((s) => ({ alive: s.alive, lord: s.lord, damage: s.damage, ...s.mounts })),
  }
}
function run(index) {
  const job = jobs[index]
  const { i, j, seed, field, slopes } = job
  const one = policy ? adapt(plans[i], 'attack') : plans[i],
    two = policy ? adapt(plans[j], 'hold') : plans[j]
  const play = (a, c) => {
    const b = init(seed, a, c, presets[field], presets[field], false, false, true, true, slopes, version)
    for (const m of b.mounts) {
      m.hp = m.capacity = hp
      if (tag === 'full') {
        const u = b.units[m.owner]
        u.hp = u.capacity = stats[u.k][0]
      }
    }
    return finish(b)
  }
  const a = play(one, two),
    b = play(two, one)
  mirror(a, b)
  return { index, ...job, ...a.result, ...inspect(a), hashes: [stamp(a), stamp(b)] }
}

if (!isMainThread) {
  for (const index of workerData) parentPort.postMessage(run(index))
} else {
  mkdirSync(folder, { recursive: true })
  const target = folder + tag + '.json',
    partial = target + '.partial'
  const info = { tag, version, hp, inputs: fingerprint(), node: process.version }
  const saved = existsSync(partial) ? JSON.parse(readFileSync(partial)) : { info, rows: [] }
  assert.deepEqual(info, saved.info)
  const missing = jobs.map((_, i) => i).filter((i) => !saved.rows.some((r) => r.index === i))
  const n = Math.min(5, availableParallelism(), missing.length)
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
  console.log('PASS', tag, saved.rows.length, 'mirrored groups')
}
