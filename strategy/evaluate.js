import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { availableParallelism } from 'node:os'
import { currentCup, prepare, standings, names } from '../arena.js'
import { entry, environment, read, sha, digest, integer, check } from './session.js'
import { compute } from './workers.js'
import { reserve } from './seeds.js'

// Publish complete, immutable objects. Another invocation can race us but must
// produce the same bytes. A killed process may only leave an unused .partial.
export function publish(file, bytes) {
  if (!existsSync(file)) {
    const temp = file + '.' + randomUUID() + '.partial'
    writeFileSync(temp, bytes, { flag: 'wx', flush: true })
    try {
      if (!existsSync(file)) renameSync(temp, file)
    } finally {
      if (existsSync(temp)) unlinkSync(temp)
    }
  }
  check(sha(readFileSync(file)) === sha(bytes), '已存在的文件内容不一致 · ' + file)
}
const json = (value) => Buffer.from(JSON.stringify(value) + '\n')
const pathFor = (dir, n) => join(dir, 'pair-' + n + '.json')
export function same(a, b, label) {
  if (digest(a) === digest(b)) return
  if (a && b && typeof a === 'object' && typeof b === 'object')
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      check(Object.hasOwn(a, k) && Object.hasOwn(b, k), '自测输入不符 · ' + label + '.' + k)
      same(a[k], b[k], label + '.' + k)
    }
  throw Error('自测输入不符 · ' + label)
}
function list(text) {
  const values = text.split(',')
  check(
    values.every(Boolean) && new Set(values).size === values.length,
    '列表为空或有重复 · ' + text,
  )
  return values
}
async function request(file, options) {
  const opponents = (options.against ?? ['1']).flatMap(list)
  check(opponents.length <= 15, '每批最多 15 个对手')
  const entries = await Promise.all([file, ...opponents].map((key) => entry(key)))
  const fields = list(options.fields ?? 'standard')
  const terrain = list(options.terrain ?? 'flat')
  const seeds = list(options.seeds ?? '17').map((v) => integer(v, 0, 4294967295))
  const settings = {
    format: 'gale-test/1',
    mode: 'development',
    environment: environment(),
    entries: entries.map((x) => x.meta),
    fields,
    terrain,
    seeds,
  }
  return prepareRun(settings, entries)
}
async function prepareRun(settings, entries) {
  const { fields, terrain, seeds } = settings
  check(
    fields.every((f) => Object.hasOwn(names, f)),
    '未知编制 · ' + fields,
  )
  check(
    terrain.every((t) => ['flat', 'slopes'].includes(t)),
    '地形只支持 flat 和 slopes',
  )
  check(
    new Set(entries.map((e) => e.meta.id)).size === entries.length,
    '本批含重复策略，改名不算新版本',
  )
  const batches = [],
    jobs = []
  for (const [i, opponent] of entries.slice(1).entries()) {
    for (const t of terrain) {
      const spec = {
        ...currentCup,
        entries: [entries[0].plan, opponent.plan],
        fields,
        seeds,
        slopes: t === 'slopes',
      }
      const prepared = await prepare(spec)
      const batch = batches.length
      batches.push({ ...prepared, opponent: i + 1, terrain: t, rows: [] })
      for (const [index, job] of prepared.jobs.entries())
        jobs.push({ number: jobs.length + 1, batch, index, job })
    }
  }
  return { settings, entries, batches, jobs, key: digest(settings) }
}

async function load(dir) {
  const { settings, key } = read(join(dir, 'run.json'))
  check(
    key === digest(settings) &&
      settings.format === 'gale-test/1' &&
      settings.mode === 'development',
    '自测清单损坏',
  )
  same(settings.environment, environment(), 'environment')
  const entries = []
  for (const [i, meta] of settings.entries.entries()) {
    const bytes = readFileSync(join(dir, 'input-' + i + '.json'))
    check(sha(bytes) === meta.sha256, '原稿指纹不符 · ' + i)
    const e = await entry(String(meta.builtin ?? 'file'), bytes)
    same(meta, e.meta, 'entries.' + i)
    if (meta.source)
      check(
        sha(readFileSync(join(dir, 'plan-' + i + '.json'))) === meta.compiled,
        '编译产物不符 · ' + i,
      )
    entries.push(e)
  }
  return prepareRun(settings, entries)
}

