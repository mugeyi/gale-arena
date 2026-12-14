import fs from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { hash, read, dir } from './build.mjs'
import { manifestFile, freeze } from './freeze.mjs'
import { kernel, begin, state } from './session.mjs'
import { observer } from './observe.mjs'
import { archive, restore } from '../replay.js'
import { prepare } from '../arena.js'
import { serve } from './serve.mjs'
import assert from 'node:assert/strict'
const m = JSON.parse(read(manifestFile)),
  fp = hash(m)
const out = dir + 'evidence/'
fs.mkdirSync(out, { recursive: true })
const ledger = dir + 'starts.ndjson'
const get = (k) => JSON.parse(gunzipSync(fs.readFileSync(out + k + '.json.gz')))
function put(k, v) {
  fs.writeFileSync(out + k + '.json.gz', gzipSync(JSON.stringify(v)), { flag: 'wx' })
}
function mark(key, purpose) {
  const lines = fs.existsSync(ledger) ? read(ledger).trim().split('\n').filter(Boolean).map(JSON.parse) : []
  if (
    lines.length >= 48 ||
    (purpose !== 'study' && lines.filter((l) => l.purpose !== 'study').length >= 8) ||
    (lines.filter((l) => l.retry).length >= 2 && lines.some((l) => l.purpose === purpose && l.key === key))
  )
    throw Error('budget')
  const entry = {
    n: lines.length + 1,
    key,
    purpose,
    at: new Date().toISOString(),
    retry: lines.some((l) => l.purpose === purpose && l.key === key),
  }
  fs.appendFileSync(ledger, JSON.stringify(entry) + '\n', { flush: true })
  console.log(entry.n, key, purpose)
}
const domains = ['units', 'arrows', 'mounts', 'decisions', 'events', 'result', 'memory', 'groups']
const stamps = (b) => Object.fromEntries(domains.map((k) => [k, hash(b[k])]))
function envelope(row, b) {
  return {
    terrainExperiment: fp,
    initial: row,
    algorithm: m.algorithm,
    runtime: m.runtime,
    terrain: m.C1,
    at: b.tick,
    state: b,
    hash: hash(b),
  }
}
async function study(row) {
  if (fs.existsSync(out + row.key + '.json.gz')) return
  const sim = await kernel(row)
  mark(row.key, 'study')
  const b = begin(sim, row, fp)
  const { observe, record } = observer(row, sim, b)
  observe(0)
  while (!b.result && b.tick < row.ticks) {
    const t = performance.now()
    sim.step(b)
    observe(performance.now() - t)
    if (row.key === 'pass-base' && b.tick === 60) put('old', archive(b))
  }
  if (!row.base) assert.throws(() => archive(b), /隔离/)
  const { frames, snapshots, ...data } = record
  if (frames.length)
    put('view-' + row.key, {
      terrainExperiment: fp,
      key: row.key,
      map: row.map,
      events: b.events,
      frames,
      arrows: record.arrows,
    })
  for (const [name, json] of Object.entries(snapshots)) put('at-' + name, envelope(row, JSON.parse(json)))

  if (['window-C11', 'pass-C11', 'volley-C11', 'main-C111a', 'route-C111a', 'shift-C111a'].includes(row.key))
    put('battle-' + row.key, envelope(row, b))
  const summary = {
    key: row.key,
    fp,
    final: state(b),
    end: hash(b),
    stamps: stamps(b),
    events: b.events,
    archiveBytes: Buffer.byteLength(JSON.stringify(envelope(row, b))),
    ...data,
  }
  put(row.key, summary)
  console.log(b.tick, b.result, record.arrows.length, b.events.filter((e) => e[1] === 'terrain').length)
}
function validate(env) {
  const row = m.rows.find((r) => r.key === env.initial.key)
  assert.equal(env.terrainExperiment, fp)
  assert.equal(env.algorithm, m.algorithm)
  assert.deepEqual(env.initial, row)
  assert.deepEqual(env.terrain, m.C1)
  assert.deepEqual(env.runtime, m.runtime)
  assert.equal(env.state.tick, env.at)
  assert.equal(hash(env.state), env.hash)
  return row
}
async function replay(env, purpose) {
  const row = validate(env)
  const sim = await kernel(row)
  mark(row.key, purpose)
  const b = begin(sim, row, fp)
  while (b.tick < env.at && !b.result) sim.step(b)
  assert.equal(JSON.stringify(b) === JSON.stringify(env.state), true, 'checkpoint mismatch')
  while (b.tick < row.ticks && !b.result) sim.step(b)
  assert.equal(hash(b), get(row.key).end)
  return { purpose, at: env.at, end: hash(b), stamps: stamps(b) }
}
async function browser(row) {
  const server = await serve(0)
  const edge = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const p = await edge.newPage()
    await p.goto('http://127.0.0.1:' + server.address().port + '/blank')
    await p.evaluate(() => import('/m45-prototype/session.mjs'))
    mark(row.key, 'browser')
    const text = await p.evaluate(
      async ({ row, fp }) => {
        const { kernel, begin } = await import('/m45-prototype/session.mjs')
        const sim = await kernel(row)
        const b = begin(sim, row, fp)
        while (!b.result && b.tick < row.ticks) sim.step(b)
        return JSON.stringify(b)
      },
      { row, fp },
    )
    assert.equal(hash(text), get(row.key).end)
    return { purpose: 'Edge', version: edge.version(), end: hash(text) }
  } finally {
    await edge.close()
    server.close()
  }
}
async function compat() {
  const row = m.rows.find((r) => r.key === 'window-C11')
  const checks = {}
  for (const k of ['zero', 'flight', 'before', 'after']) {
    if (fs.existsSync(out + 'at-' + k + '.json.gz')) checks[k] = await replay(get('at-' + k), k)
  }
  checks.repeat = await replay(get('at-zero'), 'repeat')
  const env = get('at-zero')
  assert.throws(() => restore(env), /隔离/)
  await assert.rejects(prepare(env), /隔离/)
  await assert.rejects(replay({ ...env, algorithm: 'other' }, 'invalid'))
  const edited = structuredClone(env)
  edited.state.seed++
  edited.hash = hash(edited.state)
  await assert.rejects(replay(edited, 'tamper'), /checkpoint mismatch/)
  checks.tamper = 'official, model, forged state rejected'
  mark('v10', 'restore')
  const file = get('old')
  const { b: battle } = restore(file)
  assert.deepEqual(archive(battle), file)
  const original = await kernel({ base: true })
  while (battle.tick < 440 && !battle.result) original.step(battle)
  assert.equal(hash(battle), get('pass-base').end)
  checks.v10 = { tick: file.tick, hash: hash(file), end: hash(battle) }
  checks.edge = await browser(row)
  put('compat', checks)
}
if (import.meta.main) {
  assert.equal(hash(await freeze()), fp, 'frozen sources')
  if (process.argv[2] === '--run') {
    for (const row of m.rows) await study(row)
  } else if (process.argv[2] === '--compat') await compat()
  else throw Error('must specify --run or --compat')
}
