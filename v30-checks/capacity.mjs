import { experiment, folder, loader, record, stats, hash, system } from './lab.mjs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

// One independent axis per input. No padding in the workload measurements.
export function workload(axis, factor) {
  const attack = { group: '*', mode: 'attack' }
  const p = { name: '容量对照', planner: {}, rules: [attack] }
  if (axis === 'cells') {
    // A 32 x 32 spatial field indexed by time slice.
    const slices = 8 * factor
    const n = 1024 * slices
    p.planner.tables = [
      ['热区', Array.from({ length: n }, (_, i) => Math.round(1000 * Math.sin(i * 0.02)) / 1000)],
    ]
    const grid = (a, v) => ['clamp', ['floor', ['*', ['+', v, a], 16 / a]], 0, 31]
    p.planner.unit = [
      [
        'set',
        '@点',
        [
          '+',
          ['*', ['%', ['floor', 'time'], slices], 1024],
          ['+', ['*', grid(72, 'me.x'), 32], grid(48, 'me.z')],
        ],
      ],
    ]
    p.rules = [{ ...attack, ignore: ['+', 2, ['get', '热区', '@点']] }]
  } else if (axis === 'rules') {
    // Time, approach lane and role select one of many independent orders.
    const n = 512 * factor
    p.rules = Array.from({ length: n }, (_, i) => ({
      group: '*',
      mode: 'hold',
      at: [(i % 100) - 50, (i % 63) - 31],
      cols: (i % 8) + 1,
    }))
    p.planner.unit = [['order', ['%', ['+', ['*', ['floor', ['*', 'time', 2]], 50], 'me.slot'], n]]]
  } else if (axis === 'file') {
    // Piecewise weighted distance fields, one alternative per time/sector.
    const combine = (terms) => {
      if (terms.length === 1) return terms[0]
      const mid = terms.length >> 1
      return ['+', combine(terms.slice(0, mid)), combine(terms.slice(mid))]
    }
    p.planner.unit = [
      ['order', ['if', ['=', 'me.role', 5], ['%', ['floor', ['*', 'time', 4]], 511], 511]],
    ]
    p.rules = Array.from({ length: 511 }, (_, i) => ({
      ...attack,
      group: 'lord',
      score: combine(
        Array.from({ length: 10 * factor }, (_, j) => [
          '*',
          Math.sin(i + j + 1),
          ['hypot', ['-', 'it.x', ((i * 17 + j) % 123) - 61], ['-', 'it.z', (i - j) % 41]],
        ]),
      ),
    }))
    p.rules.push(attack)
  } else throw Error(axis)
  return p
}

export async function capacityTests(load, capacity) {
  const { inspectPlan, parsePlan } = await load('arena.js')
  const { startBattle, step } = await load('sim.js')
  const { archive, restore, recording } = await load('replay.js')
  const rows = []
  for (const axis of ['file', 'rules', 'cells'])
    for (const factor of [1, 2, 4]) {
      const p = workload(axis, factor)
      if (capacity) p.planner.capacity = capacity
      const bytes = Buffer.from(JSON.stringify(p))
      const importTimes = []
      let info
      for (let i = 0; i < 5; i++) {
        const start = performance.now()
        info = await inspectPlan(parsePlan(bytes))
        importTimes.push(performance.now() - start)
      }
      const b = startBattle(17, p, p)
      const tape = recording(b)
      const times = [],
        saves = []
      while (b.tick < 120) {
        const tick = b.tick,
          start = performance.now()
        step(b)
        const end = performance.now()
        if (tick % 10 === 0) times.push(end - start)
        tape.save(b)
        if (b.tick % 20 === 0) saves.push(performance.now() - end)
      }
      const f = archive(b)
      assert.deepEqual(archive(restore(f).b), f)
      assert.deepEqual(archive(tape.seek(120)), f)
      const row = {
        axis,
        factor,
        bytes: bytes.length,
        rules: p.rules.length,
        cells: p.planner.tables?.[0][1].length ?? 0,
        cost: info.cost,
        id: info.id,
        admissionMs: stats(importTimes),
        twoSidesMs: stats(times),
        checkpointMs: stats(saves),
        saveBytes: Buffer.byteLength(JSON.stringify(f)),
        state: hash(f),
      }
      console.log(
        axis,
        factor,
        row.bytes,
        row.cost,
        row.admissionMs.median,
        row.twoSidesMs.p95,
        row.checkpointMs.median,
        row.saveBytes,
      )
      rows.push(row)
    }
  return rows
}

if (import.meta.main) {
  const dir = folder('bounds'),
    copy = join(dir, 'engine')
  console.log(dir)
  const meta = experiment(copy)
  const load = loader(copy)
  const { sources } = await load('source-inputs.js')
  const engine = hash(sources(['cup.js', 'league.js', 'sim.js']))
  const rows = await capacityTests(load, null)
  record(join(dir, 'results.json'), { ...system, ...meta, trialEngine: engine, rows })
}
