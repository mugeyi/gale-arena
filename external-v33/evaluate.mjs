// Run in a clean extraction of the frozen v33 kit. This script is organizer-only.
// Each terrain and seed produces a complete, independently verifiable standard cup.
import assert from 'node:assert/strict'
import { createHash, randomInt } from 'node:crypto'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isMainThread, Worker, workerData, parentPort } from 'node:worker_threads'
import { availableParallelism } from 'node:os'

const sha = (data) => createHash('sha256').update(data).digest('hex')
const read = (f) => JSON.parse(readFileSync(f))
const hash = (f) => sha(readFileSync(f))
const save = (f, v) => writeFileSync(f, JSON.stringify(v), { flag: 'wx' })
const zip = '27897f60d8af6f52dd638e3b9751bc4e4d6245b13735b0eb28be18d0161a21a8'
const manifest = '196c20bc02fe2ed1f0b53f345aa89583e295ad19ece4214673186f986e5cbc94'
const check = (v, s) => {
  if (!v) throw Error(s)
}
check(hash('KIT-MANIFEST.json') === manifest, '请在原版 v33 r1 包根目录运行')
const kit = read('KIT-MANIFEST.json')
for (const [f, id] of Object.entries(kit.files)) check(hash(f) === id, '开发包文件不符 ' + f)
const load = (f) => import(pathToFileURL(resolve(f)).href)
const arena = await load('arena.js')
const env = (await load('strategy/session.js')).environment()
const base = { zip, script: hash(new URL(import.meta.url)), env }
const fields = Object.keys(arena.names)
const seed = (n) => Number.isInteger(n) && n >= 0 && n < 2 ** 32
const path = (dir, i) => join(dir, 'plan-' + (i + 1) + '.json')
function entry(file) {
  check(statSync(file).size <= 2 * 1024 * 1024, '策略超过 2 MiB')
  const bytes = readFileSync(file)
  return { bytes, plan: arena.parsePlan(bytes), sha256: sha(bytes) }
}
async function roster(records) {
  const { players } = await arena.prepare({
    ...arena.currentCup,
    entries: records.map((r) => r.plan),
    fields,
    seeds: [17],
    slopes: false,
  })
  return players.map((p, i) => ({ ...p, sha256: records[i].sha256 }))
}
async function seal(dir, [registration, ...files]) {
  const info = read(registration)
  check(files.length >= 5 && files.length <= 16, '需 5 至 16 份策略')
  check(info.independent === true && info.unseen === true, '需组织者确认独立创作和未见对手')
  check(
    Array.isArray(info.minutes) &&
      info.minutes.length === files.length &&
      new Set(info.minutes).size === 1 &&
      Number.isSafeInteger(info.minutes[0]) &&
      info.minutes[0] > 0,
    '所有作者需相同的开发时间额度',
  )
  check(Array.isArray(info.excluded) && info.excluded.every(seed), '请列出全部开发和调参种子')
  const excluded = [
    ...new Set([0, 17, 19, 173, 5147, 7901, 29017, 30017, 4294967295, ...info.excluded]),
  ]
  const records = files.map(entry)
  const players = await roster(records)
  mkdirSync(dir)
  records.forEach(({ bytes }, i) => writeFileSync(path(dir, i), bytes, { flag: 'wx' }))
  const seeds = []
  while (seeds.length < 6) {
    const n = randomInt(2 ** 32)
    if (!excluded.includes(n) && !seeds.includes(n)) seeds.push(n)
  }
  const file = join(dir, 'lock.json')
  save(file, {
    base,
    players,
    minutes: info.minutes,
    registration: hash(registration),
    excluded,
    seeds,
  })
  console.log(hash(file))
}
async function open(dir, expected) {
  const file = join(dir, 'lock.json')
  check(hash(file) === expected, '封存指纹不一致')
  const lock = read(file)
  assert.deepEqual(lock.base, base)
  const records = lock.players.map((_, i) => entry(path(dir, i)))
  assert.deepEqual(await roster(records), lock.players)
  check(
    lock.seeds.length === 6 &&
      new Set(lock.seeds).size === 6 &&
      lock.seeds.every((n) => seed(n) && !lock.excluded.includes(n)),
    '封存种子不符',
  )
  return { records, seeds: lock.seeds, lock: expected }
}
async function conduct(dir, mode, { records, seeds, lock }) {
  const players = await roster(records)
  const jobs = seeds.flatMap((n) => [false, true].map((slopes) => ({ slopes, n })))
  const reports = new Array(jobs.length)
  const parallel = Number(process.env.GALE_WORKERS ?? Math.min(3, availableParallelism()))
  check(Number.isInteger(parallel) && parallel >= 1 && parallel <= 6, 'GALE_WORKERS 取 1 至 6')
  mkdirSync(dir)
  let next = 0
  async function run() {
    while (next < jobs.length) {
      const i = next++
      const { slopes, n } = jobs[i]
      const file = (slopes ? 'slopes' : 'flat') + '-' + n + '.json'
      const spec = {
        ...arena.currentCup,
        entries: records.map((r) => r.plan),
        fields,
        slopes,
        seeds: [n],
      }
      reports[i] = await new Promise((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), {
          workerData: { spec, file, dir, verify: mode === 'run' },
        })
        worker.once('message', resolve)
        worker.once('error', reject)
        worker.once('exit', (code) => reject(Error('工作线程结束 ' + code)))
      })
      console.log(file, reports[i].pairs)
    }
  }
  await Promise.all(Array.from({ length: Math.min(jobs.length, parallel) }, run))
  const totals = players.map(({ id, name }) => ({ id, name, points: 0, win: 0, draw: 0, loss: 0 }))
  let pairs = 0
  for (const r of reports) {
    const cup = read(join(dir, r.file))
    for (const p of cup.table) {
      const row = totals.find((t) => t.id === p.id)
      for (const k of ['points', 'win', 'draw', 'loss']) row[k] += p[k]
    }
    pairs += cup.rows.length
  }
  assert.equal(pairs, ((players.length * (players.length - 1)) / 2) * 12 * seeds.length)
  save(join(dir, 'summary.json'), {
    ...base,
    mode,
    verified: mode === 'run',
    lock,
    players,
    seeds,
    fields,
    pairs,
    battles: 2 * pairs,
    reports,
    totals,
  })
  console.log(mode, pairs, '组', 2 * pairs, '场')
}
if (!isMainThread) {
  const { spec, file, dir } = workerData
  const cup = await arena.tournament(spec)
  if (workerData.verify) await arena.tournament(cup)
  save(join(dir, file), cup)
  parentPort.postMessage({ file, pairs: cup.rows.length, sha256: hash(join(dir, file)) })
} else {
  const [mode, dir, ...args] = process.argv.slice(2)
  if (mode === 'check' && dir) {
    const settings = await open(dir, args[0])
    const n = settings.records.length
    console.log(
      JSON.stringify({
        players: n,
        fields: fields.length,
        terrain: 2,
        seeds: settings.seeds.length,
        pairs: ((n * (n - 1)) / 2) * 72,
      }),
    )
  } else if (mode === 'seal' && dir) await seal(dir, args)
  else if (mode === 'run' && args.length === 2)
    await conduct(args[1], mode, await open(dir, args[0]))
  else if (mode === 'practice' && args.length === 1)
    await conduct(dir, mode, {
      seeds: [17],
      records: [
        entry(args[0]),
        { plan: arena.builtin[1], sha256: sha(JSON.stringify(arena.builtin[1])) },
      ],
    })
  else throw Error('请用练习 practice、封存 seal 或复测 run，参数见 README.md')
}
