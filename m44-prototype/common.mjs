import { readFileSync, writeFileSync, existsSync, appendFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { sha } from './observe.mjs'
import { model, parameters } from './load.js'
import { sources } from '../source-inputs.js'
import assert from 'node:assert/strict'
export const dir = 'm44-prototype/',
  baseline = 'e350e36ed826ea7588686f675336903cf0b897c6'
export const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32e6 })
export const read = (f) => JSON.parse(readFileSync(dir + f))
export const save = (f, x, pretty = false) =>
  writeFileSync(dir + f, JSON.stringify(x, null, pretty ? 2 : 0) + '\n', { flag: 'wx' })
export const entries = ['sim.js', 'arena.js', 'replay.js']
export const runtime = {
  node: process.version,
  v8: process.versions.v8,
  platform: process.platform,
  arch: process.arch,
}
export const files = ['inputs', 'observe', 'run', 'common', 'freeze', 'formula', 'compat', 'audit'].map(
  (n) => dir + n + '.mjs',
)
export function identity() {
  return {
    model,
    parameters,
    paramHash: sha(parameters),
    baseline,
    runtime,
    movementVersion: 1,
    kernel: sha(sources(entries)),
  }
}
export function verify() {
  const m = read('manifest.json')
  assert.deepEqual(identity(), m.identity)
  for (const [f, h] of Object.entries(m.frozen)) assert.equal(sha(readFileSync(f)), h, f)
  return m
}
export function ledger() {
  return existsSync(dir + 'starts.ndjson')
    ? readFileSync(dir + 'starts.ndjson', 'utf8')
        .trim()
        .split('\n')
        .map(JSON.parse)
    : []
}
export function book(category, label, input) {
  const budget = read('manifest.json').budget
  const prev = ledger()
  assert(prev.length < 48 && prev.filter((p) => p.category === category).length < budget[category])
  assert(!prev.some((p) => p.label === label), 'Duplicate start')
  const commit = git('rev-parse', 'HEAD').trim()
  assert.equal(git('show', commit + ':' + dir + 'manifest.json'), readFileSync(dir + 'manifest.json', 'utf8'))
  appendFileSync(
    dir + 'starts.ndjson',
    JSON.stringify({
      number: prev.length + 1,
      category,
      label,
      commit,
      input: sha(input),
      manifest: sha(readFileSync(dir + 'manifest.json')),
    }) + '\n',
    { flush: true },
  )
}
export function start(engine, data, on) {
  const b = engine.init(
    data.seed,
    ...data.plans,
    ...data.counts,
    false,
    false,
    true,
    true,
    data.slopes,
    undefined,
    on ? model : undefined,
  )
  for (const { team, k, j, x, z, a } of data.placement) {
    const u = b.units.find((v) => v.team === team && v.k === k && v.j === j)
    Object.assign(u, { x, z, a })
  }
  return b
}
export function envelope(b, input) {
  assert.equal(b.experiment, model)
  return { experiment: identity(), input, state: JSON.parse(JSON.stringify(b)) }
}
export function original() {
  const m = read('manifest.json')
  mkdirSync('.work/frozen', { recursive: true })
  for (const [name, hash] of Object.entries(m.original)) {
    const src = git('show', baseline + ':' + name)
    assert.equal(sha(src), hash)
    writeFileSync('.work/frozen/' + name, src)
  }
  return Promise.all([import('../.work/frozen/sim.js'), import('../.work/frozen/replay.js')])
}
