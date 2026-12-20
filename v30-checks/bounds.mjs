import assert from 'node:assert/strict'
import { openObject } from '../replay-analysis/index.js'
import { hash } from './lab.mjs'

export async function boundaries(load) {
  const { inspectPlan, parsePlan } = await load('arena.js')
  const { meterProgram } = await load('program.js')
  const { startBattle, step } = await load('sim.js')
  const { archive, restore } = await load('replay.js')
  const rules = Array.from({ length: 2048 }, (_, i) => ({
    group: '*',
    mode: 'attack',
    quota: i === 2047 ? 50 : 0,
  }))
  const loop = ['for', '@i', 32768, [['set', '@v', 1]]]
  const p = {
    name: '四项同时到界',
    planner: {
      capacity: 'expanded',
      tables: [
        ['图', 32718],
        ['信号', 50],
      ],
      coordination: ['信号'],
      team: [loop, ['put', '图', 32717, 7]],
      unit: [
        ['orders', ...rules.keys()],
        ['publish', '信号', ['+', 'me.slot', 1]],
      ],
    },
    rules,
  }
  const team = p.planner.team
  const { budget, cost, items } = meterProgram(p)
  assert.equal(budget, 2097152)
  const repeats = Math.floor((budget - cost) / items[0].cost)
  for (let i = 0; i < repeats; i++) team.push(loop)
  const left = budget - meterProgram(p).cost
  team.push(['for', '@j', Math.floor((left - 1) / 3) - 1, [['set', '@x', 0]]])
  const gap = budget - meterProgram(p).cost
  const tail = ['set', '@tail', 0]
  for (let i = 2; i < gap; i++) tail[2] = ['abs', tail[2]]
  team.push(tail)
  const buffer = Buffer.from(JSON.stringify(p))
  const full = Buffer.concat([buffer, Buffer.alloc(2097152 - buffer.length, 32)])
  const exact = parsePlan(full)
  assert.equal((await inspectPlan(exact)).cost, 2097152)
  assert.throws(() => parsePlan(Buffer.concat([full, Buffer.from(' ')])), /2 MiB/)
  const reject = async (mutate, reason) => {
    const q = structuredClone(exact)
    mutate(q)
    await assert.rejects(inspectPlan(q), reason)
  }
  await reject((q) => q.rules.push(rules[0]), /2048/)
  await reject((q) => q.planner.tables[0][1]++, /32768/)
  await reject((q) => q.planner.unit[0].push(0), /2048/)
  await reject((q) => q.planner.team[0][2]++, /32768/)
  await assert.rejects(
    inspectPlan({ name: '非法配置', planner: { capacity: 'unlimited' }, rules: [rules[0]] }),
    /expanded/,
  )
  await reject(
    (q) => (q.planner.team = [['each', '@e', 'enemies', [['set', '@x', '@e.cmd']]]]),
    /cmd|表达式|变量|指令/,
  )
  await reject((q) => (q.name = 'x'.repeat(2097152)), /2 MiB/)
  tail[2] = ['abs', tail[2]]
  assert.equal(meterProgram(p).cost, 2097153)
  await assert.rejects(inspectPlan(p), /2097153/)
  assert.throws(() => startBattle(17, p), /2097153/)
  const ordinary = { name: '旧版', rules: rules.slice(0, 513), planner: {} }
  await assert.rejects(inspectPlan(ordinary), /512/)
  ordinary.rules = [rules[0]]
  ordinary.planner.tables = [['表', 8193]]
  await assert.rejects(inspectPlan(ordinary), /长度/)
  const b = startBattle(17, exact, exact)
  const trace = { id: 0 }
  step(b, trace)
  assert.equal(trace.rules.at(-1).round, 2048)
  for (const t of [0, 1]) {
    assert.equal(b.tables[t][0][32717], 7)
    assert.equal(b.tables[t][1][49], 50)
    assert(b.units.filter((u) => u.team === t).every((u) => u.cmd.group === 2047))
  }
  assert.deepEqual(
    b.decisions[0].groups.map((g) => g.id),
    [2047, 4095, 2047, 4095],
  )
  const save = archive(b)
  assert.deepEqual(archive(restore(save).b), save)
  const view = await openObject(save)
  assert.equal(view.query('group', { rule: 2047 }).columns.length, 4)
  assert.throws(() => view.query('group', { rule: 2048 }))
  return {
    budget,
    refused: meterProgram(p).cost,
    rules: rules.length,
    round: trace.rules.at(-1).round,
    cells: b.tables[0].flat().length,
    bytes: full.length,
    columns: b.decisions[0].groups.map((g) => g.id),
    saveBytes: Buffer.byteLength(JSON.stringify(save)),
    state: hash(save),
  }
}
