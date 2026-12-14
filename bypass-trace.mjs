// Diagnostic-only probes as in passage-contacts.js. No writes to the kernel or baselines.
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const prior = JSON.parse(readFileSync('bypass-before.json', 'utf8'))
const hook = registerHooks({
  load(url, ctx, next) {
    const file = next(url, ctx)
    if (url === new URL('./sim.js', import.meta.url).href) {
      let source = file.source.toString()
      for (const [at, probe] of [
        ['if (!obstacle) return face', 'globalThis.seen(u,obstacle,offset,nearest)'],
        ['if (d >= r) continue', 'if (d < r) globalThis.touch(u,v)'],
        ['// On foot the rider', 'globalThis.intent(u,face)'],
      ]) {
        assert.equal(source.split(at).length, 2)
        source = source.replace(at, probe + '; ' + at)
      }
      file.source = source
    }
    return file
  },
})
const { run } = await import('./bypass-trial.js')
hook.deregister()
let seen = {},
  touch = {},
  intent = {}
globalThis.seen = (u, v, l, d) => {
  seen[u.id] = [v?.id, l, d]
}
globalThis.touch = (u, v) => {
  ;(touch[u.id] ??= new Set()).add(v.id)
}
globalThis.intent = (u, angle) => {
  intent[u.id] = [angle, u.dx, u.dz]
}
const forward = {}
run('pass3', 0, true, (b, us) => {
  const u = us[3]
  assert.deepEqual(
    [
      b.tick,
      u.x,
      u.z,
      ...seen[u.id],
      u.passSide,
      u.passUntil,
      ...intent[u.id],
      [...(touch[u.id] ?? [])],
      Math.hypot(u.vx, u.vz),
      u.path,
      u.jam,
      us.slice(0, 3).map((v) => [v.x, v.z, v.jam]),
    ],
    prior.trace[b.tick - 1],
  )
  seen = {}
  touch = {}
  intent = {}
})
run('forward', 0, true, (b, us) => {
  if (b.tick >= 300)
    for (const i of [6, 8, 9]) {
      const u = us[i],
        rec = (forward[i] ??= { seen: {}, pushed: {}, both: 0, wrong: 0, flip: 0 })
      const id = seen[i]?.[0]
      rec.seen[id] = (rec.seen[id] ?? 0) + 1
      if (touch[i]?.size) {
        rec.both++
        rec.wrong += +!touch[i].has(id)
      }
      for (const j of touch[i] ?? []) rec.pushed[j] = (rec.pushed[j] ?? 0) + 1
      if (rec.last && rec.last !== u.passSide) rec.flip++
      rec.last = u.passSide
    }
  seen = {}
  touch = {}
  intent = {}
})
assert.deepEqual(forward, prior.forward)
globalThis.seen = globalThis.touch = globalThis.intent = () => {}
for (const [left, right] of [
  ['left', 'right'],
  ['slightL', 'slightR'],
]) {
  const a = run(left, 0, false, null, true),
    b = run(right, 0, false, null, true)
  a.frames.forEach(({ x, z }, t) => assert.ok(b.frames[t].x === x && b.frames[t].z === -z))
}
console.log(
  'PASS 2399 steering and separation records, forward contact counts and lateral mirror tracks',
)
