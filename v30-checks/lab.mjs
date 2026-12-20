// Measure the old interpreter at unchanged input and isolated research caps.
// The copy is never packaged and never used to produce a formal competition.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpus } from 'node:os'
import { searchSource } from '../strategy/searches.js'

export const sha = (x) => createHash('sha256').update(x).digest('hex')
export const hash = (x) => sha(JSON.stringify(x))
export const read = (f) => JSON.parse(readFileSync(f))
export const base = 1048576
export const system = {
  node: process.version,
  platform: process.platform,
  arch: process.arch,
  cpu: cpus()[0].model,
}
export const loader = (dir) => (f) => import(pathToFileURL(resolve(dir, f)).href)
export const record = (f, x) => writeFileSync(f, JSON.stringify(x, null, 2) + '\n', { flag: 'wx' })
export function folder(label) {
  mkdirSync('.experiments', { recursive: true })
  return mkdtempSync('.experiments/v30-' + label + '-')
}
export function extract(dir) {
  const zip = 'Gale-Strategy-Kit-v29-CombatV2-r1.zip'
  const ref = read('v29-checks/evidence.json').run
  assert.equal(sha(readFileSync(zip)), ref.zip)
  mkdirSync(dir)
  execFileSync('tar.exe', ['-xf', resolve(zip), '-C', dir], { windowsHide: true })
  const file = (f) => join(dir, f)
  const manifest = read(file('KIT-MANIFEST.json'))
  for (const [f, h] of Object.entries(manifest.files)) assert.equal(sha(readFileSync(file(f))), h)
  return { engine: manifest.engine, zip: ref.zip }
}
export function experiment(dir) {
  const baseline = extract(dir)
  const file = join(dir, 'plan-limits.js')
  const original = readFileSync(file, 'utf8')
  const source = original
    .replace('budget: 1048576', 'budget: 4194304')
    .replace('bytes: 512 * 1024', 'bytes: 2048 * 1024')
    .replace('rules: 512', 'rules: 2048')
    .replace('cells: 8192', 'cells: 32768')
  assert.equal(original.split('\n').filter((l, i) => source.split('\n')[i] !== l).length, 4)
  writeFileSync(file, source)
  return { ...baseline, limits: sha(source) }
}

export function stats(times) {
  const sorted = [...times].sort((a, b) => a - b)
  const at = (p) => Number(sorted[Math.ceil(p * sorted.length) - 1].toFixed(3))
  return { samples: times.length, median: at(0.5), p95: at(0.95), max: at(1) }
}
export const sizes = {
  route: [64, 128, 256],
  match: [16, 32, 64],
  forecast: [700, 1400, 2800],
  stress: [5, 10, 20],
}
export const sample = (kind, n) =>
  kind === 'stress'
    ? {
        name: '满载算术',
        source: 'gale-source/2',
        planner: {
          team:
            '@v = 1; for @r in ' +
            n +
            ' { for @i in 8192 { @v = (@v * 1.01 + @i) % 97; @v = (@v + 7) % 89; @v = (@v * @v + 1) % 101; } }',
        },
        rules: [{ group: '*', mode: 'attack' }],
      }
    : searchSource(kind, n)

export async function measure(load, capacity, iterations = 20) {
  const { compile } = await load('strategy/compiler.js')
  const { startBattle, observe, step } = await load('sim.js')
  const { decide } = await load('orders.js')
  const { archive } = await load('replay.js')
  const rows = []
  for (const [task, axes] of Object.entries(sizes)) {
    for (const [i, size] of axes.entries()) {
      const src = sample(task, size)
      if (capacity) src.planner.capacity = capacity
      const { plan, info } = await compile(src)
      assert(info.cost <= base * 2 ** i && info.cost > base * 2 ** i * 0.78)
      const b = startBattle(17, plan, plan, undefined, undefined, true)
      const [own, foes] = observe(b.units, 0, true, 0, b.mounts)
      for (const u of [...own, ...foes]) u.slot = b.units[u.id].idx
      // Nonzero closing velocities exercise the forecast's changing minimum.
      for (const u of foes) u.vx = -2
      const run = () =>
        decide(
          plan,
          own,
          foes,
          0,
          b.memory[0],
          true,
          true,
          true,
          undefined,
          b.tactics[0],
          b.tables[0],
        )
      const times = []
      for (let warm = 0; warm < 4; warm++) run()
      let commands
      for (let j = 0; j < iterations; j++) {
        const start = performance.now()
        commands = run()
        times.push(performance.now() - start)
      }
      const full = startBattle(17, plan, plan, undefined, undefined, true)
      step(full)
      const row = {
        task,
        size,
        factor: 2 ** i,
        cost: info.cost,
        id: info.id,
        bytes: Buffer.byteLength(JSON.stringify(plan)),
        saveBytes: Buffer.byteLength(JSON.stringify(archive(full))),
        commands: hash(commands),
        tables: hash(b.tables[0]),
        ms: stats(times),
      }
      rows.push(row)
      console.log(task, size, info.cost, row.ms)
    }
  }
  return rows
}
if (import.meta.main) {
  const dir = folder('trial')
  console.log(dir)
  const copy = join(dir, 'trial')
  const meta = experiment(copy)
  const load = loader(copy)
  const { sources } = await load('source-inputs.js')
  const engine = hash(sources(['cup.js', 'league.js', 'sim.js']))
  const rows = await measure(load, null)
  record(join(dir, 'results.json'), { ...system, ...meta, trialEngine: engine, rows })
}
