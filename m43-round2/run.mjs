import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { init, step, report } from '../sim.js'
import { archive } from '../replay.js'
import { parsePlan, inspectPlan, mirror } from '../arena.js'
import { observer } from './observe.mjs'
const dir = 'm43-round2/'
const raw = (file) => readFileSync(dir + file)
const read = (file) => JSON.parse(raw(file))
const sha = (v) => createHash('sha256').update(v).digest('hex')
const hash = (v) => sha(JSON.stringify(v))
const write = (file, v) => writeFileSync(dir + file, JSON.stringify(v) + '\n', { flag: 'wx' })
const m = read('manifest.json')
const pin = sha(raw('manifest.json'))
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
assert.equal(sha(execFileSync('git', ['show', commit + ':' + dir + 'manifest.json'])), pin)
assert.deepEqual(
  [process.version, process.versions.v8, process.arch, process.platform],
  [m.node, m.v8, m.arch, m.platform],
)
for (const [file, h] of Object.entries({ ...m.engine, ...m.code }))
  assert.equal(sha(readFileSync(file)), h, file)
const plans = {}
for (const [k, p] of Object.entries(m.files)) {
  assert.equal(sha(raw(p.file)), p.sha256)
  plans[k] = parsePlan(raw(p.file))
  assert.equal((await inspectPlan(plans[k])).id, p.id)
}
const log = dir + 'starts.ndjson'
const stage = process.argv[2]
assert(['screen', 'slope'].includes(stage))
const extra = stage === 'slope'
const ledger = existsSync(log)
  ? readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l))
  : []
let count = ledger.length
assert.equal(count, extra ? 80 : 0)
if (extra) {
  const signal = read('screen.json')
    .filter((r) => r.id.startsWith('post-O0'))
    .some((r) => {
      const { A, B, C, D } = r.forward
      return (
        (C.common.groups.focal.cut > 0 && B.common.groups.focal.shots !== C.common.groups.focal.shots) ||
        new Set([A, B, C, D].map((v) => v.winner)).size > 1
      )
    })
  assert(signal, 'No pre-registered reason to run slope')
}
mkdirSync(dir + stage)
function run(block, swap) {
  const games = {}
  for (const [key, field] of Object.entries(block.cases)) {
    const ids = [key, block.opponent],
      fields = [field, block.right]
    if (swap) {
      ids.reverse()
      fields.reverse()
    }
    const rosters = fields.map((k) => m.roster[k])
    const entry = { n: ++count, commit, pin, block: block.id, key, swap, ids, fields }
    assert(count <= (extra ? 96 : 80))
    appendFileSync(log, JSON.stringify(entry) + '\n')
    const b = init(
      block.seed,
      ...ids.map((k) => plans[k]),
      ...rosters,
      false,
      false,
      true,
      true,
      block.slopes,
    )
    games[key] = { b, o: observer(b, +swap, key, block.opponent) }
  }
  const list = Object.values(games)
  let common = null
  while (list.some((v) => !v.b.result)) {
    const active = list.filter((v) => !v.b.result)
    for (const { b, o } of active) {
      const prev = o.before()
      step(b)
      o.after(prev)
    }
    const first = !common && active.some((v) => v.b.result)
    for (const v of active) {
      const { b, o } = v
      if (first || b.result || b.tick % 200 === 0) {
        const snap = o.snapshot()
        if (first) v.common = snap
        if (b.result) v.end = snap
      }
    }
    if (first) common = true
  }
  const data = {}
  for (const [key, { b, o, common, end }] of Object.entries(games)) {
    const id = block.id + '-' + key + (swap ? '-reverse' : '')
    const file = stage + '/' + id + '.json'
    write(file, o.trace)
    const row = (data[key] = {
      ...b.result,
      report: hash(report(b)),
      events: hash(b.events),
      file,
      traceHash: sha(raw(file)),
      common,
      end,
    })
    if (!swap && m.archiveForward.includes(block.id)) {
      const saved = archive(b)
      assert.equal(saved.movementVersion, m.movementVersion)
      row.archive = stage + '/' + id + '-v10.json'
      write(row.archive, saved)
      row.archiveHash = sha(raw(row.archive))
    }
  }
  return { games, data }
}
const rows = []
for (const block of m.blocks.filter((b) => (b.topic === 'slope') === extra)) {
  const f = run(block, false),
    s = run(block, true)
  for (const k in f.games) mirror(f.games[k].b, s.games[k].b)
  rows.push({ id: block.id, mirror: true, forward: f.data, swap: s.data })
  console.log(count, block.id, ...Object.values(f.data).map((g) => g.winner + '/' + g.tick))
}
assert.equal(count, extra ? 96 : 80)
write(stage + '.json', rows)
