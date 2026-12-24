// Offline experiment controller. Only the native two-sided pair enters the score.
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { names } from '../arena.js'
import { check, digest, entry, environment, integer, read } from './session.js'
import { executionOptions, publish, same, shard } from './evaluate.js'
import { trace } from './trace.js'
import { reserve } from './seeds.js'

const format = 'gale-compare/1'
const json = (o) => Buffer.from(JSON.stringify(o) + '\n')
const pathFor = (dir, i) => join(dir, 'original-' + i + '.json')
export const isComparison = (dir) => existsSync(join(dir, 'experiment.json'))
function list(items, key, valid) {
  check(
    Array.isArray(items) && items.length > 0 && items.every(valid),
    '清单 ' + key + ' 需要非空的合法列表',
  )
  check(new Set(items).size === items.length, '清单 ' + key + ' 有重复项')
  return items
}
function schedule(spec) {
  const fields = list(
    spec.fields ?? ['standard'],
    'fields',
    (v) => typeof v === 'string' && Object.hasOwn(names, v),
  )
  const terrain = list(spec.terrain ?? ['flat'], 'terrain', (t) => ['flat', 'slopes'].includes(t))
  const seeds = list(
    spec.seeds ?? [17],
    'seeds',
    (v) => Number.isInteger(v) && v >= 0 && v < 2 ** 32,
  )
  const purpose = spec.purpose ?? 'development'
  check(
    ['development', 'holdout', 'practice'].includes(purpose),
    'purpose 应为 development、practice 或 holdout',
  )
  return { fields, terrain, seeds, purpose }
}
function unique(entries) {
  check(
    new Set(entries.map((e) => e.meta.id)).size === entries.length,
    '候选及对手中存在重复策略，改名不算新版本',
  )
}
async function request(file) {
  const spec = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file)))
  check(spec && typeof spec === 'object' && !Array.isArray(spec), '需要实验清单对象')
  for (const k of Object.keys(spec))
    check(
      ['candidates', 'opponents', 'fields', 'terrain', 'seeds', 'purpose'].includes(k),
      '清单未知字段 ' + k,
    )
  const valid = (v) => (typeof v === 'string' && v.trim() !== '') || (Number.isInteger(v) && v >= 0)
  const refs = ['candidates', 'opponents'].flatMap((k) => list(spec[k], k, valid))
  const config = schedule(spec)
  const entries = []
  for (const ref of refs) {
    const p = String(ref)
    entries.push(await entry(/^(0|[1-9]\d*)$/.test(p) ? p : resolve(dirname(file), p)))
  }
  unique(entries)
  const names = new Set(entries.slice(spec.candidates.length).map((e) => e.meta.name))
  for (const { meta } of entries.slice(0, spec.candidates.length))
    check(!names.has(meta.name), '候选与对手重名 · ' + meta.name)
  const settings = {
    format,
    environment: environment(),
    ...config,
    count: spec.candidates.length,
    entries: entries.map((e) => e.meta),
  }
  return { settings, entries, key: digest(settings) }
}
async function open(file, dir, resume, prior) {
  const path = join(dir, 'experiment.json')
  if (!resume) {
    const run = await request(file)
    if (prior)
      check(
        prior.purpose === run.settings.purpose,
        '缓存用途与实验不符，练习、开发、留出应分别运行',
      )
    mkdirSync(dir)
    run.entries.forEach((e, i) => publish(pathFor(dir, i), e.bytes))
    publish(path, json({ key: run.key, settings: run.settings }))
    return run
  }
  const { key, settings } = read(path)
  check(settings.format === format && key === digest(settings), '实验清单损坏')
  same(settings.environment, environment(), 'environment')
  schedule(settings)
  if (prior) check(prior.purpose === settings.purpose, '缓存用途与实验不符')
  integer(String(settings.count), 1, settings.entries.length - 1)
  if (file) same(settings, (await request(file)).settings, 'request')
  const entries = []
  for (const [i, meta] of settings.entries.entries()) {
    const e = await entry(String(meta.builtin ?? 'file'), readFileSync(pathFor(dir, i)))
    same(e.meta, meta, 'original.' + i)
    entries.push(e)
  }
  unique(entries)
  return { key, settings, entries }
}

