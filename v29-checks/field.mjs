// Compare the same archer in a native assignment and the old soft-cap control.
// Check real, nonzero personal writes through a v15 checkpoint in both directions.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { name, sha, manifest } from '../kit-manifest.mjs'
import { openObject } from '../replay-analysis/index.js'

mkdirSync('.experiments', { recursive: true })
const dir = mkdtempSync('.experiments/v29-field-')
const kit = resolve(dir, 'kit')
mkdirSync(kit)
execFileSync('tar.exe', ['-xf', resolve(name), '-C', kit], { windowsHide: true })
const read = (file) => JSON.parse(readFileSync(file))
const spread = 'strategy/spread.json'
const called = resolve(dir, 'called.json')
const p = read(spread)
p.planner = {
  coordination: [],
  unit: [['if', ['and', ['=', 'time', 8.5], ['=', 'me.slot', 29]], [['prefer', 37]]]],
}
writeFileSync(called, JSON.stringify(p), { flag: 'wx' })
const cases = []
for (const cwd of [process.cwd(), kit]) {
  const load = (file) => import(pathToFileURL(join(cwd, file)).href)
  const { step, startBattle, report } = await load('sim.js')
  const { archive, restore } = await load('replay.js')
  const { mirror } = await load('arena.js')
  const { compile } = await load('strategy/compiler.js')
  const { environment, digest } = await load('strategy/session.js')
  const env = environment()
  assert.equal(env.engine, manifest.engine)
  const { plan } = await compile({
    source: 'gale-source/2',
    name: '逐人接力',
    planner: {
      tables: [['接力', 50]],
      coordination: ['接力'],
      team: '@上轮 = 接力[49];',
      unit: 'u0 = u0 + 1; publish(接力, me.slot + 1 + u0 * 100); u1 = 接力[me.slot]; orders(0,1);',
    },
    rules: [
      { group: 'guard', mode: 'attack', quota: 2 },
      { group: '*', mode: 'attack' },
    ],
  })
  const { plan: opponent } = await compile(read(join(cwd, 'strategy/sentinel.source.json')))
  const states = []
  const records = []
  for (const swap of [false, true]) {
    const offset = swap ? 0 : 50
    function observe(source) {
      const rows = execFileSync(
        process.execPath,
        [
          'strategy.js',
          'trace',
          '17',
          source,
          'strategy/advance.json',
          'a:29',
          '170',
          '208',
          ...(swap ? ['--swap'] : []),
        ],
        { cwd, windowsHide: true, encoding: 'utf8' },
      )
        .trim()
        .split(/\r?\n/)
        .map(JSON.parse)
      return rows.slice(1)
    }
    const before = observe(spread),
      after = observe(called)
    assert.equal(after[0].selection.preference.reason, 'matched')
    assert.equal(after[0].selection.preference.slot, 37)
    assert.equal(after[0].issued.target, offset + 37)
    for (const [i, row] of before.entries())
      for (const key of ['issued', 'execution', 'started', 'events', 'notes'])
        assert.deepEqual(after[i][key], row[key])
    const notes = after
      .flatMap((r) => r.notes)
      .filter((n) => ['lane', 'prepare', 'aim', 'release', 'wide'].includes(n.code))
    assert.deepEqual(
      notes.map((n) => [n.tick, n.code]),
      [
        [174, 'lane'],
        [174, 'prepare'],
        [186, 'aim'],
        [188, 'release'],
        [209, 'wide'],
      ],
    )
    assert(notes.every((n) => n.target === offset + 36))
    const team = Number(swap)
    const b = startBattle(17, ...(swap ? [opponent, plan] : [plan, opponent]))
    for (let tick = 0; tick < 31; tick++) step(b)
    const save = archive(b)
    assert.equal(save.version, 15)
    assert.deepEqual(
      save.tables[team][0],
      Array.from({ length: 50 }, (_, i) => 401 + i),
    )
    assert.deepEqual((await openObject(save)).query('export').saved.tables, save.tables)
    const other = restore(save).b
    while (b.tick < 40) {
      step(b)
      step(other)
    }
    const watch = { id: team * 50 + 1 }
    step(b, watch)
    step(other)
    assert.equal(watch.planner.team['@上轮'], 450)
    assert.equal(watch.personalAfter.memory[1], 402)
    assert.equal(watch.planner.published['接力'], 502)
    assert.equal(b.tables[team][0][1], 502)
    assert.deepEqual(report(b), report(other))
    states.push(b)
    records.push({
      swap,
      issued: offset + 37,
      actual: offset + 36,
      notes: notes.map((n) => n.code),
      at31: digest(save),
      at41: digest(report(b)),
    })
  }
  for (const [i, b] of states.entries()) {
    while (!b.result) step(b)
    records[i].terminal = digest(report(b))
  }
  mirror(...states)
  cases.push(records)
}
assert.deepEqual(...cases)
console.log(
  JSON.stringify({
    dir,
    zip: sha(readFileSync(name)),
    engine: manifest.engine,
    node: process.version,
    cases: cases[0],
  }),
)
