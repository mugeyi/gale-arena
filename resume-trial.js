// Standalone fixed-step comparison, shared by Node and the browser.
// start() is the live kernel, not the historical rank comparison player.
import { start } from './rank-trial.js'
import { setup } from './bypass-trial.js'
import { createBattle } from './passage-trial.js'
import { step, report } from './sim.js'
import { archive, restore } from './replay.js'

export const scenarios = {
  pass3: { cuts: [0, 40, 44, 45, 46], start: 1, end: 2399, kind: 1, expected: 150 },
  'return-30': { cuts: [0, 99, 100, 101, 102], start: 101, end: 2399, kind: 0, expected: 211 },
  merge: { cuts: [0, 389, 390, 391, 392], start: 391, end: 600, kind: 1, expected: 468 },
  straight: { cuts: [0, 40, 100, 390], start: 1, end: 2399, kind: 0, expected: 44 },
}
export function make(name, side) {
  if (name === 'pass3') return setup(name, side)
  if (name === 'merge') return createBattle({ seed: 30251, slopes: true }, false, !!side)
  return start(name, side)
}
const json = JSON.stringify
const equal = (a, b) => json(a) === json(b)
const check = (ok, label) => {
  if (!ok) throw Error(label)
}
async function hash(text) {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(raw), (x) => x.toString(16).padStart(2, '0')).join('')
}
const marks = ['rankTurns', 'rankReturn', 'rankMerge', 'bypass']
function stage(b, side, s, status) {
  if (b.tick < s.start || b.tick > s.end) return
  const outside = b.units.filter(
    (u) =>
      u.team === side && u.hp && u.k === s.kind && Math.hypot(u.x - u.cmd.x, u.z - u.cmd.z) >= 1.2,
  )
  if (outside.length) status.stable = null
  else {
    status.first ??= b.tick
    status.stable ??= b.tick
  }
  if (b.tick === s.end) status.off = outside.map((u) => u.idx)
}
function tickState(b, cursor) {
  const row = {
    positions: json(b.units.map((u) => [u.x, u.z, u.hp, u.jam])),
    slots: json(
      b.units.map(
        (u) =>
          u.cmd && [
            u.cmd.group,
            u.cmd.column,
            u.cmd.x,
            u.cmd.z,
            u.cmd.ox,
            u.cmd.oz,
            u.cmd.face,
            u.cmd.mode,
          ],
      ),
    ),
    groups: json(b.groups),
    events: json(b.events.slice(cursor.n)),
  }
  cursor.n = b.events.length
  return row
}
function compare(a, b, t, first) {
  for (const key in a) if (a[key] !== b[key]) first[key] ??= t
}
// Reproduce the old serialization after the fix without using a second
// simulator. Recorded before-fix hashes are checked independently.
export function encode(b, old = false) {
  const file = archive(b)
  if (old) delete file.movementVersion
  return json(file)
}
export async function exercise(name, side, old = false, save) {
  const spec = scenarios[name],
    a = make(name, side)
  const rows = [],
    status = {},
    trigger = {},
    cuts = {},
    events = { n: 0 }
  const runs = spec.cuts.map((cut) => ({
    cut,
    b: make(name, side),
    cursor: { n: 0 },
    first: {},
    arrival: {},
  }))
  // Independently advance every branch to its stop. A branch is replaced by
  // the restored world before it is allowed to simulate the following step.
  for (let t = 0; ; t++) {
    if (t > 0 && !a.result) step(a)
    if (t === a.tick) {
      for (const k of marks) if (a[k]) trigger[k] ??= t
      stage(a, side, spec, status)
      rows.push(tickState(a, events))
    }
    for (const r of runs) {
      if (t > 0 && r.b.result) continue
      if (t > 0) step(r.b)
      if (t === r.cut) {
        const text = encode(r.b, old)
        const input = JSON.parse(text)
        if (save) save(name, side, t, text)
        r.b = restore(input).b
        check(
          r.b.tick === t && equal(report(r.b), report(a)) && equal(r.b.groups, a.groups),
          'restore at ' + t,
        )
        check(encode(r.b, old) === text, 'round trip at ' + t)
        r.fileHash = await hash(text)
        r.flags = marks.filter((k) => input[k])
        r.version = input.movementVersion ?? null
        r.history = equal(r.b.passes ?? [], a.passes ?? [])
      }
      if (t === r.b.tick) {
        const row = tickState(r.b, r.cursor)
        if (t >= r.cut) {
          if (a.tick === t) compare(rows[t], row, t, r.first)
          else r.first.length ??= t
        }
        stage(r.b, side, spec, r.arrival)
      }
    }
    if (a.result && runs.every((r) => r.b.result)) break
    if (t > 2400) throw Error('simulation did not terminate')
  }
  check(status.stable === spec.expected, 'continuous arrival ' + name)
  const finish = async (b) => ({
    result: b.result,
    events: b.events.length,
    eventHash: await hash(json(b.events)),
    report: await hash(json(report(b))),
    archive: await hash(encode(b, old)),
  })
  const baseline = await finish(a)
  for (const r of runs) {
    const final = await finish(r.b)
    if (r.b.tick !== a.tick) r.first.length = Math.min(r.b.tick, a.tick) + 1
    const first = Object.values(r.first)
    const same = equal(final, baseline) && equal(r.arrival, status) && !first.length
    cuts[r.cut] = {
      fileHash: r.fileHash,
      version: r.version,
      flags: r.flags,
      restored: true,
      history: r.history,
      firstDifference: first.length ? Math.min(...first) : null,
      byField: r.first,
      arrival: r.arrival,
      same,
      final,
    }
    if (!old)
      check(same && r.history && r.version === 1, name + ' continuation mismatch at ' + r.cut)
  }
  return {
    name,
    side,
    trigger,
    arrival: status,
    baseline,
    path: await hash(rows.map((row) => Object.values(row).join('|')).join('\n')),
    cuts,
  }
}
