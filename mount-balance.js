// Frozen scenarios, fresh seeds, and matched one-variable ablations.
// Reports are saved atomically and partials resume only on identical inputs.
import { Worker, workerData, parentPort, isMainThread } from 'node:worker_threads'
import { readFileSync, writeFileSync, renameSync, existsSync, unlinkSync, mkdirSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { init, finish, step, report, stats } from './sim.js'
import { mountRules, enemyGap } from './cavalry.js'
import { plans, presets, roles } from './orders.js'
import { mirror } from './arena.js'
import { summary } from './debrief.js'
import { kitPlan } from './riding-display.js'
import { horseLife, capHP, down } from './mounts.js'
const folder = 'mounts-v24/'
// Offline controls below are loadout omissions at deployment. No such
// option exists in an imported plan or tournament. The actual simulation,
// unit motion and post-fall equipment rules are left unchanged.
const tag = process.argv[2] ?? 'balance'
const quick = tag === 'smoke'
assert(quick || tag === 'balance')
const jobs = []
const variants = ['primaryOnly', 'preferPrimary', 'preferSidearm']
for (const k of [2, 3, 4])
  for (const variant of k === 3 ? [...variants, 'noMountedShield', 'neitherMounted'] : variants)
    for (const field of quick ? ['standard'] : Object.keys(presets))
      for (const slopes of quick ? [false] : [false, true])
        for (const seed of quick ? [17] : [9817, 13127])
          for (const i of quick ? [0] : [0, 1, 2, 11]) jobs.push({ i, seed, field, slopes, k, variant })
const hp = horseLife
const digest = (x) => createHash('sha256').update(x).digest('hex')
function fingerprint() {
  const files = [
    'mount-balance',
    'riding-display',
    'classic',
    'returns',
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

function contactLog(b, k) {
  const squad = b.units.filter((u) => u.k === k)
  const windows = squad.map((u) => ({ u, close: 0, press: 0, sword: 0, first: 0 }))
  while (!b.result) {
    const live = b.units.filter((u) => u.hp)
    for (const w of windows) {
      const u = w.u
      if (!u.hp || w.press) continue
      // Test the same edge distance regardless of base range or preference.
      // Do not count a prone body as holding a position.
      const close = !down(u) && enemyGap(u, live) <= 0.78
      w.close = close ? w.close + 1 : 0
      if (w.close === 8) {
        w.press = b.tick + 1
        w.sword = u.kit
      }
    }
    step(b)
  }
  return windows
}
function inspect(b, k, windows) {
  const log = summary(b)
  const rows = log.sides.map((s) => ({
    alive: s.alive,
    lord: s.lord,
    lost: s.mounts.lost,
    fallen: s.mounts.fallen,
    recovered: s.mounts.recovered,
    fought: s.mounts.fought,
    deathFrom: [],
    n: 0,
    aliveK: 0,
    close: 0,
    risk: 0,
    survived: 0,
    noSwordDeath: 0,
    readyAtPress: 0,
    drew: 0,
    stopped: 0,
    sword: 0,
    returning: 0,
    noContact: 0,
    resumed: 0,
    returned: 0,
    late: 0,
    shot: 0,
    cut: 0,
    cutDamage: 0,
    cutHorse: 0,
    strike: 0,
    charge: 0,
    blocks: 0,
    activeLoss: 0,
    personDamage: 0,
    mountDamage: 0,
    received: 0,
    lateWindow: 0,
  }))
  const events = b.events
  const hp = b.units.map((u) => capHP(u, stats)),
    horse = b.mounts.map((v) => v.capacity)
  const inHand = new Set(),
    used = new Set(),
    pending = new Set(),
    returned = new Set()
  const first = new Map()
  for (const [tick, kind, id, target, n, aux, , h] of events) {
    if (kind === 'end') continue
    const u = b.units[id],
      victim = b.units[target]
    const r = rows[u.team]
    if (u.k === k) {
      if (kind === 'draw-sword') {
        r.drew++
        pending.add(id)
        returned.delete(id)
      }
      if (kind === 'kit-cancel') {
        r.stopped++
        pending.delete(id)
      }
      if (kind === 'sword-ready') {
        r.sword++
        inHand.add(id)
        used.delete(id)
        pending.delete(id)
        if (!first.has(id)) first.set(id, tick)
      }
      if (kind === 'draw-lance' || kind === 'draw-bow') {
        r.returning++
        pending.add(id)
        if (!used.has(id)) r.noContact++
        inHand.delete(id)
      }
      if (kind === 'on-foot' && u.mount != null && b.units[id].up) {
        if (aux) inHand.add(id)
      }
      if (kind === 'bow-ready' || kind === 'lance-ready') {
        r.returned++
        returned.add(id)
        pending.delete(id)
      }
      const strike = kind.startsWith('strike'),
        charge = kind.startsWith('charge')
      if (kind === 'fire') r.shot++
      if (charge) r.charge++
      if (strike) r.strike++
      if ((kind === 'fire' || charge || strike) && returned.delete(id)) r.resumed++
    }
    if (!(n || h)) continue
    if (n && victim.k === 5 && tick === b.tick && victim.dead)
      rows[victim.team].deathFrom.push([u.k, kind])
    const mi = victim.mount
    const person = n ? Math.min(n, hp[target]) : 0
    const mount = h ? Math.min(h, horse[mi]) : 0
    hp[target] -= person
    if (h) horse[mi] -= mount
    if (u.k === k) {
      r.personDamage += person
      r.mountDamage += mount
      if (kind.startsWith('cut')) {
        used.add(id)
        r.cut++
        r.cutDamage += person
        r.cutHorse += mount
      }
    }
    if (victim.k === k) {
      const v = rows[victim.team]
      v.received += person
      if (pending.has(target)) v.activeLoss += person
      if (kind.endsWith('-block')) {
        v.blocks++
        if (inHand.has(target)) used.add(target)
      }
    }
  }
  for (const w of windows) {
    const u = w.u,
      r = rows[u.team]
    r.n++
    if (u.hp) r.aliveK++
    if (!w.press) continue
    r.close++
    if (w.sword) r.readyAtPress++
    const ready = first.get(u.id)
    // Censor a window if the match ended before its observation period
    // and the person is still alive. Do not credit a truncated 3 s survival.
    if (u.dead || b.tick >= w.press + 60) {
      r.risk++
      if (!u.dead || u.dead > w.press + 60) r.survived++
      else if (!ready) r.noSwordDeath++
    }
    if (!ready || ready >= w.press) {
      if (u.dead || b.tick >= w.press + 35) r.lateWindow++
      if (!ready && u.dead && u.dead <= w.press + 35) r.late++
    }
  }
  for (const r of rows) {
    assert.equal(!!r.deathFrom.length, r.lord === 0)
    assert(r.noContact <= r.returning && r.returned <= r.returning && r.sword <= r.drew)
    assert(r.resumed <= r.returned && r.risk <= r.close && r.survived <= r.risk)
  }
  assert.deepEqual(
    hp,
    b.units.map((u) => u.hp),
  )
  assert.deepEqual(
    horse,
    b.mounts.map((m) => m.hp),
  )
  return rows
}
function run(index) {
  const job = jobs[index],
    { i, k, seed, field, variant, slopes } = job
  const base = kitPlan(plans[i], { [roles[k]]: 'auto' })
  const candidate = variant.startsWith('prefer') ? kitPlan(base, { [roles[k]]: variant }) : base
  const deploy = (team) => {
    const b = init(
      seed,
      team ? base : candidate,
      team ? candidate : base,
      presets[field],
      presets[field],
      false,
      false,
      true,
      true,
      slopes,
      version,
    )
    assert(b.mounts.every((m) => m.hp === hp))
    for (const u of b.units)
      if (u.team === team && u.k === k) {
        if (variant === 'primaryOnly' || variant === 'neitherMounted') u.secondary = false
        if (variant === 'noMountedShield' || variant === 'neitherMounted') {
          assert(k === 3 && u.buckler)
          u.buckler = false
        }
      }
    return b
  }
  const a = deploy(0)
  const windows = contactLog(a, k)
  const b = finish(deploy(1))
  mirror(a, b)
  const sides = inspect(a, k, windows)
  if (['primaryOnly', 'neitherMounted'].includes(variant)) assert(!sides[0].drew && !sides[0].cut)
  return { index, ...job, ...a.result, sides, hashes: [stamp(a), stamp(b)] }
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
  const n = Math.min(quick ? 2 : 5, availableParallelism(), missing.length)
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
