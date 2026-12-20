// Select a single pair from the kit's native cup export. Never run author code.
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const output = (value) => console.log(JSON.stringify(value))
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const load = (f) => import(pathToFileURL(resolve(f)).href)
const integer = (v, max) => {
  assert(/^\d+$/.test(v) && Number(v) <= max, '参数应为 0 到 ' + max + ' 的整数')
  return Number(v)
}
async function trace(args) {
  const swap = args.at(-1) === '--swap'
  if (swap) args.pop()
  assert(args.length === 5, '用法  node ../trace.mjs 赛事文件 组号 单位ID 起步 止步 [--swap]')
  const [file, n, unit, first, last] = args
  const bytes = readFileSync('KIT-MANIFEST.json')
  assert.equal(
    sha(bytes),
    'e486d88d38bdd123a2c54bb6dffad7e68cc73c6f8b5487f32ad56c35f92b1ea1',
    '请在 v27 r1 开发包根目录运行',
  )
  const manifest = JSON.parse(bytes)
  for (const [f, h] of Object.entries(manifest.files)) assert.equal(sha(readFileSync(f)), h, f)
  const { prepare, replayMatch, currentCup } = await load('arena.js')
  const { startBattle, step, limit } = await load('sim.js')
  const { presets } = await load('orders.js')
  const id = integer(unit, 99),
    from = integer(first, limit - 1),
    to = integer(last, limit - 1)
  assert(from <= to, '止步早于起步')
  assert(statSync(file).size <= 33554432, '赛事文件过大')
  const cup = JSON.parse(readFileSync(file))
  assert.equal(cup.spec?.format, currentCup.format, '需要 v27 的完整 cup/8 导出')
  const { spec, jobs, players } = await prepare(cup.spec)
  const index = integer(n, jobs.length) - 1
  assert(index >= 0, '组号从 1 开始')
  const checked = await replayMatch(cup, index, swap)
  assert(from < checked.tick, '起步超出赛事记录')
  const { i, j, field, seed } = jobs[index]
  const [red, blue] = swap ? [j, i] : [i, j]
  const b = startBattle(
    seed,
    spec.entries[red],
    spec.entries[blue],
    presets[field],
    presets[field],
    spec.slopes,
  )
  output({
    engine: manifest.engine,
    api: spec.api,
    pair: index + 1,
    swap,
    seed,
    field,
    slopes: spec.slopes,
    ids: [players[red].id, players[blue].id],
    id,
    team: b.units[id].team,
    role: b.units[id].k,
    from,
    to,
    state: cup.rows[index].hashes[+swap].state,
  })
  while (b.tick <= to && !b.result) {
    const t = b.tick
    const row = t >= from ? { tick: t, id } : undefined
    const u = b.units[id],
      alive = !!u.hp,
      start = b.events.length
    if (row) row.actor = { x: u.x, z: u.z, hp: u.hp, mounted: u.mounted }
    step(b, row)
    if (!row) continue
    if (!row.execution) row.inactive = alive ? 'down' : 'dead'
    row.events = b.events.slice(start).filter((e) => e[2] === id || e[3] === id)
    output(row)
  }
  if (b.result) output({ end: b.result })
}
try {
  await trace(process.argv.slice(2))
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
