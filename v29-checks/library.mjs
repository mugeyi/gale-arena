import assert from 'node:assert/strict'

export async function library(load, read) {
  const { compile } = await load('strategy/compiler.js')
  const { expandTactics } = await load('strategy/tactics.js')
  const { diagnose } = await load('strategy/diagnose.js')
  const { startBattle, step, observe } = await load('sim.js')
  const { presets, decide } = await load('orders.js')
  const { archive } = await load('replay.js')
  const src = read('strategy/coordination.source.json')
  const optimized = await compile(src)
  const raw = await compile(src, { optimize: false })
  const guard = await compile(read('strategy/sentinel.source.json'))
  assert.equal(archive(startBattle(17, guard.plan)).version, 14)
  assert.deepEqual(optimized, await compile(expandTactics(src)))
  assert.deepEqual(
    optimized.cache.entries.map((e) => e.op),
    ['hypot', 'pace'],
  )
  assert.equal(optimized.cache.before, raw.info.cost)
  assert.equal(optimized.cache.after, optimized.info.cost)
  assert(optimized.cache.saved > 0)
  const bill = await diagnose(optimized.plan)
  assert.equal(
    Object.values(bill.costs.groups).reduce((s, v) => s + v, 0),
    optimized.info.cost,
  )
  await assert.rejects(compile({ ...src, tactics: ['constructor'] }), /模块/)
  await assert.rejects(compile({ ...src, functions: { 距离: { params: [], body: 9 } } }), /重名/)
  const basic = {
    source: 'gale-source/2',
    name: '作用域',
    planner: { team: '@cache0 = 1;' },
    cache: true,
  }
  const attack = { group: '*', mode: 'attack' }
  const use = (key, expr) => ({
    ...basic,
    rules: [
      { ...attack, [key]: expr },
      { ...attack, [key]: expr },
    ],
  })
  const global = await compile(use('face', '=countIn(enemies,lord.x,lord.z,20)'))
  assert.equal(global.cache.entries[0].name, '@cache1')
  assert.equal(global.cache.entries[0].path, 'planner.team[1]')
  const candidate = await compile(use('score', '=hypot(it.x,it.claims)'))
  assert.equal(candidate.cache.saved, 0)
  await assert.rejects(compile(use('score', '=countIn(enemies,lord.x,lord.z,20)')), /候选/)
  await assert.rejects(compile(use('quota', '=hypot(me.x,me.z)')), /字段/)
  const cases = []
  const { plan } = optimized
  const index = (name) => plan.planner.tables.findIndex((t) => t[0] === name)
  for (const [field, counts] of Object.entries(presets))
    for (const slopes of [false, true]) {
      const b = startBattle(17, plan, plan, counts, counts, slopes)
      const c = startBattle(17, raw.plan, raw.plan, counts, counts, slopes)
      const trace = new Map(b.units.map((u) => [u.id, { id: u.id }]))
      step(b, trace)
      step(c)
      assert.deepEqual(b.decisions, c.decisions)
      assert.deepEqual(
        b.units.map((u) => u.cmd),
        c.units.map((u) => u.cmd),
      )
      for (const tables of b.tables) {
        assert.deepEqual(tables[index('开局')], [...counts, 1])
        assert.deepEqual(tables[index('现役')], [...counts, 1])
        assert.equal(new Set(tables[index('指派')]).size, 50)
        assert(tables[index('占用')].every((n) => n === 1))
        assert(tables[index('友数')].every((n) => n === 0))
        assert(tables[index('友血')].every((n) => n === 0))
      }
      const ids = b.decisions[0].groups.flatMap((g) => g.ids)
      assert.equal(new Set(ids).size, 100)
      assert.equal(ids.length, 100)
      assert([...trace.values()].every((row) => row.preference.reason === 'matched'))
      cases.push({ field, slopes, commands: ids.length })
    }
  // Isolate relative velocity from physics. Keep the second commander out of range.
  const counts = [1, 0, 0, 1, 0]
  const b = startBattle(17, plan, undefined, counts, counts)
  const [own, foes] = observe(b.units, 0, true, 0, b.mounts)
  for (const u of [...own, ...foes]) u.slot = b.units[u.id].idx
  const lord = own.at(-1)
  Object.assign(foes.at(-1), { mounted: 0 })
  const rider = foes[1]
  Object.assign(rider, { x: lord.x + 20, z: lord.z, vx: -4, vz: 0 })
  function checkBeat(t) {
    const row = { id: 0 }
    decide(plan, own, foes, t, b.memory[0], true, true, true, row, b.tactics[0], b.tables[0])
    return [row.planner.team['@预警秒'], b.tables[0][index('警戒')][0]]
  }
  const warning = [checkBeat(0)]
  rider.vx = -2.4
  warning.push(checkBeat(0.5))
  rider.vx = 4
  warning.push(checkBeat(1))
  rider.vx = 0
  rider.vz = 4
  warning.push(checkBeat(1.5))
  rider.mounted = 0
  rider.unhorsed = 1
  rider.vx = -4
  own.splice(1, 1)
  for (let i = 4; i < 8; i++) warning.push(checkBeat(i / 2))
  assert.deepEqual(warning, [
    [3, 6],
    [5, 6],
    [999, 5],
    [999, 4],
    [999, 3],
    [999, 2],
    [999, 1],
    [999, 0],
  ])
  assert.equal(b.tables[0][index('开局')][3], 1)
  assert.equal(b.tables[0][index('现役')][3], 0)
  return {
    cases,
    warning,
    cache: optimized.cache,
    groups: bill.costs.groups,
    ids: [optimized.info.id, raw.info.id, guard.info.id],
  }
}
