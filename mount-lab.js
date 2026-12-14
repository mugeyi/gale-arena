// Field tests use the main engine and orders. Only the initial positions,
// starting inventory, seed, or order named in each pair differ. Stop at
// the first casualty among the two participants, not a commander victory.
import { writeFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { init, step, report } from './sim.js'
import { roles } from './orders.js'
import { mountRules } from './cavalry.js'
import { mountDrill } from './mount-scenes.js'
const digest = (v) => createHash('sha256').update(v).digest('hex')
const rounded = (n) => +n.toFixed(4)
function round(test, redFirst) {
  const { k, other, d, variant, seed, mode } = test
  const army = (j) => Array.from({ length: 5 }, (_, i) => +(i === j))
  const plan = (unit, m, policy) => ({
    name: '现场' + unit,
    rules: [
      {
        group: roles[unit],
        mode: m,
        ...(policy ? { kitPolicy: policy } : {}),
        ...(m === 'kite' ? { range: 12 } : {}),
      },
    ],
  })
  const policy = variant.startsWith('prefer') ? variant : 'auto'
  const a = plan(k, mode, policy),
    c = plan(other, 'attack')
  const b = init(
    seed,
    redFirst ? a : c,
    redFirst ? c : a,
    army(redFirst ? k : other),
    army(redFirst ? other : k),
    false,
    false,
    true,
    true,
    false,
    mountRules,
  )
  const u = b.units[redFirst ? 0 : 2],
    v = b.units[redFirst ? 2 : 0]
  for (const actor of [u, v]) Object.assign(actor, { x: (-actor.sign * d) / 2, z: 0 })
  if (variant === 'primaryOnly') u.secondary = false
  if (variant === 'ready') {
    u.kit = 1
    u.buckler = k === 3 || k === 4
  }
  let cursor = 0
  const data = {
    first: 0,
    fall: 0,
    up: 0,
    shots: 0,
    shotHits: 0,
    cuts: 0,
    primary: 0,
    sword: 0,
    back: 0,
    charge: 0,
    horseDamage: 0,
    opening: 0,
    damage: 0,
    received: 0,
    firstDamage: 0,
    firstType: null,
  }
  while (!b.result && b.tick < 600 && u.hp && v.hp) {
    const before = v.hp,
      hp = u.hp,
      horse = b.mounts[v.mount]?.hp ?? 0
    step(b)
    data.damage += before - v.hp
    data.received += hp - u.hp
    data.horseDamage += horse - (b.mounts[v.mount]?.hp ?? 0)
    if (b.tick === 100) data.opening = data.damage
    for (; cursor < b.events.length; cursor++) {
      const [tick, kind, id, to, n, , , h] = b.events[cursor]
      if (id !== u.id) continue
      if (kind === 'fire') data.shots++
      if (kind === 'sword-ready') data.sword++
      if (kind === 'bow-ready' || kind === 'lance-ready') data.back++
      if (!n && !h) continue
      if (!data.first) {
        data.first = tick
        data.firstDamage = n || h
        data.firstType = kind
      }
      if (kind.startsWith('charge')) data.charge++
      if (kind.startsWith('cut')) data.cuts++
      else if (kind.startsWith('arrow')) data.shotHits++
      else data.primary++
    }
  }
  assert(!b.result)
  if (b.tick < 100) data.opening = data.damage
  return {
    ...data,
    fighterHp: u.hp,
    targetHp: v.hp,
    fall: u.fall || 0,
    up: u.up || 0,
    tick: b.tick,
    foeFall: v.fall || 0,
    result: u.hp && !v.hp ? 'win' : !u.hp && v.hp ? 'loss' : !u.hp && !v.hp ? 'joint' : 'open',
  }
}
function study(options) {
  const a = round(options, true)
  assert.deepEqual(round(options, false), a)
  return { ...options, ...a }
}
const pairs = []
for (const other of [0, 1, 3])
  for (const d of [1.4, 1.76, 2.4, 3.5, 8.5, 14, 28])
    for (const variant of ['primaryOnly', 'auto', 'preferPrimary', 'preferSidearm', 'ready'])
      pairs.push(study({ k: 3, other, mode: 'attack', seed: 17, d, variant }))
const ranged = []
const seeds = Array.from({ length: 24 }, (_, i) => 10003 + 113 * i)
for (const k of [2, 4])
  for (const other of [0, 1, 3])
    for (const d of [1.4, 7, 19, 28])
      for (const mode of ['attack', 'kite'])
        for (const variant of ['primaryOnly', 'auto', 'preferPrimary', 'preferSidearm'])
          for (const seed of seeds) ranged.push(study({ k, other, mode, seed, d, variant }))
function charge(gap) {
  const [mounted, wall] = structuredClone(mountDrill('unseat').plans)
  wall.rules[0].gap = gap
  const b = init(17, mounted, wall, [0, 0, 0, 1, 0], [0, 3, 0, 0, 0]),
    u = b.units[0]
  Object.assign(u, { x: -18, z: 0 })
  b.units.slice(2, 5).forEach((v, n) => Object.assign(v, { x: 0, z: (n - 1) * gap }))
  const row = { gap, levelled: null, crest: 0, first: null }
  while (b.tick < 175 && u.hp) {
    step(b)
    const velocity = Math.hypot(u.vx, u.vz)
    if (!row.first) row.crest = Math.max(row.crest, rounded(velocity))
    if (!row.levelled && u.level === 11)
      row.levelled = {
        tick: b.tick,
        distance: rounded(Math.abs(u.x - b.units[3].x)),
        speed: rounded(velocity),
      }
    const hit = b.events.find((e) => e[2] === 0 && (e[4] || e[7]))
    if (hit && !row.first)
      row.first = {
        tick: b.tick,
        kind: hit[1],
        damage: hit[4],
        formed: b.units.filter((v) => v.braced).length,
        speed: rounded(velocity),
      }
  }
  return { ...row, hp: u.hp, fall: u.fall, up: u.up, report: digest(JSON.stringify(report(b))) }
}
const line = [charge(1.2), charge(3.2)]
console.log('contact', line)
const stamp = Object.fromEntries(
  [
    'mount-lab',
    'mount-scenes',
    'mounts',
    'mount-contact',
    'cavalry',
    'sim',
    'orders',
    'conditions',
    'program',
    'local',
    'terrain',
  ].map((n) => [n, digest(readFileSync(n + '.js'))]),
)
const evidence = { stamp, seeds, pairs, ranged, line }
const path = 'mounts-v24/lab.json'
if (process.argv.includes('--check')) assert.deepEqual(JSON.parse(readFileSync(path)), evidence)
else writeFileSync(path, JSON.stringify(evidence) + '\n')
console.log('PASS', pairs.length, ranged.length, 'paired encounters with opposite deployments')
