// Run from the project root. Emits JSON on stdout and never writes game files.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { manifest, sha } from '../kit-manifest.mjs'
import { builtin, parsePlan } from '../arena.js'
import { decide, validate, roster } from '../orders.js'
import { startBattle, step, report } from '../sim.js'
import { shieldLine } from '../local.js'
import { diagnose } from './inspect.mjs'

const digest = (v) => sha(JSON.stringify(v))
const filePlan = (file) => parsePlan(readFileSync(file))
const meta = {
  head: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  runtime: [process.version, process.platform, process.arch],
  engine: manifest.engine,
  kit: manifest.name,
  manifest: digest(manifest),
  api: manifest.api,
  rules: manifest.rules,
  combat: manifest.combatVersion,
  check: sha(readFileSync(new URL(import.meta.url))),
  inspect: sha(readFileSync(new URL('./inspect.mjs', import.meta.url))),
}
assert.equal(meta.combat, 2)
async function accept(p) {
  const result = await diagnose(p)
  assert.equal(result.accepted, true, result.error)
  return result
}
async function reject(p, message) {
  const result = await diagnose(p)
  assert.equal(result.accepted, false)
  assert.match(result.error, message)
  return result
}

async function census() {
  const inputs = builtin.map((p, i) => ['builtin/' + i, p])
  for (const f of Object.keys(manifest.files).filter((f) => f.endsWith('.json'))) {
    const p = JSON.parse(readFileSync(f))
    if (Array.isArray(p.rules)) inputs.push([f, filePlan(f)])
  }
  const docs = readFileSync('STRATEGY.md', 'utf8').matchAll(/\x60{3}json\r?\n([\s\S]*?)\x60{3}/g)
  for (const [i, m] of [...docs].entries()) {
    const p = JSON.parse(m[1])
    if (Array.isArray(p.rules)) inputs.push(['STRATEGY.md/json/' + i, p])
  }
  const unique = new Map()
  for (const [source, p] of inputs) {
    const { name, id, cost, rules, assignments, memory, items, shadowed } = await accept(p)
    if (!unique.has(id)) {
      const scores = items.filter((x) => x.path.endsWith('.score')).map((x) => x.cost)
      unique.set(id, {
        name,
        id,
        sources: [],
        rules,
        assignments,
        written: memory.written.length,
        carry: memory.carry.length,
        live: memory.peak,
        compactBytes: Buffer.byteLength(JSON.stringify(p)),
        cost,
        scores,
        shadowed,
      })
    }
    unique.get(id).sources.push(source)
  }
  const plans = [...unique.values()]
  const costs = plans.map((p) => p.cost).sort((a, b) => a - b)
  const mid = costs.length / 2
  return {
    inputs: inputs.length,
    unique: plans.length,
    medianCost: (costs[Math.ceil(mid) - 1] + costs[Math.floor(mid)]) / 2,
    fullRegisters: plans.filter((p) => p.written === 16).length,
    customScore: plans.filter((p) => p.scores.length).length,
    withShadowed: plans.filter((p) => p.shadowed.length).length,
    shadowedRules: plans.reduce((n, p) => n + p.shadowed.length, 0),
    plans,
  }
}

