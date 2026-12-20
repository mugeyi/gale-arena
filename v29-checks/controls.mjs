import assert from 'node:assert/strict'

// Fixed snapshots make eligibility, fallback and disappearance independently testable.
export async function controls(load, read) {
  const { inspectPlan } = await load('arena.js')
  const { compile } = await load('strategy/compiler.js')
  const { diagnose } = await load('strategy/diagnose.js')
  const { decide } = await load('orders.js')
  const { startBattle, observe, step } = await load('sim.js')
  const attack = { group: '*', mode: 'attack' }
  const plan = (unit, rules = [attack], extra = {}) => ({
    name: '协同对照',
    planner: { coordination: [], unit, ...extra },
    rules,
  })
  const source = async (unit, rules, extra = {}) =>
    (
      await compile({
        source: 'gale-source/2',
        ...plan(unit, rules, extra),
      })
    ).plan
  const small = [2, 0, 0, 1, 0]
  function scene(p, counts = small) {
    const b = startBattle(17, p, undefined, counts, counts)
    const [own, foes] = observe(b.units, 0, true, 0, b.mounts)
    for (const u of [...own, ...foes]) u.slot = b.units[u.id].idx
    const table = (name) => b.tables[0][p.planner.tables.findIndex((t) => t[0] === name)]
    function beat(time = 0) {
      const members = new Map(own.map((u) => [u.id, { id: u.id }]))
      const out = decide(
        p,
        own,
        foes,
        time,
        b.memory[0],
        false,
        true,
        true,
        { members },
        b.tactics?.[0],
        b.tables?.[0],
      )
      assert.equal(new Set(out.map((c) => c.id)).size, out.length)
      const groups = own.map((u) => out.find((c) => c.id === u.id)?.group ?? -1)
      return { out, groups, rows: [...members.values()] }
    }
    return { own, foes, table, beat }
  }

  const legacy = read('strategy/stranded.json')
  const fresh = plan([['orders', 0, 1]], legacy.rules)
  const first = []
  for (const p of [legacy, { ...legacy, planner: {} }, fresh]) {
    const b = startBattle(17, p)
    const row = { id: 1 }
    step(b, row)
    first.push({
      assigned: b.units.filter((u) => !u.team && u.cmd).length,
      winner: row.winner ?? null,
      reason: row.rules[0].rejected,
      cost: (await inspectPlan(p)).cost,
    })
  }
  assert.deepEqual(
    first.map((x) => x.assigned),
    [1, 50, 50],
  )
  assert.deepEqual(
    first.map((x) => x.winner),
    [null, 1, 1],
  )

  // A guard wants patrol first, a second guard wants reserve, a rider
  // wants patrol. Roster order must not let a fallback steal a first choice.
  const roles = [
    { ...attack, quota: 1, priority: 'me.mounted' },
    { ...attack, quota: 1, priority: ['-', 5, 'me.slot'] },
    attack,
  ]
  const unit =
    'if (me.role == 5) { order(-1); } else { if (me.slot == 1) { orders(1,2); } else { orders(0,1,2); } }'
  const rounds = scene(await source(unit, roles)).beat()
  assert.deepEqual(rounds.groups, [2, 1, 0, -1])
  assert.equal(rounds.rows[0].rules.at(-1).round, 3)
  const classic = scene({
    ...plan([], roles),
    planner: { unit: [['if', ['=', 'me.role', 5], [['order', -1]]]] },
  }).beat()
  assert.deepEqual(classic.groups, [1, 2, 0, -1])
  const mix = scene(
    await source(
      'if (me.slot == 0) { orders(1,0,2); } if (me.slot == 1) { order(0); } if (me.role == 5) { order(-1); }',
      [{ ...attack, quota: 2, priority: 0 }, { ...attack, quota: 0 }, attack],
    ),
  ).beat()
  assert.deepEqual(mix.groups, [2, 0, 0, -1])
  assert(mix.out.some((c) => c.group === 0 && c.column !== undefined))
  assert(mix.out.filter((c) => c.group === 0).every((c) => c.quota === 2 && c.candidates === 2))
  const tie = scene(
    await source('orders(0,0,1,2);', [
      { ...attack, quota: 1, priority: 1 },
      { ...attack, quota: 1, priority: 0 },
      attack,
    ]),
  ).beat()
  assert.deepEqual(tie.groups, [0, 1, 2, 2])
  assert.deepEqual(tie.rows[1].planner.choices, [0, 1, 2])
  const disabled = scene(
    await source('orders(0,1,2,3,-1,4);', [
      { ...attack, quota: 0 },
      { ...attack, quota: ['-', 0, 2] },
      { ...attack, if: 0 },
      { ...attack, group: 'bow' },
      attack,
    ]),
  ).beat()
  assert.equal(disabled.out.length, 0)
  assert.deepEqual(
    disabled.rows[0].rules.filter((r) => r.round).map((r) => r.rejected),
    ['quota', 'if', 'group'],
  )
  assert.equal(scene(await source('orders(-1,0);')).beat().out.length, 0)
  assert.equal(scene(await source('orders(100 + me.slot,0); order(-1);')).beat().out.length, 0)
  assert.equal(scene(await source('order(-1); orders(100 + me.slot,0);')).beat().out.length, 4)
  const cap = Array.from({ length: 512 }, (_, i) => ({ ...attack, quota: i === 511 ? 50 : 0 }))
  const longest = scene(plan([['orders', ...cap.keys()]], cap)).beat()
  assert.equal(longest.rows[0].rules.at(-1).round, 512)
  assert.deepEqual(longest.groups, [511, 511, 511, 511])

  const assigned = await source('prefer(2);', [{ ...attack, score: 'it.slot' }])
  const aim = scene(assigned)
  assert.equal(aim.beat().rows[0].preference.reason, 'matched')
  aim.foes[2].mounted = 0
  aim.foes[2].unhorsed = 1
  assert.equal(aim.beat().rows[0].preference.selected, 2)
  aim.foes.splice(2, 1)
  assert.deepEqual(aim.beat().rows[0].preference, { slot: 2, selected: 0, reason: 'absent' })
  const choose = async (r, n = 2) =>
    scene(await source('prefer(' + n + ');', [{ ...attack, score: 'it.slot', ...r }])).beat()
  assert.equal((await choose({ target: 'guard' })).rows[0].preference.reason, 'outside-pool')
  assert.equal((await choose({ target: 'bow' })).rows[0].preference.reason, 'matched')
  assert.equal((await choose({}, -1)).rows[0].preference.reason, 'disabled')
  const spread = await choose({ targetLimit: 1 })
  // Mounted column (rider and lord) registers before the foot column.
  assert.deepEqual(
    spread.rows.map((r) => r.preference.selected),
    [1, 3, 2, 0],
  )
  assert.equal(spread.rows[0].preference.reason, 'higher-tier')
  const soft = await choose({ target: 'lord', targetLimit: 1 }, 3)
  assert.deepEqual(soft.rows.map((r) => r.pool[0].tier).sort(), [0, 1, 2, 3])
  assert.equal(soft.out.length, 4)
  // Equivalent same-tier preference with v8 score, across all 50 candidates.
  const strategy = read('strategy/advance.json')
  const score = {
    ...strategy,
    planner: {},
    rules: [{ ...attack, score: ['if', ['=', 'it.slot', 'me.slot'], -1, 'it.slot'] }],
  }
  const direct = await source('prefer(me.slot);', [{ ...attack, score: 'it.slot' }])
  assert.deepEqual(scene(score).beat().out, scene(direct).beat().out)
  const costs = await Promise.all([score, direct].map(async (p) => (await inspectPlan(p)).cost))
  assert(costs[0] > costs[1])

  const channel = { tables: [['报告', 50]], coordination: ['报告'], team: '@旧 = 报告[0];' }
  const shared = await source(
    'publish(报告, 99); publish(报告, me.slot + 1); u0 = 报告[0]; if(me.slot == 1) { order(-1); }',
    [{ ...attack, if: '=报告[0] == 0' }, attack],
    channel,
  )
  const snapshots = scene(shared)
  const frame = snapshots.beat()
  assert.deepEqual(frame.groups, [0, -1, 0, 0])
  assert(frame.rows.every((r) => r.personalAfter.memory[0] === 0))
  assert.deepEqual(snapshots.table('报告').slice(0, 4), [1, 2, 3, 4])
  snapshots.own.shift()
  const second = snapshots.beat(0.5)
  assert(second.rows.every((r) => r.personalAfter.memory[0] === 1))
  assert.deepEqual(second.groups, [-1, 1, 1])
  assert.equal(snapshots.table('报告')[0], 0)
  assert.equal(snapshots.beat(1).rows[0].personalAfter.memory[0], 0)
  const reverse = scene(shared)
  reverse.own.reverse()
  assert(reverse.beat().rows.every((r) => r.personalAfter.memory[0] === 0))
  assert.deepEqual(reverse.table('报告').slice(0, 4), [1, 2, 3, 4])

  const bad = [
    { ...fresh, planner: { unit: [['orders', 0]] } },
    plan([['orders']]),
    plan([['orders', 1]]),
    plan([['orders', ...Array(513).fill(0)]]),
    plan([['prefer', 50]]),
    plan([['prefer', 'it.slot']]),
    plan([['prefer', 'me.cmd']]),
    plan([], undefined, { team: [['orders', 0]] }),
    plan([], undefined, { team: [['prefer', 0]] }),
    plan([['publish', '报告', 0]]),
    plan([['publish', '报告', 1, 0]], undefined, { ...channel, team: [] }),
    plan([], undefined, { ...channel, team: [['put', '报告', 0, 5]] }),
    plan([], undefined, { ...channel, team: [['publish', '报告', 1]] }),
    plan([], undefined, { coordination: ['报告'], tables: [['报告', 49]] }),
    plan([], undefined, { coordination: ['报告', '报告'], tables: [['报告', 50]] }),
    plan([['for', '@i', 8192, [['orders', 0]]]]),
  ]
  for (const p of bad) await assert.rejects(inspectPlan(p))
  const b = await diagnose(
    plan(
      [
        ['orders', 0, 0],
        ['prefer', 0],
        ['publish', '报告', 1],
      ],
      undefined,
      { ...channel, team: [] },
    ),
  )
  assert.equal(b.cost, 1100 + 50 * (7 + 2 + 2) + 2500 + 100)
  assert.equal(
    Object.values(b.costs.groups).reduce((s, v) => s + v, 0),
    b.cost,
  )
  const refs = await compile({
    source: 'gale-source/2',
    name: '读取',
    program: [
      ['甲', 0],
      ['乙', 1],
      ['丙', 2],
    ],
    planner: { ...channel, unit: 'orders($甲,$乙); prefer($乙); publish(报告,$丙);' },
    rules: [attack, attack],
  })
  assert.equal(new Set(Object.values(refs.variables)).size, 3)
  return {
    first,
    rounds: rounds.groups,
    classic: classic.groups,
    mixed: mix.groups,
    tie: tie.groups,
    maxRound: 512,
    fallback: spread.rows.map((r) => r.preference),
    soft: soft.rows.map((r) => r.pool[0].tier),
    costs,
    mailbox: [frame.groups, second.groups],
    invalid: bad.length,
    bill: b.cost,
  }
}