function restoreRow(dir, run, item) {
  const { number, job } = item
  const { row, checksum } = read(pathFor(dir, number))
  check(
    checksum === digest([run.key, number, row]) &&
      Object.keys(job).every((k) => job[k] === row[k]) &&
      row.hashes?.length === 2 &&
      row.hashes.every((h) => [h.state, h.events].every((x) => /^[a-f0-9]{64}$/.test(x))),
    '双向组校验失败 · ' + number,
  )
  return row
}

function summarize(dir, run) {
  const reports = [],
    pairs = []
  const totals = { win: 0, draw: 0, loss: 0, points: 0 }
  for (const { spec, players, rows, opponent, terrain } of run.batches) {
    const cup = { spec, players, rows, table: standings(players, rows) }
    const us = cup.table.find((x) => x.i === 0)
    for (const key in totals) totals[key] += us[key]
    const file = 'cup-0-' + opponent + '-' + terrain + '.json',
      data = json(cup)
    publish(join(dir, file), data)
    reports.push({
      opponent,
      terrain,
      file,
      sha256: sha(data),
      pairs: rows.length,
      points: us.points,
    })
    for (const [index, row] of rows.entries())
      pairs.push({
        number: pairs.length + 1,
        file,
        group: index + 1,
        opponent,
        opponentId: players[1].id,
        terrain,
        field: row.field,
        seed: row.seed,
        winner: row.winner,
        hashes: row.hashes,
      })
  }
  const result = {
    ...run.settings,
    key: run.key,
    totals,
    reports,
    pairs,
    battles: pairs.length * 2,
  }
  publish(join(dir, 'summary.json'), json(result))
  return totals
}

// "resume" is self-contained. Repeating "test --resume" additionally checks
// the caller's current input bytes, requested order of opponents and schedule.
export async function evaluate(file, dir, options) {
  const { workers, count } = executionOptions(options)
  const run = file ? await request(file, options) : await load(dir)
  if (file && options.resume) same((await load(dir)).settings, run.settings, 'request')
  else if (file) {
    mkdirSync(dir)
    saveInputs(dir, run)
  }
  reserve(file ? 'test' : 'resume', run.settings.seeds, 'development', run.key)
  return execute(run, dir, workers, count)
}

export function executionOptions(options) {
  const workers = integer(options.jobs ?? String(Math.min(4, availableParallelism())), 1, 32)
  const count =
    options['stop-after'] === undefined
      ? Infinity
      : integer(options['stop-after'], 1, Number.MAX_SAFE_INTEGER)
  return { workers, count }
}

function saveInputs(dir, run) {
  for (const [i, e] of run.entries.entries()) {
    publish(join(dir, 'input-' + i + '.json'), e.bytes)
    if (e.meta.source) publish(join(dir, 'plan-' + i + '.json'), e.compiled)
  }
  publish(join(dir, 'run.json'), json({ settings: run.settings, key: run.key }))
}