const attack = { group: '*', mode: 'attack' }
const plan = (rules, program = []) => ({ name: '检查', rules, program })
const copies = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
const nest = (n) => (n ? ['abs', nest(n - 1)] : 1)
async function limits() {
  const rules = (n) => copies(n, (i) => ({ ...attack, after: i, until: i + 1 }))
  const writes = (n) => copies(n, () => ['m15', 1])
  await accept(plan(rules(32), writes(32)))
  await reject(plan(rules(33)), /rules/)
  await reject(plan([attack], writes(33)), /32 次赋值/)
  await reject(plan([attack], [['m16', 0]]), /m15/)
  const guard = { ...attack, group: 'guard' }
  const shadow = await accept(plan([{ ...guard, quota: 1 }, guard, guard, attack, attack]))
  assert.deepEqual(shadow.shadowed, ['rules[2]', 'rules[4]'])
  const memory = (
    await accept(
      plan(
        [{ ...attack, if: ['+', 'm0', 'm1'] }],
        [
          ['m0', 'm1'],
          ['m1', 'm2'],
        ],
      ),
    )
  ).memory
  assert.deepEqual(memory.carry, ['m1'])
  assert.deepEqual(memory.unwritten, ['m2'])
  assert.equal(memory.reuse, undefined)
  await accept(plan([attack], [['m0', nest(14)]]))
  await reject(plan([attack], [['m0', nest(15)]]), /14 层/)
  const bytes = Buffer.from(JSON.stringify(plan([attack])))
  const padded = Buffer.concat([bytes, Buffer.alloc(32768 - bytes.length, 32)])
  await accept(parsePlan(padded))
  assert.throws(() => parsePlan(Buffer.concat([padded, Buffer.from(' ')])), /32 KB/)
  const boundary = plan(
    [...rules(26).map((r) => ({ ...r, score: 'it.hp' })), { ...attack, if: nest(9) }],
    [...writes(31), ['m15', nest(4)]],
  )
  const exact = await accept(boundary)
  assert.equal(exact.cost, 65536)
  boundary.program[31][1] = nest(5)
  const over = await reject(boundary, /预算/)
  assert.equal(over.estimatedCost, 65537)
  const single = {
    group: 'lance',
    mode: 'attack',
    quota: 1,
    score: ['pace', 'me.x', 'me.z', 'it.x', 'it.z'],
  }
  const pace = await reject(plan([single]), /预算/)
  assert.equal(pace.estimatedCost, 92501)
  const distance = builtin[8].rules[9].score[1]
  const bow = filePlan('formation.json').rules[6].score
  const three = await reject(
    plan([
      builtin[8].rules[9],
      { group: 'rider', mode: 'kite', score: ['+', distance, ['*', 0.1, 'it.hp']] },
      { group: 'bow', mode: 'attack', score: bow },
    ]),
    /预算/,
  )
  assert.equal(three.estimatedCost, 82500)
  assert.equal(three.firstOver, 'rules[2].score')
  const two = structuredClone(builtin[8])
  two.rules[11].score = bow
  const extended = await reject(two, /预算/)
  assert.equal(extended.estimatedCost, 72972)
  const scan = ['sum', 'enemies', ['=', 'it.role', 3]]
  await reject(plan([attack], [['m0', ['sum', 'allies', scan]]]), /不支持/)
  await reject(plan([{ ...attack, score: scan }]), /不支持/)
  await reject(plan([{ ...attack, score: 'it.transit' }]), /不支持/)
  await reject(plan([{ ...attack, mode: 'kite', range: 'm0' }]), /range/)
  const shared = await accept(
    plan(
      [{ ...attack, if: 'me.foot', score: 'wall.size' }],
      [
        ['m0', 'wall.x'],
        ['m1', 'alert.x'],
      ],
    ),
  )
  assert.deepEqual(shared.shared, { wall: 3000, survey: 5000 })
  assert.equal(shared.cost, 10552)
  const extra = { ...plan([attack]), note: 'extra' }
  assert.equal(validate(extra), extra)
  await reject(extra, /策略仅接受/)
  return {
    largestAccepted: {
      rules: 32,
      assignments: 32,
      register: 'm15',
      depth: 14,
      bytes: 32768,
      cost: exact.cost,
    },
    overByOneRejected: true,
    paceWithQuota: pace.estimatedCost,
    threeScores: three.estimatedCost,
    extendedRotation: extended.estimatedCost,
    extraKey: { validate: true, inspectPlan: false },
  }
}

// Minimal synthetic snapshots. Only the status of the first forward lancer changes.
const unit = (id, role, x, z = 0, index = 0) => ({ id, role, x, z, index, face: 0, hp: 80 })
function wallAhead() {
  const own = [unit(0, 0, -14), unit(1, 5, -30)]
  const cases = [0, 1].map((unhorsed) => {
    const enemies = [
      ...copies(7, (i) => unit(50 + i, 0, 10, (i - 3) * 1.5, i)),
      { ...unit(57, 3, 1), unhorsed },
      unit(58, 3, 2, 1, 1),
      unit(59, 4, 3, -1),
      unit(60, 5, 30),
    ]
    const memory = Array(16).fill(0)
    const { group, leash } = decide(builtin[10], own, enemies, 5, memory).find((c) => c.id === 0)
    return { unhorsed, ahead: shieldLine(enemies).ahead, m0: memory[0], group, leash }
  })
  assert.deepEqual(
    cases.map((c) => [c.ahead, c.m0, c.group, c.leash]),
    [
      [3, 0, 10, 3.3],
      [2, 1, 3, 1],
    ],
  )
  return cases
}

