// Diagnostic only. Observe the actual overlapping pairs before separation,
// once per pair per tick, even if several solver passes resolve that pair.
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const baseline = JSON.parse(readFileSync('passage-before.json'))
const spec = baseline.cases.find((row) => row.index === 95)
let tick = 0
const contacts = {}
const probe = registerHooks({
  load(url, context, next) {
    const file = next(url, context)
    if (url === new URL('./sim.js', import.meta.url).href) {
      const line = 'if (d >= r) continue'
      const src = file.source.toString()
      assert.equal(src.split(line).length, 2)
      file.source = src.replace(line, line + '; globalThis.observePair(u,v,x,z)')
    }
    return file
  },
})
globalThis.observePair = (u, v, x, z) => {
  if (tick < spec.join || u.team || v.team || ![31, 23].includes(u.id)) return
  if (Math.hypot(u.x - u.cmd.x, u.z - u.cmd.z) < 1.2) return
  const id = [u.id, v.id, v.k, v.cmd.group].join('/')
  const c = (contacts[id] ??= { touch: new Set(), opposed: new Set() })
  c.touch.add(tick)
  if ((u.x - u.cmd.x) * x + (u.z - u.cmd.z) * z > 0) c.opposed.add(tick)
}
const { createBattle, end } = await import('./passage-trial.js')
const { step, report } = await import('./sim.js')
probe.deregister()
const b = createBattle(spec, true)
for (tick = 1; tick <= end; tick++) {
  step(b)
  if (tick >= spec.join) {
    const u = b.units[31]
    assert.ok(!u.contact && !u.wind)
  }
}
delete globalThis.observePair
assert.equal(
  createHash('sha256')
    .update(JSON.stringify(report(b)))
    .digest('hex'),
  spec.state600,
)
const ranges = (ticks) => {
  const a = []
  for (const t of ticks) {
    if (a.at(-1)?.[1] === t - 1) a.at(-1)[1] = t
    else a.push([t, t])
  }
  return a
}
const summary = Object.fromEntries(
  Object.entries(contacts).map(([key, { touch, opposed }]) => [
    key,
    [touch.size, opposed.size, ranges(touch), ranges(opposed)],
  ]),
)
assert.deepEqual(summary, baseline.solverContacts)
const [guard, bow, pike] = [14, 43, 31].map((i) => b.units[i])
const gap = Math.hypot(guard.x - bow.x, guard.z - bow.z) - guard.r - bow.r
assert.ok(gap < 2 * pike.r)
console.log(
  'PASS original contacts and state. Step 600 gap',
  gap.toFixed(3),
  'required',
  2 * pike.r,
)
