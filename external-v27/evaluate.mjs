// Run from a clean extraction of Gale-Strategy-Kit-v27-CombatV2-r1.zip.
// Participants submit data only. Keep author code out of the tournament directory.
import { createHash, randomInt } from 'node:crypto'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

const sha = (data) => createHash('sha256').update(data).digest('hex')
const digest = (path) => sha(readFileSync(path))
const manifestHash = 'e486d88d38bdd123a2c54bb6dffad7e68cc73c6f8b5487f32ad56c35f92b1ea1'
const zip = '085812ce7f22d8e29d898e0628d17648fb5ddc20a302ed06fa9e8b284d7684fe'
const save = (path, data) => writeFileSync(path, JSON.stringify(data), { flag: 'wx' })
const runtime = [process.version, process.platform, process.arch]
const ok = (condition, reason) => {
  if (!condition) throw Error(reason)
}
const script = digest(new URL(import.meta.url))

function verifyKit() {
  const bytes = readFileSync('KIT-MANIFEST.json')
  ok(sha(bytes) === manifestHash, '请在原版 v27 r1 开发包根目录运行')
  const manifest = JSON.parse(bytes)
  for (const [file, hash] of Object.entries(manifest.files))
    ok(digest(file) === hash, '开发包文件不一致 ' + file)
  return manifest
}
function seeds(input) {
  ok(
    Array.isArray(input) && input.every((n) => Number.isInteger(n) && n >= 0 && n < 2 ** 32),
    '种子须为无符号 32 位整数数组',
  )
  return [...new Set(input)]
}
function draw(excluded) {
  const used = new Set(excluded),
    list = []
  while (list.length < 3) {
    const n = randomInt(2 ** 32)
    if (!used.has(n)) {
      used.add(n)
      list.push(n)
    }
  }
  return list
}
function entry(file, arena) {
  ok(statSync(file).size <= 524288, '策略超过 512 KiB')
  const raw = readFileSync(file)
  return { raw, plan: arena.parsePlan(raw) }
}
function local(dir, i) {
  return join(dir, 'plan-' + (i + 1) + '.json')
}
async function roster(arena, records) {
  const { players } = await arena.prepare({
    ...arena.currentCup,
    entries: records.map((r) => r.plan),
    fields: ['standard'],
    seeds: [0],
    slopes: false,
  })
  return players.map((v, i) => ({ ...v, sha256: sha(records[i].raw) }))
}

async function seal(dir, args, arena, base) {
  const [excludedFile, ...files] = args
  ok(files.length >= 2 && files.length <= 16, 'seal 需要排除种子文件及 2 至 16 份参赛文件')
  const excluded = seeds(JSON.parse(readFileSync(excludedFile)))
  const records = files.map((file) => entry(file, arena))
  const players = await roster(arena, records)
  mkdirSync(dir)
  records.forEach(({ raw }, i) => writeFileSync(local(dir, i), raw, { flag: 'wx' }))
  const path = join(dir, 'lock.json')
  save(path, { ...base, players, excluded, seeds: draw(excluded) })
  console.log('lock.json SHA-256', digest(path))
}
async function unseal(dir, expected, arena, base) {
  const bytes = readFileSync(join(dir, 'lock.json'))
  ok(sha(bytes) === expected, '封存清单指纹不一致')
  const lock = JSON.parse(bytes)
  for (const [k, v] of Object.entries(base))
    ok(JSON.stringify(lock[k]) === JSON.stringify(v), '封存环境不一致 ' + k)
  const records = lock.players.map((_, i) => entry(local(dir, i), arena))
  ok(
    JSON.stringify(await roster(arena, records)) === JSON.stringify(lock.players),
    '参赛文件与清单不符',
  )
  ok(
    seeds(lock.seeds).length === 3 &&
      lock.seeds.length === 3 &&
      lock.seeds.every((n) => !lock.excluded.includes(n)),
    '封存种子不符',
  )
  return { records, selected: lock.seeds, lock: expected }
}

