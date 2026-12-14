import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { init, step, report } from '../sim.js'
import { archive } from '../replay.js'
import { parsePlan, inspectPlan, mirror } from '../arena.js'
import { observe } from './observe.mjs'
const dir = 'm43-round3/'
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
for (const [file, h] of Object.entries({ ...m.engine, ...m.pins }))
  assert.equal(sha(readFileSync(file)), h, file)
const plans = {}
for (const [k, p] of Object.entries(m.files)) {
  assert.equal(sha(readFileSync(p.path)), p.sha256)
  plans[k] = parsePlan(readFileSync(p.path))
  assert.equal((await inspectPlan(plans[k])).id, p.id)
}
const log = dir + 'starts.ndjson'
assert(!existsSync(log))
mkdirSync(dir + 'trace')
let n = 0
function run(block, swap) {
  const states = {}
  for (const [key, [left, right, field]] of Object.entries(block.cases)) {
    const ids = [left, right],
      fields = [field, 'S']
    if (swap) {
      ids.reverse()
      fields.reverse()
    }
    const input = [
      block.seed,
      ...ids.map((k) => plans[k]),
      ...fields.map((k) => m.fields[k]),
      false,
      false,
      true,
      true,
      m.slopes,
    ]
    assert(++n <= 56)
    appendFileSync(
      log,
      JSON.stringify({ n, commit, pin, block: block.id, key, swap, ids, fields }) + '\n',
    )
    const b = init(...input)
    states[key] = { b, o: observe(b, +swap, block, key) }
  }
  const list = Object.values(states)
  const diff = { position: null, event: null, example: [] }
  let common = false,
    start = null
  while (list.some((s) => !s.b.result)) {
    const active = list.filter((s) => !s.b.result)
    for (const s of active) {
      const prev = s.o.input()
      step(s.b)
      s.o.record(prev)
      s.events = s.b.events.slice(prev.n)
    }
    if (!common && block.topic === 'A') {
      const {
        P1: { b: a, events: x },
        Q: { b: q, events: y },
      } = states
      if (JSON.stringify(x) !== JSON.stringify(y)) diff.event ??= q.tick
      if (a.units.some((u, i) => u.x !== q.units[i].x || u.z !== q.units[i].z)) diff.position ??= q.tick
      const unit = q.units.find((u) => u.team !== +swap && u.hp && u.cmd.group === 4)
      if (unit && !start) start = { id: unit.id, t: q.tick }
      if (start && [0, 9, 19].includes(q.tick - start.t)) {
        const info = (b) => {
          const u = b.units[start.id]
          return [u.idx, u.cmd.mode, b.units[u.cmd.target].idx, u.x * u.sign, u.z * u.sign, u.hp]
        }
        diff.example.push([q.tick, info(a), info(q)])
      }
    }
    const first = !common && active.some((v) => v.b.result)
    for (const s of active)
      if (first || s.b.result || s.b.tick % 200 === 0) {
        const snap = s.o.snap()
        if (first) s.common = snap
        if (s.b.result) s.end = snap
      }
    if (first) common = true
  }
  const result = {}
  for (const [key, { b, o, common, end }] of Object.entries(states)) {
    const name = 'trace/' + block.id + '-' + key + (swap ? '-swap' : '')
    const file = name + '.json'
    write(file, o.trace)
    const g = (result[key] = {
      ...b.result,
      report: hash(report(b)),
      events: hash(b.events),
      file,
      sha: sha(raw(file)),
      common,
      end,
    })
    if (!swap && block.save.includes(key)) {
      const a = archive(b)
      g.archive = name + '-v10.json'
      write(g.archive, a)
      g.archiveSha = sha(raw(g.archive))
    }
  }
  return { states, result, diff }
}
const rows = []
for (const block of m.blocks) {
  const a = run(block, false),
    b = run(block, true)
  for (const k in a.states) mirror(a.states[k].b, b.states[k].b)
  const row = {
    id: block.id,
    forward: a.result,
    swap: b.result,
    mirror: true,
    ...(block.topic === 'A' ? { diff: a.diff, reverseDiff: b.diff } : {}),
  }
  rows.push(row)
  console.log(n, row.id, ...Object.values(a.result).map((v) => v.winner + '/' + v.tick))
}
assert.equal(n, 56)
write('results.json', rows)
