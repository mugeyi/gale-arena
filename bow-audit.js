// Instrument actual WebGL instance matrices using the production drawing path.
// Sample at 120 Hz, including fractional ticks, with both geometry tiers.
import { Vector3, Quaternion } from 'three'
import { probe, point } from './mesh-probe.js'
import { bowDrill, timeline } from './bow-scenes.js'
import { secondGrip } from './bow-pose.js'
import { drawPosition } from './riding-pose.js'
import { advance } from './pose-scenes.js'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { ground } from './sim.js'
const round = (x) => +x.toFixed(6)
const rotation = (m) => new Quaternion().setFromRotationMatrix(m)
const angle = (a, b) => (rotation(a).angleTo(rotation(b)) * 180) / Math.PI
const dir = (m) => new Vector3().setFromMatrixColumn(m, 1).normalize()
function parts(p, k, fine = true) {
  const get = (n) => {
    assert.equal(p[n]?.length, 1, n)
    return p[n][0]
  }
  const suffix = fine ? 'fine' : ''
  return {
    bow: get('arc' + k + suffix),
    sword: get(k === 2 ? 'great' + suffix : 'sabre3'),
    ...(k === 4 ? { shield: get('round4' + suffix) } : {}),
    left: fine ? get('fingers-1') : p.hand[0],
    right: fine ? get('fingers1') : p.hand[1],
    elbow: p.arm1[0],
    elbowR: p.arm1[1],
  }
}
const inspect = (p, k, t) => {
  const sword = p[k === 2 ? 'greatfine' : 'sabre3'][0]
  const shield = p['gear0-1fine'][0]
  const inv = shield.clone().invert().multiply(sword)
  const length = k === 2 ? 1.04 : 0.826
  let gap = 1e5,
    depth = 0
  for (let i = 0; i <= 100; i++) {
    const { x, y, z } = point(inv, 0, (length * i) / 100)
    const r = Math.hypot(y, z)
    gap = Math.min(gap, Math.hypot(x - 0.074, Math.max(0, r - 0.438)))
    if (r < 0.43) depth = Math.max(depth, 0.074 - x)
  }
  return {
    t: round(t),
    gap: round(gap),
    depth: round(depth),
    tip: point(sword, 0, length).toArray().map(round),
  }
}
export async function audit() {
  const render = await probe()
  const rows = []
  for (const k of [2, 4]) {
    const b = bowDrill(k)
    const keys = timeline(k)
    const max = {},
      at = {},
      contacts = [],
      extents = {}
    const take = (key, n, t) => {
      if (!Number.isFinite(n)) throw Error(key)
      if (!(key in max) || max[key] < n) {
        max[key] = n
        at[key] = round(t)
      }
    }
    let prev = null,
      frames = 0
    const length = (keys.again + 12) * 6
    for (let frame = 0; frame <= length; frame++) {
      const t = frame / 6
      advance(b, t)
      const u = b.units[0]
      const q = drawPosition(u, t)
      const p = render(b, t)
      const view = parts(p, k)
      for (const i of [0, 1]) {
        take('upperError', Math.abs(0.311 - new Vector3().setFromMatrixColumn(p.arm0[i], 1).length()), t)
        take('lowerError', Math.abs(0.318 - new Vector3().setFromMatrixColumn(p.arm1[i], 1).length()), t)
        take('joint', point(p.arm1[i], 0, 1).distanceTo(point(i ? view.right : view.left)), t)
      }
      if (q <= (k === 2 ? 0.42 : 0.36)) take('bowGrip', point(view.bow).distanceTo(point(view.left)), t)
      if (q >= 0.36) take('bladeGrip', point(view.sword).distanceTo(point(view.right)), t)
      if (k === 4 && q >= 0.585) take('shieldGrip', point(view.shield).distanceTo(point(view.left)), t)
      if (k === 2 && q >= 0.81)
        take('offGrip', point(view.sword, 0, secondGrip).distanceTo(point(view.left)), t)
      if (frame % 6 === 0) {
        const far = parts(render(b, t, 0, false), k, false)
        for (const key of Object.keys(view)) {
          take(
            'quality',
            Math.max(...far[key].elements.map((v, i) => Math.abs(v - view[key].elements[i]))),
            t,
          )
        }
      }
      if (prev)
        for (const [key, m] of Object.entries(view)) {
          take('advance' + key, point(m).distanceTo(point(prev[key])), t)
          if (!key.startsWith('elbow')) take('degrees' + key, angle(m, prev[key]), t)
        }
      for (const marker of [keys.cut, keys.second])
        if (Math.abs(t - marker) <= 3) {
          const c = inspect(render(b, t, -1), k, t)
          if (Math.abs(t - marker) === 0) contacts.push(c)
          take('penetration', c.depth, t)
        }
      const tip = point(view.sword, 0, k === 2 ? 1.04 : 0.826)
      const extent = (extents.sword ??= { low: 9, high: 0 })
      const y = tip.y - ground(tip.x, tip.z)
      extent.low = Math.min(extent.low, round(y))
      extent.high = Math.max(extent.high, round(y))
      take('bladeLean', Math.abs(dir(view.sword).x), t)
      prev = view
      frames++
    }
    for (const name of [
      'upperError',
      'lowerError',
      'joint',
      'bowGrip',
      'quality',
      'bladeGrip',
      k === 2 ? 'offGrip' : 'shieldGrip',
    ]) {
      assert(max[name] < 0.00002, 'grip or joint drift: ' + name + ' ' + max[name])
    }
    for (const name of ['bow', 'sword', 'left', 'right', 'elbow', 'elbowR'])
      assert(max['advance' + name] < 0.082, name + ' jump')
    assert(max.degreessword < 12 && max.degreesbow < 5)
    assert.equal(contacts.length, 2)
    assert(contacts.every((c) => c.gap < 0.035))
    assert(max.penetration < 0.015 && extents.sword.low > 0.1)
    rows.push({
      k,
      frames,
      keys,
      max: Object.fromEntries(Object.entries(max).map(([key, v]) => [key, round(v)])),
      at,
      contacts,
      extents,
    })
  }
  return rows
}
if (import.meta.main) {
  const rows = await audit()
  if (process.argv.includes('--save'))
    writeFileSync('mounts-v24/bow-pose.json', JSON.stringify(rows, null, 2) + '\n')
  for (const r of rows) {
    console.log(r.k, r.frames)
    console.log(
      Object.entries(r.max)
        .map(([n, v]) => n + ' ' + v + ' @' + r.at[n])
        .join('\n'),
    )
    console.log(r.contacts, r.extents)
  }
}