const condition = (r) => [r.opponentId, r.field, r.terrain, r.seed].join('/')
function result(folder, item) {
  const { row, number } = item
  if (!row) return null
  const [us, them] = row.sides
  const review = (t, id = 'a:lord') => [
    'review',
    folder,
    String(number),
    id,
    String(Math.max(0, Math.floor((t - 1) / 10) * 10)),
    String(t - 1),
    '--explain',
  ]
  const fall = us.mounts.firstFall
  return {
    folder,
    number,
    points: row.winner === 0 ? 3 : row.winner === 1 ? 0 : 1,
    reason: row.reason,
    tick: row.tick,
    hashes: row.hashes,
    firstHurt: us.first,
    firstHit: them.first,
    firstFall: fall,
    review: review(us.first ?? row.tick),
    terminal: review(row.tick),
    ...(fall ? { fallReview: review(fall.tick, String(fall.id)) } : {}),
  }
}
function totals(cells, i) {
  const a = { win: 0, draw: 0, loss: 0, missing: 0, points: 0 }
  for (const cell of cells) {
    const p = cell.results[i]?.points
    if (p === undefined) {
      a.missing++
      continue
    }
    a.points += p
    a[p === 3 ? 'win' : p === 1 ? 'draw' : 'loss']++
  }
  return a
}
function stats(cells, i) {
  const parts = {}
  for (const key of ['field', 'terrain', 'opponentId', 'seed'])
    parts[key] = Object.fromEntries(
      Object.entries(Object.groupBy(cells, (r) => r[key])).map(([k, g]) => [k, totals(g, i)]),
    )
  const weakest = {}
  for (const [key, items] of Object.entries(parts)) {
    const rows = Object.entries(items)
    if (rows.some(([, v]) => v.missing)) continue
    const min = Math.min(...rows.map(([, v]) => v.points))
    weakest[key] = rows.filter(([, v]) => v.points === min).map(([id]) => id)
  }
  return { ...totals(cells, i), parts, weakest }
}
function ranking(rows) {
  const sorted = rows.map(({ id, points }) => ({ id, points })).sort((a, b) => b.points - a.points)
  let rank
  return sorted.map((r, i) => {
    if (!i || r.points !== sorted[i - 1].points) rank = i + 1
    return { ...r, rank }
  })
}
export function analyze(settings, cells, base = 0) {
  const candidates = settings.entries
    .slice(0, settings.count)
    .map(({ name, id }, i) => ({ id, name, ...stats(cells, i) }))
  const complete = candidates.every((c) => !c.missing)
  const comparisons = []
  for (const [i, c] of candidates.entries()) {
    if (i === base) continue
    const diff = {
      id: c.id,
      improved: 0,
      unchanged: 0,
      regressed: 0,
      missing: 0,
      pairedDelta: 0,
      changes: [],
    }
    for (const [index, cell] of cells.entries()) {
      const a = cell.results[base],
        b = cell.results[i]
      const delta = a && b ? b.points - a.points : null
      const kind =
        delta === null ? 'missing' : delta > 0 ? 'improved' : delta < 0 ? 'regressed' : 'unchanged'
      diff[kind]++
      if (delta !== null) diff.pairedDelta += delta
      if (delta !== 0) diff.changes.push({ index, delta, kind })
    }
    comparisons.push(diff)
  }
  const leaveOneOut =
    complete && settings.seeds.length > 1
      ? settings.seeds.map((seed) => ({
          seed,
          ranking: ranking(
            candidates.map((c) => ({ id: c.id, points: c.points - c.parts.seed[seed].points })),
          ),
        }))
      : null
  return {
    complete,
    baseline: candidates[base].id,
    candidates,
    comparisons,
    ranking: complete ? ranking(candidates) : null,
    leaveOneOut,
    cells,
  }
}

