// Count riders stuck behind a friendly rather than waiting at their destination.
// The control preserves the pre-fix simulator for an isolated comparison.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { plans, presets } from './orders.js'
import * as current from './sim.js'
import * as control from './ride-v22/experiments/pre-lane/sim.js'
const rows = []
const round = (n) => +n.toFixed(3)
for (const reserve of [false, true])
  for (const trial of ['before', 'after']) {
    const { init, step, hz } = trial === 'before' ? control : current
    const source = JSON.parse(
      readFileSync(
        'ride-v22/' + (trial === 'before' ? 'experiments/pre-lane/' : '') + 'traffic-v22.json',
      ),
    ).rows
    assert.equal(source.length, 24)
    const games = []
    for (const { seed, i, j, field, result } of source) {
      const trialSeed = reserve ? { 17: 1621, 53: 1901, 901: 2029, 2027: 3449 }[seed] : seed
      const b = init(trialSeed, plans[i], plans[j], presets[field])
      const riders = b.units
        .filter((u) => u.k === 3)
        .map((u) => ({ u, since: 0, delay: 0, far: 0, slow: 0, da: 0 }))
      const m = {
        steps: 0,
        slow: 0,
        far: 0,
        window: 0,
        stuck: 0,
        queued: 0,
        waiting: 0,
        waiting2: 0,
        drive: 0,
        speed: 0,
        all: 0,
        total: 0,
        worst: 0,
        farQueue: 0,
        frontHorse: 0,
        pass: 0,
        pressure: 0,
        attacks: 0,
        charges: 0,
        holding: 0,
        still: 0,
        long: 0,
        peak: 0,
        flip: 0,
        rot: 0,
        intersect: 0,
        under: 0,
      }
      let worst = null
      const per = new Set()
      while (!b.result) {
        step(b)
        for (const r of riders) {
          const { u } = r
          if (!u.hp) continue
          const speed = Math.hypot(u.vx, u.vz)
          m.total++
          m.all += speed
          let block = null,
            gap = Infinity
          const fx = u.sign * Math.cos(u.a),
            fz = u.sign * Math.sin(u.a)
          for (const v of b.units) {
            if (!v.hp || u === v) continue
            const x = v.x - u.x,
              z = v.z - u.z,
              d = x * x + z * z
            if (d < (u.r + v.r - 0.1) ** 2) m.intersect++
            if (d < (u.r + v.r - 0.3) ** 2) m.under++
            if (v.team !== u.team) {
              gap = Math.min(gap, d)
              continue
            }
            if (d > 5.76 || (block && block.d <= d)) continue
            if (x * fx + z * fz > 0 && Math.abs(fx * z - fz * x) < u.r + v.r + 0.2) block = { v, d }
          }
          const attacking = u.cmd?.mode === 'attack'
          if (gap >= 9 && gap <= 144) {
            m.steps++
            m.speed += speed
            m.drive += u.wanted
          }
          const delta = Math.atan2(Math.sin(u.a - u.pa), Math.cos(u.a - u.pa))
          if (Math.abs(delta) > 0.1) {
            if (Math.abs(r.da) > 0.1 && r.da * delta < 0) m.flip++
            m.rot++
          }
          r.da = delta
          // Ignore the rider's requested speed and heading. Count any long low-speed
          // spell outside contact range, even if it is turning or has no blocker ahead.
          if (attacking && speed < 0.5 && gap > 2.95 ** 2) {
            m.still++
            if (++r.slow >= hz) m.long++
            m.peak = Math.max(m.peak, r.slow)
          } else r.slow = 0
          const slow = speed < 0.5 && u.wanted >= 1 && attacking
          if (gap > 16 && slow) r.far++
          else r.far = 0
          if (r.far >= hz) m.farQueue++
          const inRange = gap > 2.95 ** 2 && gap < 3.4 ** 2
          if (inRange) m.window++
          if (gap >= 9 && gap <= 144 && slow) m.slow++
          if (slow && gap > 16) m.far++
          if (u.jam > 20 && u.kit) m.pressure++
          if (slow && inRange) {
            m.stuck++
            if (block) {
              m.queued++
              per.add(u.id)
              if (block.v.k === 3) m.frontHorse++
            }
            if (u.passUntil >= b.tick) m.pass++
          }
          // Count consecutive ticks in the blind spot, with a friendly in the way.
          if (slow && inRange && block) {
            if (++r.since >= hz) m.waiting++
            if (r.since >= 2 * hz) m.waiting2++
            if (r.since > m.worst) {
              m.worst = r.since
              worst = {
                tick: b.tick,
                u: u.id,
                block: block.v.id,
                distance: round(Math.sqrt(gap)),
                speed: round(speed),
                wanted: u.wanted,
              }
            }
          } else r.since = 0
          // Prevent a change that just pushes the problem across a bin boundary.
          if (slow && gap > 2.95 ** 2 && block) {
            if (++r.delay >= hz) m.holding++
          } else r.delay = 0
        }
      }
      for (const e of b.events)
        if (e[4] > 0 && b.units[e[2]]?.k === 3) {
          m.attacks++
          m.charges += +e[1].startsWith('charge')
        }
      if (!reserve) assert.deepEqual(b.result, result)
      games.push({ i, j, field, seed: trialSeed, m, worst, riders: per.size, result: b.result })
    }
    const total = Object.fromEntries(
      Object.keys(games[0].m).map((k) => [k, games.reduce((s, r) => s + r.m[k], 0)]),
    )
    total.worst = Math.max(...games.map((g) => g.m.worst))
    total.peak = Math.max(...games.map((g) => g.m.peak))
    const summary = {
      trial,
      riders: games.reduce((s, g) => s + g.riders, 0),
      ...total,
      mid: round(total.speed / total.steps),
      mean: round(total.all / total.total),
    }
    rows.push({ reserve, summary, games })
    console.log(
      'trial',
      trial,
      'raw',
      summary.stuck,
      'trail',
      summary.waiting,
      'trail2',
      summary.waiting2,
      'all',
      summary.holding,
      'max',
      summary.worst,
      'far',
      summary.farQueue,
      'mid',
      summary.mid,
      'allMean',
      summary.mean,
      'charges',
      summary.charges,
      'attacks',
      summary.attacks,
    )
  }
writeFileSync('ride-v22/queues.json', JSON.stringify(rows, null, 2) + '\n')
