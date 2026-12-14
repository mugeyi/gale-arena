// No page, worker, replay or warmup. Each count is debited before init.
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { init, step, report, hz, limit } from '../sim.js'
import { inspectPlan, parsePlan, mirror, api, rules, format } from '../arena.js'
import { archive } from '../replay.js'
import { sources } from '../source-inputs.js'
const dir = 'm43-round1/',
  stage = process.argv[2]
const input = (f) => JSON.parse(readFileSync(dir + f))
const m = input('manifest.json'),
  cut = input('history.json').cut
const sha = (x) => createHash('sha256').update(x).digest('hex')
const hash = (x) => sha(JSON.stringify(x))
const save = (file, x, indent = 0) =>
  writeFileSync(dir + file, JSON.stringify(x, null, indent) + '\n', { flag: 'wx' })
assert(['main', 'extra'].includes(stage))
assert.deepEqual(
  [api, rules, format, hz, limit, process.version],
  [m.api, m.rules, m.format, m.hz, m.limit, m.node],
)
assert.deepEqual(sources(['arena.js', 'sim.js', 'orders.js', 'replay.js']), m.engines)
for (const [f, h] of Object.entries(m.code)) assert.equal(sha(readFileSync(f)), h, f)
const plans = {}
for (const [key, { path, sha256, id }] of Object.entries(m.files)) {
  const bytes = readFileSync(path)
  assert.equal(sha(bytes), sha256)
  plans[key] = parsePlan(bytes)
  assert.equal((await inspectPlan(plans[key])).id, id)
}
const ledger = dir + 'ledger.ndjson'
const prior = existsSync(ledger)
  ? readFileSync(ledger, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l))
  : []