async function hoist() {
  const condition = ['>', ['sum', 'enemies', ['=', 'it.role', 3]], 2]
  const make = (expr, program) =>
    plan(
      [
        ...['guard', 'bow', 'rider'].map((group) => ({
          group,
          mode: 'attack',
          target: 'lance',
          if: expr,
        })),
        attack,
      ],
      program,
    )
  const before = make(condition),
    after = make('m0', [['m0', condition]])
  const direct = (await accept(before)).cost,
    cached = (await accept(after)).cost
  assert.deepEqual([direct, cached], [22950, 303])
  const own = [0, 2, 4, 5].map((r, i) => unit(i, r, 0))
  const tests = []
  for (const n of [0, 1, 2, 3, 4]) {
    const enemies = [unit(50, 5, 20), ...copies(n, (i) => unit(51 + i, 3, 10 + i, 0, i))]
    const run = (p) => decide(p, own, enemies, 0, Array(16).fill(0))
    const commands = run(before)
    assert.deepEqual(commands, run(after))
    const matched = commands.filter((c) => c.group < 3).length
    assert.equal(matched, n > 2 ? 3 : 0)
    tests.push({ lances: n, matched })
  }
  return { direct, cached, tests }
}

// Compare two legal plans under the same V2 engine. m0 is consumed by m8
// before m9 is first assigned. Neither temporary is read across decisions.
async function reuse() {
  const seed = 20261220
  const original = filePlan('rotation.json'),
    opponent = filePlan('formation.json')
  const base = await accept(original)
  assert.deepEqual(base.memory.reuse, ['m0', 'm9'])
  const compact = structuredClone(original)
  const rename = (x) => (Array.isArray(x) ? x.map(rename) : x === 'm9' ? 'm0' : x)
  compact.program = rename(original.program)
  const alternative = await accept(compact)
  assert.equal(alternative.memory.written.length, 15)
  assert.deepEqual(alternative.memory.unwritten, [])
  assert.equal(alternative.cost, base.cost)
  const runs = []
  for (const side of [0, 1]) {
    const start = (p) => (side ? startBattle(seed, opponent, p) : startBattle(seed, p, opponent))
    const a = start(original),
      b = start(compact)
    const scoring = a.plans.map((p) => ({
      name: p.name,
      peak: 0,
      total: 0,
      staticPairs: p.rules.filter((r) => 'score' in r).length * 2500,
    }))
    let decisions = 0
    while (!a.result) {
      const issuing = a.tick % 10 === 0
      const live = issuing && a.units.filter((u) => u.hp > 0)
      step(a)
      step(b)
      assert.deepEqual(a.result, b.result)
      if (!issuing) continue
      decisions++
      assert.deepEqual(
        a.units.map((u) => u.cmd),
        b.units.map((u) => u.cmd),
      )
      for (const [team, stats] of scoring.entries()) {
        // All scored rules in these two inputs evaluate the whole enemy pool.
        const groups = a.groups[team].filter((g) => {
          const rule = a.plans[team].rules[g.rule ?? g.id]
          if (!('score' in rule)) return false
          assert.equal(rule.target, undefined)
          return true
        })
        const count =
          groups.reduce((sum, g) => sum + g.ids.length, 0) *
          live.filter((u) => u.team !== team).length
        stats.total += count
        stats.peak = Math.max(stats.peak, count)
      }
    }
    const { memory, ...left } = report(a),
      { memory: other, ...right } = report(b)
    assert.deepEqual(left, right)
    assert.deepEqual(memory[1 - side], other[1 - side])
    for (const slot of base.memory.carry)
      assert.equal(memory[side][+slot.slice(1)], other[side][+slot.slice(1)])
    runs.push({
      side,
      decisions,
      tick: a.tick,
      events: a.events.length,
      reportWithoutMemory: digest(left),
      scoring,
    })
  }
  return {
    seed,
    roster,
    slopes: false,
    original: base.id,
    compact: alternative.id,
    opponent: (await accept(opponent)).id,
    registers: [base.memory.written.length, alternative.memory.written.length],
    cost: base.cost,
    runs,
  }
}

console.log(
  JSON.stringify(
    {
      meta,
      census: await census(),
      limits: await limits(),
      wallAhead: wallAhead(),
      hoist: await hoist(),
      ...(process.argv.includes('--battle') ? { reuse: await reuse() } : {}),
    },
    null,
    2,
  ),
)