// Each entry pair and terrain is a separate standard cup. Only the kit computes
// scores, state hashes and mirror checks. The parent preserves canonical row order.
async function play(cups, arena) {
  const work = []
  for (const [cup, record] of cups.entries()) {
    const { players, jobs } = await arena.prepare(record.spec)
    Object.assign(record, { players, rows: new Array(jobs.length) })
    for (const [row, job] of jobs.entries()) work.push({ cup, row, job })
  }
  const count = Number(process.env.GALE_WORKERS ?? Math.min(8, availableParallelism()))
  ok(Number.isInteger(count) && count >= 1 && count <= 32, 'GALE_WORKERS 须为 1 至 32')
  let next = 0,
    done = 0
  const workers = []
  console.log(work.length, '组，每组红蓝各一次')
  try {
    await Promise.all(
      Array.from(
        { length: Math.min(count, work.length) },
        () =>
          new Promise((resolve, reject) => {
            const w = new Worker(new URL(import.meta.url), { workerData: cups.map((c) => c.spec) })
            workers.push(w)
            const send = () => {
              if (next === work.length) resolve()
              else w.postMessage(work[next++])
            }
            w.on('error', reject)
            w.on('exit', (code) => reject(Error('工作线程意外退出 ' + code)))
            w.on('message', ({ cup, row, result }) => {
              cups[cup].rows[row] = result
              if (++done % 12 === 0 || done === work.length) console.log(done + '/' + work.length)
              send()
            })
            send()
          }),
      ),
    )
  } finally {
    await Promise.all(workers.map((w) => w.terminate()))
  }
}
function summarize(cups, players) {
  const table = players.map(({ id, name }) => ({
    id,
    name,
    win: 0,
    draw: 0,
    loss: 0,
    points: 0,
    byField: {},
    byTerrain: {},
    byOpponent: {},
  }))
  const counter = (group, key) => (group[key] ??= { win: 0, draw: 0, loss: 0, points: 0 })
  for (const { ids, spec, rows } of cups)
    for (const r of rows)
      for (const side of [0, 1]) {
        const p = table[ids[side]]
        const result = r.winner < 0 ? 'draw' : r.winner === side ? 'win' : 'loss'
        for (const stats of [
          p,
          counter(p.byField, r.field),
          counter(p.byTerrain, spec.slopes ? 'slopes' : 'standard'),
          counter(p.byOpponent, ids[1 - side] + 1),
        ]) {
          stats[result]++
          stats.points += { win: 3, draw: 1, loss: 0 }[result]
        }
      }
  return table.sort((a, b) => b.points - a.points)
}
async function main(arena, manifest) {
  const [mode, dir, ...args] = process.argv.slice(2)
  ok(
    dir && ['quick', 'trial', 'seal', 'run'].includes(mode),
    '用法见 README.md，选择 quick、trial、seal 或 run',
  )
  const base = {
    script,
    zip,
    manifestHash,
    engine: manifest.engine,
    runtime,
    protocol: arena.currentCup,
  }
  if (mode === 'seal') return seal(dir, args, arena, base)
  const trial = mode !== 'run'
  let records, selected, lock
  if (trial) {
    ok(args.length === 2 && /^\d+(,\d+)*$/.test(args[1]), '请指定一个策略文件及逗号分隔的开发种子')
    selected = seeds(args[1].split(',').map(Number))
    ok(selected.length <= 64, '每批最多 64 个不同种子')
    const foes = mode === 'quick' ? [arena.builtin[1]] : arena.builtin
    records = [
      entry(args[0], arena),
      ...foes.map((plan) => ({ plan, raw: Buffer.from(JSON.stringify(plan)) })),
    ]
  } else {
    ok(args.length === 2, 'run 需要封存目录、清单 SHA-256 和新输出目录')
    ;({ records, selected, lock } = await unseal(dir, args[0], arena, base))
  }
  const players = await roster(arena, records)
  const fields = mode === 'quick' ? ['standard'] : Object.keys(arena.names)
  const cups = []
  for (let i = 0; i < (trial ? 1 : records.length - 1); i++)
    for (let j = i + 1; j < records.length; j++)
      for (const slopes of [false, true]) {
        const entries = [records[i].plan, records[j].plan]
        const spec = { ...arena.currentCup, entries, fields, slopes, seeds: selected }
        cups.push({
          ids: [i, j],
          file: 'cup-'.concat(i + 1, '-', j + 1, slopes ? '-slopes.json' : '-standard.json'),
          spec,
        })
      }
  const out = trial ? dir : args[1]
  mkdirSync(out)
  await play(cups, arena)
  const reports = cups.map(({ file, ids, spec, rows, players }) => {
    const path = join(out, file)
    save(path, { spec, players, rows, table: arena.standings(players, rows) })
    return { file, ids: ids.map((i) => i + 1), sha256: digest(path), pairs: rows.length }
  })
  const table = summarize(cups, players)
  const pairs = reports.reduce((n, r) => n + r.pairs, 0)
  save(join(out, 'summary.json'), {
    ...base,
    mode,
    lock,
    players,
    seeds: selected,
    fields,
    pairs,
    battles: pairs * 2,
    reports,
    table,
  })
  console.table(
    (trial ? table.filter((t) => t.id === players[0].id) : table).map(
      ({ name, win, draw, loss, points }) => ({ name, win, draw, loss, points }),
    ),
  )
}

try {
  const manifest = isMainThread ? verifyKit() : null
  const arena = await import(pathToFileURL(resolve('arena.js')).href)
  if (isMainThread) await main(arena, manifest)
  else
    parentPort.on('message', async ({ cup, row, job }) => {
      const result = await arena.pair(workerData[cup], job)
      parentPort.postMessage({ cup, row, result })
    })
} catch (error) {
  if (!isMainThread) throw error
  console.error(error.message)
  process.exitCode = 1
}