assert.equal(prior.length, stage === 'main' ? 0 : 74)
if (stage === 'extra') {
  const screen = input('main.json').filter((r) => r.id.startsWith('escape'))
  assert.equal(screen.length, 6)
  assert(
    screen.some(
      ({ forward: { D, E } }) =>
        D.winner !== E.winner || D.reason !== E.reason || (E.reason === 'timeout' && E.sides[0].escape),
    ),
  )
}
const blocks = m.blocks.filter((v) => v.id.startsWith('extra') === (stage === 'extra'))
assert.equal(
  blocks.reduce((n, b) => n + 2 * Object.keys(b.cases).length, 0),
  stage === 'main' ? 74 : 16,
)
mkdirSync(dir + stage)
const fingerprint = sha(readFileSync(dir + 'manifest.json'))
let count = prior.length
function begin(block, variant, swap) {
  const ids = block.cases[variant].slice()
  if (swap) ids.reverse()
  const log = { n: ++count, block: block.id, variant, swap, ids, manifest: fingerprint }
  assert(count <= 90)
  appendFileSync(ledger, JSON.stringify(log) + '\n')
  const roster = m.fields[block.field]
  const b = init(
    block.seed,
    ...ids.map((k) => plans[k]),
    roster,
    roster,
    false,
    false,
    true,
    true,
    m.slopes,
  )
  const lords = b.units.filter((u) => u.k === 5)
  const sides = ids.map((key, i) => ({
    key,
    lord: lords[i].id,
    late: null,
    escape: null,
    contact: null,
    attack: null,
    contacts: [],
    commands: [],
    starts: [],
    events: [],
    escort: 0,
    pursuit: tracker(),
    after: tracker(),
  }))
  return { b, ids, lords, sides, samples: [], cursor: 0 }
}
const tracker = () => ({
  targetSteps: 0,
  explicit: 0,
  explicitAdvance: 0,
  advance: 0,
  advancers: [],
  close: 0,
  starts: 0,
  hits: 0,
  personDamage: 0,
  mountDamage: 0,
  firstAim: null,
  firstHit: null,
})
const round = (x) => Math.round(x * 100) / 100
function snapshot(s) {
  const { b, lords, sides } = s
  if (s.samples.at(-1)?.tick === b.tick) return
  s.samples.push({
    tick: b.tick,
    teams: lords.map((u, i) => {
      const army = b.units.filter((v) => v.team === i && v.k !== 5 && v.hp)
      return {
        n: army.length,
        hp: army.reduce((n, v) => n + v.hp, 0),
        x: round(u.x),
        z: round(u.z),
        path: round(u.path),
        lord: u.hp,
        horse: b.mounts[u.mount].hp,
        riding: u.mounted,
        fall: u.fall,
        up: u.up,
        escort: sides[i].escort,
      }
    }),
  })
}
function track(s, from) {
  const { b, sides, lords } = s,
    t = b.tick
  const decision = (t - 1) % 10 === 0,
    events = b.events.slice(s.cursor)
  s.cursor = b.events.length
  for (const u of b.units) {
    if (!u.hp && u.dead !== t) continue
    const i = u.team,
      r = sides[i],
      c = u.cmd,
      v = lords[1 - i]
    const rule = b.plans[i].rules[c?.group]
    const start = u.wind > 0 && u.animEnd === t + u.pre - 1 && u.wind === u.pre - 1
    if (u.k === 5) {
      if (decision) {
        const k = cut[Number(r.key.slice(1))]
        if (k && c?.group === k.index && rule.after === k.after && c.mode === 'attack') r.late ??= t
        if (c?.mode === 'attack') r.attack ??= t
        const cmd = [c?.group, c?.mode, c?.target, round(c?.x), round(c?.z)]
        const last = r.commands.at(-1)
        if (!last || cmd.some((x, j) => last[j + 1] !== x)) r.commands.push([t, ...cmd])
        if (r.key === 'E4' && b.memory[i][12]) r.escape ??= t
      }
      if (u.contact) {
        r.contact ??= t
        const last = r.contacts.at(-1)
        if (last && last[1] === t - 1) last[1] = t
        else r.contacts.push([t, t])
      }
      if (start) r.starts.push([t, u.aim])
      continue
    }
    if (rule?.anchor === 'lord') r.escort++
    const flagged = c?.mode === 'attack' && c.target === v.id
    const dx = v.px - u.px,
      dz = v.pz - u.pz,
      dist = Math.hypot(dx, dz)
    const end = Math.hypot(v.x - u.x, v.z - u.z)
    const approach = flagged && end < dist && (u.x - u.px) * dx + (u.z - u.pz) * dz > 0.02 * dist
    for (const a of from && t >= from ? [r.pursuit, r.after] : [r.pursuit]) {
      if (flagged) {
        a.targetSteps++
        if (rule.target === 'lord') a.explicit++
        if (approach) {
          a.advance++
          if (rule.target === 'lord') a.explicitAdvance++
          if (!a.advancers.includes(u.id)) a.advancers.push(u.id)
        }
        if (end <= 3) a.close++
      }
      if (start && u.aim === v.id) {
        a.starts++
        a.firstAim ??= t
      }
    }
  }
  for (const e of events) {
    const [tick, kind, id, target, power, , , horse] = e
    if (kind === 'end') continue
    for (const r of sides) if (id === r.lord || target === r.lord) r.events.push(e)
    if (!power && !horse) continue
    const u = b.units[id]
    if (u.k !== 5 && target === lords[1 - u.team].id) {
      const r = sides[u.team]
      for (const a of from && t >= from ? [r.pursuit, r.after] : [r.pursuit]) {
        a.hits++
        a.personDamage += power
        a.mountDamage += horse || 0
        a.firstHit ??= tick
      }
    }
  }
  if (
    t % 200 === 0 ||
    [1700, 1760].includes(t) ||
    sides.some((r) => r.late === t || r.escape === t) ||
    b.result ||
    t === from
  )
    snapshot(s)
}
// Compare complete mutable state plus the append-only log deltas. No mutation of the game.
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
function frame(s) {
  const { plans, events, decisions, ...rest } = s.b
  const ev = events.slice(s.ne ?? 0),
    orders = decisions.slice(s.nd ?? 0)
  s.ne = events.length
  s.nd = decisions.length
  s.ev = JSON.stringify(ev)
  s.state = sha(JSON.stringify([rest, orders, ev]))
}
const action = (c) => {
  if (!c) return null
  const { group, column, quota, candidates, rankReturn, ox, oz, ...fields } = c
  return fields
}
function compare(a, b, d) {
  const t = a.b.tick
  if (t !== b.b.tick) return
  d.through = t
  if (a.state !== b.state) d.state ??= t
  if (a.ev !== b.ev) d.event ??= t
  if (d.command && !d.otherMotion) {
    if (a.b.units.some((u, i) => u.k !== 5 && (u.x !== b.b.units[i].x || u.z !== b.b.units[i].z)))
      d.otherMotion = t
  }
  if ((t - 1) % 10 !== 0 || (d.action && d.ordinary)) return
  const changed = [],
    raw = [],
    motion = [],
    chief = []
  for (const u of a.b.units) {
    const v = b.b.units[u.id]
    if ((!u.hp && u.dead !== t) || (!v.hp && v.dead !== t)) continue
    if (!equal(u.cmd, v.cmd)) {
      const active = !equal(action(u.cmd), action(v.cmd))
      if (u.k === 5) chief.push({ id: u.id, active, a: u.cmd, b: v.cmd })
      else {
        raw.push(u.id)
        if (active) changed.push(u.id)
      }
    }
    if (u.k !== 5 && (u.x !== v.x || u.z !== v.z)) motion.push(u.id)
  }
  if (chief.length && !d.command) {
    d.command = t
    d.first = { chief, ordinaryAction: changed, ordinaryRaw: raw, ordinaryMotion: motion }
    if (motion.length) d.otherMotion ??= t
  }
  if (chief.some((x) => x.active)) d.action ??= t
  if (changed.length) d.ordinary ??= t
}
function run(block, swap) {
  const states = Object.fromEntries(Object.keys(block.cases).map((k) => [k, begin(block, k, swap)]))
  const contrasts = Object.fromEntries(block.contrasts.map((k) => [k, {}]))
  const all = Object.values(states)
  let from = null
  for (const s of all) {
    snapshot(s)
    frame(s)
  }
  function check() {
    for (const [key, d] of Object.entries(contrasts)) {
      const [x, y] = key.split(':')
      compare(states[x], states[y], d)
    }
  }
  check()
  while (all.some((s) => !s.b.result)) {
    const active = all.filter((s) => !s.b.result)
    for (const s of active) step(s.b)
    const i = +swap
    if (states.E?.b.memory[i][12]) from ??= states.E.b.tick
    for (const s of active) {
      track(s, from)
      frame(s)
    }
    check()
  }
  for (const d of Object.values(contrasts)) {
    d.prefixOK = d.command ? d.state === d.command : !Object.hasOwn(d, 'state')
    d.prefixThrough = d.command ? d.command - 1 : d.through
  }
  const results = {}
  for (const [k, s] of Object.entries(states)) {
    const file = archive(s.b)
    assert.equal(file.movementVersion, m.movementVersion)
    const emit =
      !swap &&
      ((block.id === 'late-3-9-4' && ['OO', 'DD'].includes(k)) || block.id === 'escape-standard-P1-1')
    if (emit) save(stage + '/' + block.id + '-' + k + '.json', file)
    results[k] = {
      ...s.b.result,
      report: hash(report(s.b)),
      events: hash(s.b.events),
      from,
      sides: s.sides,
      samples: s.samples,
    }
  }
  return { states, results, contrasts }
}
const rows = []
for (const block of blocks) {
  const a = run(block, false),
    b = run(block, true)
  for (const k in block.cases) mirror(a.states[k].b, b.states[k].b)
  const row = {
    id: block.id,
    mirror: true,
    forward: a.results,
    swap: b.results,
    comparisons: a.contrasts,
    reverseComparisons: b.contrasts,
  }
  rows.push(row)
  console.log(
    count,
    block.id,
    Object.values(a.results)
      .map((v) => v.winner + '/' + v.reason + '/' + v.tick)
      .join(' '),
    Object.values(a.contrasts)
      .map((d) => (d.prefixOK ? 'ok' : 'CHECK'))
      .join(','),
  )
}
save(stage + '.json', rows)
