// Render identical paths using the two hoof cycles. A stance sample counts
// only if the shoe is within 5 mm of the terrain at both ends of the interval.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { probe, point } from './mesh-probe.js'
import { chapters, practice } from './ride-scenes.js'
import { advance } from './pose-scenes.js'
import { ground, report } from './sim.js'
import { recording } from './replay.js'
import { stepView, seekView } from './view-motion.js'
const draw = await probe(),
  fps = 120
const summary = (values) => {
  values.sort((a, b) => a - b)
  const fmt = (x) => +x.toFixed(5)
  return {
    samples: values.length,
    mean: fmt(values.reduce((x, y) => x + y, 0) / values.length),
    p95: fmt(values[Math.ceil(values.length * 0.95) - 1]),
    max: fmt(values.at(-1)),
  }
}
const capture = (b, t, old = false, high = false) => {
  const rig = draw(old ? { ...b, ruleset: 0 } : b, t, 0, high)
  const shoes = rig.hoof.slice(0, 4).map((m) => {
    const p = point(m, 0, -0.135, 0)
    p.y -= ground(p.x, p.z)
    return p
  })
  assert.equal(shoes.length, 4)
  return shoes
}
const track = (get, length, old) => {
  const slips = [],
    steps = [],
    heights = []
  let prev = null,
    contacts = 0
  for (let n = 0; n <= length; n++) {
    const t = n / 6,
      b = get(t)
    const feet = capture(b, t, old)
    feet.forEach((p, j) => {
      heights.push(p.y)
      if (prev) {
        const before = prev[j]
        const dist = Math.hypot(p.x - before.x, p.z - before.z)
        if (Math.abs(p.y) < 0.005 && Math.abs(before.y) < 0.005) slips.push(dist * fps)
        if (p.y < 0.005 && before.y >= 0.005) contacts++
        steps.push(p.distanceTo(before))
      }
    })
    prev = feet
  }
  return { stanceSpeed: summary(slips), delta: summary(steps), lift: summary(heights), contacts }
}
const constant = []
for (const speed of [0.6, 1, 2.2, 4.8, 6.35, 8.2]) {
  const b = practice(chapters.find((c) => c.name === 'charge'))
  // Synthetic straight track, no collisions or orders. The same terrain,
  // duration, body, clock, and screen sampling are used by both cycles.
  const at = (t) => {
    const u = b.units[0]
    b.tick = Math.ceil(t)
    u.path = (speed * b.tick) / 20
    u.x = -42 + u.path
    u.px = u.x - speed / 20
    u.vx = speed
    u.vz = 0
    u.pz = u.z = 0
    return b
  }
  const row = { speed, before: track(at, 600, true), after: track(at, 600, false) }
  constant.push(row)
  console.log(
    speed,
    'm/s',
    row.before.stanceSpeed.mean,
    row.after.stanceSpeed.mean,
    'steps',
    row.before.contacts,
    row.after.contacts,
  )
  assert(row.after.stanceSpeed.mean < row.before.stanceSpeed.mean * 0.3)
}
const live = []
for (const scene of chapters.filter((c) => c.k === 3)) {
  const run = (old) => {
    const b = practice(scene)
    const value = track((t) => advance(b, t), 6 * (scene.tick + scene.after), old)
    return { value, simulation: JSON.stringify(report(b)) }
  }
  const a = run(true),
    b = run(false)
  assert.equal(a.simulation, b.simulation)
  console.log(scene.name, a.value.stanceSpeed.mean, b.value.stanceSpeed.mean, b.value.delta.max)
  assert(b.value.stanceSpeed.mean < a.value.stanceSpeed.mean)
  live.push({ name: scene.name, before: a.value, after: b.value })
}
const replay = []
for (const name of ['charge', 'wheel', 'return']) {
  const b = practice(chapters.find((c) => c.name === name))
  const tape = recording(b)
  for (let n = 1; n <= 120; n++) {
    stepView(b)
    tape.save(b)
    if (![12, 29, 61, 73, 89, 113].includes(n)) continue
    const restored = seekView(tape, n)
    const t = n - 0.43
    const feet = capture(b, t)
    assert.deepEqual(capture(b, t, false, true), feet)
    assert.deepEqual(capture(restored, t), feet)
    replay.push({ name, t })
  }
}
writeFileSync('ride-v22/gait.json', JSON.stringify({ fps, constant, live, replay }, null, 2) + '\n')
