// Same control courses as ride-study.js. Save all 20 Hz samples, including
// lance pitch state, speed requested by steering, and actual ground speed.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { init, step, hz } from './sim.js'
import { roles } from './orders.js'
import { actual } from './conditions.js'
import { bowRules, mountRules } from './cavalry.js'
export function tracks(mask) {
  const round = (x) => +x.toFixed(3)
  const mean = (xs) => round(xs.reduce((s, n) => s + n, 0) / Math.max(1, xs.length))
  const idle = { name: 'idle', rules: [{ group: 'rider', mode: 'hold', at: [0, 0] }] }
  const attack = { name: 'advance', rules: [{ group: '*', mode: 'attack' }] }
  const only = (k) => Array.from({ length: 5 }, (_, i) => +(i === k))
  const single = (k, kind) => {
    const turn = kind === 'turn',
      engage = kind === 'engage'
    const red = engage
      ? attack
      : {
          name: 'track',
          rules: [
            { group: roles[k], mode: 'move', at: [50, 0], until: turn ? 3.5 : 120 },
            { group: roles[k], mode: 'move', at: [-22, 42] },
          ],
        }
    const b = init(17, red, idle, only(k), only(0), false, false, true, true, false, mask),
      u = b.units[0],
      v = b.units[2]
    Object.assign(u, { x: -44, z: 0 })
    Object.assign(v, { x: engage ? 0 : 61, z: 0 })
    Object.assign(b.units[1], { x: -56, z: -32 })
    const track = [],
      samples = {},
      times = {}
    let first = null
    if (turn) {
      const base = single(k, 'line')
      red.rules[1].at[0] = -44 + base.samples['3.5s'].path
    }
    for (let t = 1; t <= 210; t++) {
      step(b)
      const speed = round(actual(u))
      const a = {
        tick: t,
        speed,
        path: round(u.path),
        yaw: round(u.a),
        run: round(u.run),
        wind: u.wind,
        level: u.level ?? 0,
        intended: u.wanted,
        forward: u.forward ?? 0,
        gap: round(Math.hypot(u.x - v.x, u.z - v.z)),
      }
      track.push(a)
      if (t % 10 === 0 && t <= 120) samples[t / hz + 's'] = a
      if (!engage && !turn)
        for (const at of [10, 20, 40]) if (!times[at] && u.path >= at) times[at] = t / hz
      const hit = b.events.find((e) => e[2] === 0 && e[4] > 0)
      if (hit && !first) first = { ...a, attack: hit[1], damage: hit[4] }
    }
    const corner = track.slice(70, 110)
    return {
      k,
      kind,
      track,
      samples,
      times,
      first,
      cruise: mean(track.slice(70, 100).map((v) => v.speed)),
      ...(turn
        ? {
            min: Math.min(...corner.map((v) => v.speed)),
            turnMean: mean(corner.map((v) => v.speed)),
            to80: round((corner.find((v) => v.yaw >= (Math.PI * 4) / 9)?.tick - 70) / hz),
          }
        : {}),
    }
  }
  const singleRuns = [0, 1, 2, 3, 4].flatMap((k) =>
    ['line', 'turn', ...(k === 3 ? ['engage'] : [])].map((role) => single(k, role)),
  )

  return singleRuns
}
const before = tracks(bowRules)
const after = tracks(mountRules)
const v22 = JSON.parse(readFileSync('research/speed-v22.json')).singleRuns
for (const row of after) {
  const { k, kind, cruise, first, min, turnMean, to80, track, times } = row
  const prior = before.find((r) => r.kind === kind && r.k === k)
  const old = v22.find((r) => r.kind === kind && r.k === k)
  if (old) for (const key of ['turnMean', 'min', 'to80', 'times']) assert.deepEqual(row[key], old[key])
  if (kind !== 'engage') assert.deepEqual(row, prior)
  if (kind === 'engage') {
    assert.deepEqual(track.slice(0, first.tick), prior.track.slice(0, first.tick))
    assert.equal(first.speed, 8.2)
    assert.equal(first.level, 11)
    assert.equal(first.damage, old.first.damage)
  }
  if (kind === 'line' && k === 3) {
    assert.equal(cruise, 8.2)
    assert.equal(track.find((x) => x.level === 11).tick, 33)
  }
  console.log(k, kind, cruise, min, turnMean, to80, times[40], first?.tick)
}
const path = 'mounts-v24/tracks.json'
const data = { before, after }
if (process.argv.includes('--check')) assert.deepEqual(JSON.parse(readFileSync(path)), data)
else writeFileSync(path, JSON.stringify(data) + '\n')
