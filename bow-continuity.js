import { probe, point } from './mesh-probe.js'
import { writeFileSync } from 'node:fs'
import { bowDrill, timeline } from './bow-scenes.js'
import { stepView, seekView } from './view-motion.js'
import { plans, presets } from './orders.js'
import { init, report } from './sim.js'
import { recording } from './replay.js'
import { drawPosition } from './riding-pose.js'
import { advance } from './pose-scenes.js'
import assert from 'node:assert/strict'
const draw = await probe(),
  round = (x) => +x.toFixed(6)
const metrics = (m, k) => {
  const take = (n) => {
    assert.equal(m[n]?.length, 1, n)
    return m[n][0]
  }
  return {
    left: take('fingers-1'),
    right: take('fingers1'),
    blade: take(k === 2 ? 'greatfine' : 'sabre3'),
    bow: take('arc' + k + 'fine'),
    ...(k === 4 ? { shield: take('round4fine') } : {}),
    forearm: m.arm1[1],
    forearmL: m.arm1[0],
  }
}
const shifts = []
function check(b, from, to, mode, atTick) {
  let last = null,
    peak = 0,
    where,
    item,
    lock
  const u = b.units[0],
    k = u.k
  for (let i = from * 6; i <= to * 6; i++) {
    const t = i / 6
    if (b.tick < Math.ceil(t)) stepView(b)
    if (u.change?.cancel) {
      lock ??= drawPosition(u, t)
      if (t >= u.dead) assert.equal(drawPosition(u, t), drawPosition(u, u.dead))
    }
    const y = metrics(draw(b, t), k)
    if (last)
      for (const part in y) {
        const d = point(y[part]).distanceTo(point(last[part]))
        if (d > peak) {
          peak = d
          where = round(t)
          item = part
        }
      }
    last = y
  }
  if (mode === 'move') assert.equal(u.animEnd, -100)
  else assert(u.dead && lock !== undefined)
  shifts.push({ k, mode, atTick, peak: round(peak), where, item })
}
for (const k of [2, 4]) {
  const t = timeline(k)
  for (const base of [t.draw, t.stow]) {
    for (const dt of [1, 6, 9, 13, 16]) {
      const tick = base + dt
      const b = advance(bowDrill(k), tick)
      const u = b.units[0],
        v = b.units[2]
      b.arrows.push({
        id: v.id,
        sx: v.x,
        sz: v.z,
        x: u.x,
        z: u.z,
        start: tick - 2,
        end: tick + 1,
        power: 250,
      })
      check(b, tick, tick + 20, base === t.draw ? 'fall-draw' : 'fall-back', tick)
    }
  }
  for (const action of [t.shoot, t.cut]) {
    const start = action === t.shoot ? 0 : action - (k === 2 ? 8 : 6)
    for (let i = start + 1; i < action; i++) {
      const b = advance(bowDrill(k), i)
      const u = b.units[0]
      assert(u.wind)
      // Interrupt the presentation at each possible phase, not only at
      // one particular alignment with the half-second decision grid.
      const cmd = { ...u.cmd, mode: 'move', x: -18, z: 0 }
      u.cmd = cmd
      b.plans[0] = {
        name: 'away',
        rules: [{ group: k === 2 ? 'bow' : 'rider', mode: 'move', at: [-18, 0] }],
      }
      check(b, i, i + 6, 'move', i)
    }
  }
}
const rewinds = []
for (const [i, j, id, marks] of [
  [2, 2, 45, [219, 222, 225, 229, 231, 232, 249]],
  [0, 1, 26, [374, 385, 390, 404, 416, 521, 540, 555, 690, 695, 707]],
  [0, 1, 43, [275, 285, 298, 314, 522, 545, 558]],
]) {
  const counts = i === 2 ? presets.mounted : presets.standard
  const b = init(17, plans[i], plans[j], counts, counts),
    tape = recording(b),
    seen = new Map()
  const view = (v) => {
    const p = metrics(draw(v, v.tick - 0.23, id), v.units[id].k)
    return Object.values(p).flatMap((x) => x.elements)
  }
  while (b.tick < marks.at(-1)) {
    stepView(b)
    tape.save(b)
    if (marks.includes(b.tick)) seen.set(b.tick, { pose: view(b), state: report(b) })
  }
  let error = 0
  for (const tick of marks.slice().reverse().concat(marks)) {
    const v = seekView(tape, tick),
      before = seen.get(tick)
    assert.deepEqual(report(v), before.state)
    const sample = view(v)
    error = Math.max(error, ...sample.map((x, j) => Math.abs(x - before.pose[j])))
  }
  rewinds.push({ i, j, id, marks, error })
}
const summary = ['fall-draw', 'fall-back', 'move'].map((mode) => {
  const list = shifts.filter((v) => v.mode === mode)
  return { mode, count: list.length, max: Math.max(...list.map((v) => v.peak)) }
})
console.log(
  summary,
  rewinds.map((r) => r.error),
  shifts.filter((q) => q.peak > 0.1).slice(0, 8),
)
if (process.argv.includes('--save'))
  writeFileSync(
    'mounts-v24/bow-continuity.json',
    JSON.stringify({ summary, rewinds, shifts }, null, 2) + '\n',
  )
assert(rewinds.every((s) => s.error < 0.00001))
assert(shifts.length === 58 && summary.every((row) => row.max < 0.085))
