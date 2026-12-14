import * as sim from '../sim.js'
import * as replay from '../replay.js'
import { mirror } from '../arena.js'
import { verify, save, book, original, start, envelope } from './common.mjs'
import { tracker, sha, windows } from './observe.mjs'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const manifest = verify()
mkdirSync('m44-prototype/evidence', { recursive: true })
const [frozen, legacy] = await original()
const evidence = (name, b, input) => save('evidence/' + name + '.json', envelope(b, input))
function play(input, mode, label, category) {
  const [engine, tape] = mode === 'base' ? [frozen, legacy] : [sim, replay]
  const on = mode === 'on',
    special = input.id === 'straight' && on
  book(category, label, input)
  const b = start(engine, input, on)
  const o = tracker(b, input)
  o.sample()
  let previous,
    seen = new Set()
  if (on) assert.throws(() => replay.archive(b), /envelope/)
  if (special) evidence('zero', b, input)
  while (!b.result && b.tick < input.end) {
    if (special && !seen.has('before')) previous = envelope(b, input)
    let rows = []
    engine.step(b, (r) => {
      rows = r
    })
    o.sample(rows)
    if (special) {
      if (!seen.has('before') && rows.some((r) => r.affected)) {
        save('evidence/before.json', previous)
        seen.add('before')
      }
      for (const [key, yes] of [
        ['quiet39', rows.some((r) => r.nextQ === 39 && r.nextD > 0)],
        ['rest', rows.some((r) => r.rest)],
      ]) {
        if (yes && !seen.has(key)) {
          evidence(key, b, input)
          seen.add(key)
        }
      }
    }
  }
  const result = {
    label,
    tick: b.tick,
    result: b.result,
    report: sha(engine.report(b)),
    state: sha(b),
    events: sha(b.events),
    decisions: sha(b.decisions),
    ...o.finish(),
  }
  if (on) {
    if (special || ['R-O0-on-0', 'F-O1-on-0'].includes(label)) evidence(label, b, input)
  } else result.archive = sha(tape.archive(b))
  if (input.side == null) {
    result.eventsList = b.events
    result.steps = o.hist
  }
  console.log(label, b.tick, b.result?.winner ?? '-', result.motion.slice(0, 8))
  save('evidence/' + label + '.metrics.json', result)
  return { b, result, series: o.series }
}
if (process.argv[2] === 'labs') {
  const summary = {}
  for (const input of manifest.labs) {
    const run = (mode) => play(input, mode, input.id + '-' + mode, 'lab').result
    const base = run('base'),
      off = run('off')
    for (const f of ['plain', 'report', 'state', 'archive', 'events', 'decisions'])
      assert.equal(base[f], off[f], f)
    const on = run('on')
    const diff = off.steps.findIndex((x, i) => x !== on.steps[i])
    const affected = Math.min(...Object.values(on.units).map((x) => x.firstEffect ?? Infinity))
    const clipped = Math.min(...Object.values(on.units).map((x) => x.firstClip ?? Infinity))
    summary[input.id] = {
      exact: base.steps.every((x, i) => x === off.steps[i]),
      diff,
      affected,
      clipped,
      foot: off.foot === on.foot,
    }
    console.log(summary[input.id])
    assert(diff === -1 || diff >= clipped)
  }
  save('labs.json', summary, true)
} else if (process.argv[2] === 'games') {
  const runs = {},
    pairs = {}
  for (const input of manifest.games) {
    const s = play(input, input.mode, input.id, input.id.startsWith('F') ? 'feedback' : 'game')
    if (input.side) {
      const key = input.id.slice(0, -2),
        a = runs[key]
      mirror(a.b, s.b)
      assert.equal(a.result.motion, s.result.motion)
      pairs[key] = { motion: s.result.motion, tick: s.b.tick, winner: a.b.result.winner }
    } else runs[input.id.slice(0, -2)] = s
  }
  const out = {}
  for (const op of ['O0', 'O1']) {
    const data = {}
    for (const v of ['U', 'R', 'F'])
      for (const m of v === 'F' ? ['on'] : ['on', 'off']) data[v + m] = runs[v + '-' + op + '-' + m].series
    const n = Math.min(...['Uon', 'Uoff', 'Ron', 'Roff'].map((k) => data[k].length)),
      f = Math.min(n, data.Fon.length)
    const cols = Object.fromEntries(['Uon', 'Uoff', 'Ron', 'Roff'].map((k) => [k, windows(data[k], n)]))
    const interaction = cols.Uon.map(
      (w, i) =>
        w &&
        w.total.map((_, j) => {
          const x = (k) => cols[k][i].total[j]
          return x('Ron') - x('Uon') - (x('Roff') - x('Uoff'))
        }),
    )
    const first = data.Fon.slice(0, f).findIndex((row, i) =>
      row.riders.some((r, j) => r[5] !== data.Ron[i].riders[j][5]),
    )
    const diff =
      first < 0
        ? null
        : { tick: first + 1, before: data.Fon[first - 1], R: data.Ron[first], F: data.Fon[first] }
    out[op] = {
      n,
      f,
      cols,
      interaction,
      diff,
      feedback: { F: windows(data.Fon, f), R: windows(data.Ron, f) },
    }
  }
  save('games.json', { pairs, out }, true)
} else throw Error('labs or games')