// Review only explicit samples, prioritizing regressions. Both candidates see
// the same conditions. Never infer unreachable rules from an empty sample.
async function coverage(dir, report, n) {
  const priority = new Set(
    report.comparisons.flatMap((d) =>
      d.changes.filter((c) => c.kind === 'regressed').map((c) => c.index),
    ),
  )
  const indices = [...new Set([...priority, ...report.cells.keys()])]
    .filter((i) => report.cells[i].results.every(Boolean))
    .slice(0, n)
  const samples = []
  for (const index of indices) {
    const results = []
    for (const r of report.cells[index].results) {
      await trace(
        [join(dir, r.folder), String(r.number), 'a:*'],
        { summary: true, explain: true },
        true,
        (out) => {
          const rules = out.analysis.coverage[0]
          results.push({
            decisionBeats: out.decisionBeats,
            rules,
            unobserved: rules.filter((v) => !v.wins).map((v) => v.rule),
          })
        },
      )
    }
    samples.push({ index, results })
  }
  return { conditions: report.cells.length, sampled: indices.length, samples }
}

function* slices({ settings, entries }) {
  const { fields, terrain, seeds, environment: env, count: size } = settings
  let batches = 0
  for (let i = 0; i < size; i++) {
    for (let j = size; j < entries.length; j += 15) {
      for (let s = 0; s < seeds.length; s += 64) {
        const folder = 'batch-' + ++batches
        const batch = [entries[i], ...entries.slice(j, j + 15)]
        const spec = { environment: env, fields, terrain, seeds: seeds.slice(s, s + 64) }
        yield { i, folder, batch, spec }
      }
    }
  }
}

// Only reuse checked pairs from the same runtime. The byte and compiled
// fingerprints on both sides are part of the key, not the batch positions.
async function cacheFrom(dir) {
  const previous = await open(null, dir, true)
  const cache = new Map()
  const key = (a, b, t, f, s) =>
    [a.id, a.sha256, a.compiled, b.id, b.sha256, b.compiled, t, f, s].join('/')
  for (const { folder, batch, spec } of slices(previous)) {
    const { rows } = await shard(join(dir, folder), batch, spec, 1, 0, true)
    const opponents = new Map(batch.slice(1).map((e) => [e.meta.id, e.meta]))
    for (const r of rows)
      if (r.row)
        cache.set(
          key(batch[0].meta, opponents.get(r.opponentId), r.terrain, r.field, r.seed),
          r.row,
        )
  }
  return {
    key: previous.key,
    purpose: previous.settings.purpose,
    lookup: (...args) => cache.get(key(...args)),
  }
}

export async function compare(file, dir, options = {}, inspect = false) {
  const { workers, count } = executionOptions(options)
  const prior = options.reuse ? await cacheFrom(options.reuse) : null
  const run = await open(file, dir, !file || options.resume, prior)
  const { settings, key, entries } = run
  const { fields, terrain, seeds, count: size } = settings
  const base = integer(options.base ?? '0', 0, size - 1)
  if (!inspect) reserve('compare', seeds, settings.purpose, key)
  const groups = new Map()
  let computed = 0,
    reused = 0,
    batches = 0,
    imported = 0
  for (const { i, folder, batch, spec } of slices(run)) {
    batches++
    const { status, rows } = await shard(
      join(dir, folder),
      batch,
      spec,
      workers,
      count - computed,
      inspect,
      prior?.lookup,
    )
    imported += status.imported
    computed += status.computed.length
    reused += status.reused
    for (const r of rows) {
      const id = condition(r)
      if (!groups.has(id))
        groups.set(id, {
          opponentId: r.opponentId,
          field: r.field,
          terrain: r.terrain,
          seed: r.seed,
          results: [],
        })
      const cell = groups.get(id)
      check(cell.results.length === i, '实验条件缺失或重复')
      cell.results.push(result(folder, r))
    }
  }
  const total = (entries.length - size) * fields.length * terrain.length * seeds.length * size
  same(settings.environment, environment(), 'environment')
  check(groups.size * size === total, '实验组数不符')
  const report = { key, settings, ...analyze(settings, [...groups.values()], base) }
  const status = {
    dir,
    key,
    total,
    batches,
    computed,
    reused,
    imported,
    sourceKey: prior?.key,
    remaining: total - computed - reused,
    complete: report.complete,
  }
  if (inspect) {
    if (options.coverage !== undefined)
      report.coverage = await coverage(dir, report, integer(options.coverage, 1, groups.size))
    return { ...status, ...report }
  }
  if (report.complete) publish(join(dir, 'comparison.json'), json(report))
  return {
    ...status,
    ranking: report.ranking,
    comparisons: report.comparisons.map(({ changes, ...r }) => r),
  }
}
