import { readFileSync, writeFileSync } from 'node:fs'

import { measure, point, probe } from './mesh-probe.js'
import { clips, duel, advance } from './pose-scenes.js'
import { restore } from './replay.js'
import { ground } from './sim.js'

const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]))
const angle = (a, b) =>
  (Math.acos(Math.min(1, Math.max(-1, a[4] * b[4] + a[5] * b[5] + a[6] * b[6]))) * 180) / Math.PI
const max = (list) => Math.max(0, ...list)
const range = (list) => Math.max(...list) - Math.min(...list)
const log = process.argv.includes('--trace')
function distanceToDisk(k, gear, shield, old) {
  const m = shield.clone().invert().multiply(gear)
  let distance = Infinity
  const length = k === 0 ? 0.933 : k === 1 ? 2.361 : 2.811
  for (let i = 0; i <= 200; i++) {
    const f = i / 200
    const p = point(m, k === 0 ? 0.152 * f * (old ? f : 1) : 0, f * length)
    distance = Math.min(distance, Math.hypot(p.x - 0.08, Math.max(0, Math.hypot(p.y, p.z) - 0.435)))
  }
  return distance
}
function isInside(k, gear, shield, old) {
  const m = shield.clone().invert().multiply(gear)
  const nodes =
    k === 0
      ? [
          [0, 0],
          ...(old ? [[0.1, 0], [0.729, 0.068]] : []),
          [0.933, 0.152],
        ]
      : [
          [0, 0],
          [k === 1 ? 2.361 : 2.811, 0],
        ]
  let prev
  for (const [a, b] of nodes) {
    const p = point(m, b, a, 0)
    if (prev && (p.x - 0.07) * (prev.x - 0.07) <= 0) {
      const f = (0.07 - prev.x) / (p.x - prev.x)
      const cross = prev.lerp(p, f)
      if (Math.hypot(cross.y, cross.z) < 0.42) return true
    }
    prev = p
  }
  return false
}
function soleGap(parts) {
  const readings = []
  for (let i = 0; i < 2; i++)
    for (const x of [-0.074, 0.174]) {
      const p = parts.shoe ? point(parts.shoe[i], x, -0.083, 0) : point(parts.boot[i], x, -0.4485, 0)
      readings.push(Math.abs(p.y - ground(p.x, p.z)))
    }
  return Math.max(...readings)
}
function stats(series, c, version) {
  const active = series.filter((x) => x.t >= c.tick - (c.k === 3 ? 4 : 6) && x.t <= c.tick)
  const contact = series.find((x) => x.t === c.tick)
  const between = series.map((x, i) => {
    const p = series[i - 1] ?? x
    return {
      t: x.t,
      travel: dist(x.tip, p.tip),
      elbow: dist(x.elbow, p.elbow),
      wrist: dist(x.palm, p.palm),
      deg: angle(x.gear, p.gear),
    }
  })
  const bind = [0, version === 'v20' ? 0.44 : 0.424, 0]
  const hand = max(series.map((x) => dist(x.handle, [0, 0, 0])))
  const left = c.k === 1 ? max(series.map((x) => dist(x.off, bind))) : 0
  let entry = {
    name: c.name,
    frames: series.length,
    hand,
    left,
    slide: range(series.map((x) => x.handle[1])),
    atContact: contact.handle[1],
    reach: contact.palm[0] - Math.min(...active.map((x) => x.palm[0])),
    maxElbow: max(between.map((x) => x.elbow)),
    maxHand: max(between.map((x) => x.wrist)),
    maxRotation: max(between.map((x) => x.deg)),
    maxTip: max(between.map((x) => x.travel)),
    selfCrossings: contact.selfCross === undefined ? null : series.filter((x) => x.selfCross).length,
    crossings: contact.cross === undefined ? null : series.filter((x) => x.cross).length,
    contactGap: contact.visualGap ?? null,
    approachGap: series.find((x) => x.t === c.tick - 4).visualGap ?? null,
    recoverGap: series.find((x) => x.t === c.tick + 4).visualGap ?? null,
    soleIdle:
      contact.sole === undefined ? null : max(series.filter((x) => x.t > c.tick + 11).map((x) => x.sole)),
    upper: max(series.map((x) => x.upper)),
    fore: max(series.map((x) => x.fore)),
    lengthError: max(series.map((x) => Math.abs(Math.hypot(...x.gear.slice(4, 7)) - 1))),
    linkageError: max(series.map((x) => x.rightEnd)),
  }
  if (log) console.log(version, c.name, between.sort((a, b) => b.deg - a.deg).slice(0, 2))
  return entry
}
export async function audit(ver = 'v21') {
  const tape = restore(JSON.parse(readFileSync('trend-901.json'))).tape
  const old = ver === 'v20'
  const draw = await probe(old ? 'v20' : 'now')
  const summary = []
  for (const c of clips) {
    const id = c.id ?? 0
    const b = c.id === undefined ? duel(c) : tape.seek(c.tick - 32)
    const rows = []
    for (let i = -14 * 6; i <= 15 * 6; i++) {
      const t = c.tick + i / 6
      advance(b, t)
      const parts = draw(b, t, id, true)
      const row = measure(b, t, parts, id)
      const k = b.units[id].k
      if (k === 0) row.selfCross = isInside(k, parts.gear01[0], parts['gear0-1fine'][0], old)
      if (c.id === undefined && c.target !== 2) {
        const shield = draw(b, t, 2, true)['gear0-1fine'][0]
        if (i === 0 || i === -24 || i === 24)
          row.visualGap = distanceToDisk(k, parts['gear' + k + '1'][0], shield, old)
        row.cross = isInside(k, parts['gear' + k + '1'][0], shield, old)
        if (k < 3) row.sole = soleGap(parts)
      }
      rows.push(row)
    }
    const event = b.events.find((e) => e[0] === c.tick && e[2] === id)
    if (!event || !/^(strike|charge|brace)/.test(event[1])) throw Error('Missing contact: ' + c.name)
    summary.push({ ...stats(rows, c, ver), event: event.slice(0, 5) })
    if (log) writeFileSync('poses-' + ver + '/' + c.name + '-trace.json', JSON.stringify(rows))
  }
  return summary
}
if (import.meta.main) {
  const ver = process.argv.includes('--before') ? 'v20' : 'v21'
  const summary = await audit(ver)
  console.table(
    summary.map(
      ({ name, hand, left, reach, maxElbow, maxHand, maxRotation, maxTip, crossings, soleIdle }) => ({
        name,
        ...Object.fromEntries(
          Object.entries({
            hand,
            left,
            reach,
            maxElbow,
            maxHand,
            maxRotation,
            maxTip,
            crossings,
            soleIdle,
          }).map(([key, x]) => [key, x === null ? null : +x.toFixed(4)]),
        ),
      }),
    ),
  )
  writeFileSync('poses-' + ver + '/metrics.json', JSON.stringify(summary, null, 2))
}