// A comparison shard is an ordinary test directory. Bind it to the frozen
// schedule before restoring any pair, including when producing a read-only report.
export async function shard(dir, entries, schedule, workers, count, inspect, lookup) {
  const settings = {
    format: 'gale-test/1',
    mode: 'development',
    ...schedule,
    entries: entries.map((e) => e.meta),
  }
  let run
  if (existsSync(join(dir, 'run.json'))) {
    run = await load(dir)
    same(settings, run.settings, 'shard')
  } else {
    run = await prepareRun(settings, entries)
    if (!inspect) {
      mkdirSync(dir, { recursive: true })
      saveInputs(dir, run)
    } else
      check(
        !existsSync(dir) || !run.jobs.some((j) => existsSync(pathFor(dir, j.number))),
        '分片缺少 run.json',
      )
  }
  let imported = 0
  if (lookup && !inspect)
    for (const { number, batch, job } of run.jobs) {
      if (existsSync(pathFor(dir, number))) continue
      const { opponent, terrain } = run.batches[batch]
      const row = lookup(entries[0].meta, entries[opponent].meta, terrain, job.field, job.seed)
      if (!row) continue
      check(
        Object.keys(job).every((k) => job[k] === row[k]),
        '候选缓存与分组不符',
      )
      publish(pathFor(dir, number), json({ row, checksum: digest([run.key, number, row]) }))
      imported++
    }
  const status = await execute(run, dir, workers, inspect ? 0 : count, inspect)
  status.imported = imported
  return {
    status,
    rows: run.jobs.map(({ batch, index, number, job }) => {
      const { opponent, terrain, rows } = run.batches[batch]
      return {
        number,
        opponentId: entries[opponent].meta.id,
        terrain,
        field: job.field,
        seed: job.seed,
        row: rows[index],
      }
    }),
  }
}

async function execute(run, dir, workers, count, inspect = false) {
  const pending = []
  for (const item of run.jobs) {
    if (existsSync(pathFor(dir, item.number)))
      run.batches[item.batch].rows[item.index] = restoreRow(dir, run, item)
    else pending.push(item)
  }
  const work = pending.slice(0, count)
  await compute(
    run.batches.map((b) => b.spec),
    work,
    workers,
    ({ number, batch, index }, row) => {
      publish(pathFor(dir, number), json({ row, checksum: digest([run.key, number, row]) }))
      run.batches[batch].rows[index] = row
    },
  )
  const remaining = pending.length - work.length
  return {
    dir,
    key: run.key,
    complete: remaining === 0,
    total: run.jobs.length,
    reused: run.jobs.length - pending.length,
    computed: work.map((x) => x.number),
    remaining,
    ...(!remaining && !inspect ? { totals: summarize(dir, run) } : {}),
  }
}

export async function recorded(dir, group) {
  const run = await load(dir)
  const item = run.jobs[integer(group, 1, run.jobs.length) - 1]
  const { opponent } = run.batches[item.batch]
  return {
    entries: [run.entries[0], run.entries[opponent]],
    slopes: run.batches[item.batch].spec.slopes,
    row: restoreRow(dir, run, item),
    key: run.key,
    number: item.number,
  }
}

// Read through the checked cache, never trust a stale summary or count an
// unfinished pair as a draw. Each review vector is an argv array, not shell text.
export async function failures(dir) {
  const run = await load(dir),
    losses = [],
    draws = [],
    pending = []
  for (const item of run.jobs) {
    const number = item.number
    if (!existsSync(pathFor(dir, number))) {
      pending.push(number)
      continue
    }
    const row = restoreRow(dir, run, item)
    if (row.winner === 0) continue
    const { terrain, opponent } = run.batches[item.batch]
    const { field, seed, reason, tick, sides } = row
    const window = (end) => [
      'review',
      dir,
      String(number),
      'a:lord',
      String(Math.max(0, Math.floor((end - 1) / 10) * 10)),
      String(end - 1),
      '--explain',
    ]
    ;(row.winner < 0 ? draws : losses).push({
      number,
      opponent,
      terrain,
      field,
      seed,
      reason,
      tick,
      sides: sides.map(({ alive, lord, first, mounts }) => ({ alive, lord, first, mounts })),
      review: window(sides[0].first ?? tick),
      terminal: window(tick),
    })
  }
  return { key: run.key, total: run.jobs.length, pending, losses, draws }
}
