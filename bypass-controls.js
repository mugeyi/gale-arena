// Reuse the M4.2 review inputs for non-regression checks.
import { init, step, report } from './sim.js'
import { plans, presets } from './orders.js'
import { blank } from './rank-trial.js'
import { playExample, cases } from './wheel-cases.js'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
export const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
export function controls() {
  const review = JSON.parse(readFileSync('m42-review.json', 'utf8'))
  const horse = init(
    17,
    { name: 'Split', rules: review.mount.rules },
    blank,
    [0, 0, 0, 5, 0],
    [0, 0, 1, 0, 0],
  )
  const v = horse.units[0]
  horse.arrows.push({
    id: 6,
    start: -8,
    end: 1,
    power: 500,
    riding: false,
    sx: v.x + 10,
    sz: v.z,
    x: v.x + 0.57,
    z: v.z,
  })
  const checks = {
    contact: [init(4, plans[2], plans[8], presets.standard), 601],
    remountOrder: [horse, 600],
    peel: [playExample(cases[0], true), 1100],
    kite: [init(8681, plans[9], plans[11], presets.infantry), 760],
  }
  const out = {}
  for (const [name, [b, end]] of Object.entries(checks)) {
    const digest = createHash('sha256')
    let kiteSteps = 0,
      detachedSteps = 0,
      stable = null
    for (let t = 1; t <= end && !b.result; t++) {
      step(b)
      const us = b.units.filter((u) => u.hp && !u.team)
      kiteSteps += us.filter((u) => u.cmd?.mode === 'kite').length
      detachedSteps += us.filter(
        (u) => u.k === 3 && u.cmd?.mode === 'move' && u.cmd.group >= 4,
      ).length
      digest.update(JSON.stringify(us.map((u) => [u.idx, u.x, u.z, u.cmd?.group, u.jam, u.hp])))
      if (name === 'remountOrder' && t >= 81)
        stable =
          v.cmd.group === 1 && Math.hypot(v.x - v.cmd.x, v.z - v.cmd.z) < 1.2 ? (stable ?? t) : null
    }
    out[name] = {
      tick: b.tick,
      kiteSteps,
      detachedSteps,
      stable,
      path: digest.digest('hex'),
      report: sha(report(b)),
    }
  }
  return out
}
