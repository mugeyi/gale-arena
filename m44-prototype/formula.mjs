import { account, cap } from './load.js'
import { verifyProgram } from '../program.js'
import { validate } from '../orders.js'
import { plans } from './inputs.mjs'
import assert from 'node:assert/strict'
const fixed = (x) => (Math.sign(x) * Math.round(Math.abs(x) * 1e7)) / 1e7 || 0
export function checks() {
  const base = { top: 8.2, s0: 0, s1: 0, w: 0, drive: 0, forward: 0, actual: 0, D: 9000, q: 39, gap: 7 }
  const go = (p) => account({ ...base, ...p }, fixed)
  const limits = [8.2, 7.45, 5.3].map((v) => [5000, 10000].map((d) => fixed(cap(v, d))))
  assert.deepEqual(limits, [
    [8.2, 6.56],
    [7.45, 5.96],
    [5.3, 4.24],
  ])
  assert.equal(go({}).nextQ, 40)
  assert.equal(go({}).rest, 0)
  assert.equal(go({ q: 40 }).rest, 32)
  for (const bad of [{ attack: true }, { exit: true }, { hurt: true }, { gap: 6 }, { w: 3 }, { actual: 3 }])
    assert.equal(go({ q: 40, ...bad }).nextQ, 0)
  const recover = [0, 1].map((v) => {
    let D = 9000,
      q = 0
    for (let i = 0; i < 120; i++) {
      const r = go({ q, D, w: v, s0: v, s1: v, actual: v, drive: v, forward: v })
      D = r.nextD
      q = r.nextQ
    }
    return 9000 - D
  })
  assert.deepEqual(recover, [2560, 960])
  const drive = (v) => go({ w: v, s1: v, drive: v, forward: v, actual: v })
  assert.equal(drive(8.2).cruise, 24)
  assert.equal(drive(8.2).ramp, 520)
  assert.equal(drive(4.92).cruise, 0)
  assert.equal(drive(2.87).ramp, 0)
  assert.equal(go({ forward: 9, actual: 9 }).nextD, 9000)
  const me = 'me.mountLoad',
    local = {
      name: 'L',
      rules: [{ group: '*', mode: 'attack', if: me, quota: 2, priority: 'me.quietTicks' }],
    }
  validate(local, true, true, true, true)
  assert.throws(() => validate(local))
  assert.throws(() => validate(plans.F))
  for (const ifExpr of ['it.mountLoad', ['sum', 'allies', 'it.quietTicks'], ['sum', 'enemies', me]])
    assert.throws(() => verifyProgram({ rules: [{ if: ifExpr }] }, true, true, true, true))
  assert.throws(() => verifyProgram({ program: [['m0', me]], rules: [] }, true, true, true, true))
  return { limits, recover, firstRest: 41, scope: 'me only in if/priority', blocked: true }
}
