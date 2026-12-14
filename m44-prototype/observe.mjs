import { createHash } from 'node:crypto'
import { travelTime } from '../local.js'
import { observe } from '../sim.js'
import assert from 'node:assert/strict'
export const sha = (x) =>
  createHash('sha256')
    .update(typeof x === 'string' || Buffer.isBuffer(x) ? x : JSON.stringify(x))
    .digest('hex')
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const nearest = (u, enemy) => Math.min(...enemy.map((e) => dist(e, u)))
// Incremental streams keep ordered events and decisions once, with their tick.
export function tracker(b, input) {
  const side = input.side ?? 0,
    labs = input.side == null
  const own = b.units.filter((u) => u.team === side),
    lord = own.at(-1)
  const hist = [],
    witnesses = [],
    marks = {},
    units = {},
    series = [],
    transitions = [],
    examples = {},
    exitState = {}
  const normalized = createHash('sha256'),
    exact = createHash('sha256'),
    foot = createHash('sha256')
  let ev = 0,
    dec = 0,
    prev = '',
    peakWidth = 0,
    high = 0
  const teamOrder = [...own, ...b.units.filter((u) => u.team !== side)]
  const ally = (u) => u.team === side
  const mounts = teamOrder.filter((u) => u.mount != null)
  const dest = {}
  if (labs) {
    const [self] = observe(own, 0, true, 0, b.mounts)
    for (const u of own.filter((u) => u.mounted)) {
      const me = self.find((a) => a.id === u.id)
      if (['straight', 'quiet', 'hill'].includes(input.id))
        dest[u.id] = { eta: travelTime(me, 60, u.z, 1.2) * 20 }
    }
  }
  function sample(rows = []) {
    const t = b.tick
    const live = b.units.filter((u) => u.hp),
      enemies = live.filter((u) => !ally(u))
    const fresh = b.events.slice(ev),
      orders = b.decisions.slice(dec)
    ev = b.events.length
    dec = b.decisions.length
    const { events, decisions, mounts: ms, experiment, ...state } = b
    const plain = ms.map(({ D, q, ...m }) => m)
    exact.update(JSON.stringify([state, plain, fresh, orders]))
    if (labs) {
      hist.push(sha([state, plain, fresh, orders]))
      foot.update(JSON.stringify(own.filter((u) => u.k === 0)))
    }
    const samples = new Map(rows.map((t) => [t.owner, t]))
    // Owner order is invariant across sides, global horse IDs are not.
    normalized.update(
      JSON.stringify(
        teamOrder.map((u) => {
          const s = u.sign,
            c = u.cmd,
            m = b.mounts[u.mount],
            r = samples.get(u.id)
          assert(!m || m.owner === u.id)
          return [
            u.idx,
            u.k,
            u.j,
            u.x * s,
            u.z * s,
            u.vx * s,
            u.vz * s,
            u.a,
            u.speed,
            u.wanted,
            u.hp,
            u.jam,
            u.run,
            u.straight,
            u.mounted,
            u.wind,
            c && [c.group, c.column, c.mode, c.x * s, c.z * s, c.face, b.units[c.target]?.idx],
            m && [m.D, m.q, m.hp, m.exit],
            r && [
              r.D,
              r.q,
              r.r,
              r.p,
              r.l,
              r.forward,
              r.drive,
              r.dx * s,
              r.dz * s,
              r.freeX * s || 0,
              r.freeZ * s || 0,
              r.s0,
              r.s1,
              r.target,
              r.clipped,
              r.affected,
              r.rest,
              r.attack,
              r.hurt,
            ],
          ]
        }),
      ),
    )
    if (b.experiment && t) assert.equal(rows.length, b.mounts.filter((m) => !m.exit || m.exit === t).length)
    for (const u of mounts) {
      const m = b.mounts[u.mount],
        r = samples.get(u.id),
        id = (ally(u) ? 'a' : 'b') + u.idx
      const x = (units[id] ??= {
        k: u.k,
        j: u.j,
        added: 0,
        ramp: 0,
        peak: 0,
        high: 0,
        clip: 0,
        integral: 0,
        affected: 0,
        rest: 0,
        restSteps: 0,
        recontact: 0,
        coast: 0,
        pushed: 0,
        denied: 0,
        exits: 0,
        quietMax: 0,
      })
      if (r) {
        assert.equal(r.mount, m.id)
        const e = () => ({ t, id, ...r })
        x.added += r.cruise + r.ramp
        x.ramp += r.ramp
        x.peak = Math.max(x.peak, m.D)
        x.quietMax = Math.max(x.quietMax, m.q)
        x.high += +(m.D > 5000)
        x.clip += +r.clipped
        x.integral += +r.integrated
        x.affected += +r.affected
        x.coast += +(r.coast && r.cruise > 0)
        if (
          r.affected ||
          r.exit ||
          (r.rest && r.q === 40 && x.firstRest === undefined) ||
          (r.nextQ === 39 && r.D > 0)
        ) {
          witnesses.push([
            t,
            id,
            r.D,
            r.q,
            r.nextD,
            r.nextQ,
            r.original,
            r.target,
            r.w,
            r.s0,
            r.s1,
            r.actual,
            r.p,
            r.clipped,
            r.integrated,
            r.affected,
            r.coast,
            r.rest,
            u.x,
            u.z,
            u.cmd?.group,
          ])
        }
        if (r.clipped) {
          x.firstClip ??= t
          examples.clip ??= e()
        }
        if (r.affected) {
          x.firstEffect ??= t
          examples.effect ??= e()
        }
        if (r.coast && r.cruise) examples.coast ??= e()
        if (r.s1 === 0 && r.actual > 0) {
          x.pushed++
          assert.equal(r.ramp + r.cruise, 0)
          examples.pushed ??= e()
        }
        if (r.w > 1 && r.actual < 0.48) {
          x.denied++
          if (r.w > 0.301 * r.top) {
            assert.equal(r.nextQ, 0)
            examples.denied ??= e()
          }
        }
        if (r.rest) {
          x.rest += r.rest
          x.restSteps++
          x.firstRest ??= t
          examples.rest ??= e()
          x.pending = true
        }
        if (x.pending && r.gap <= 6) {
          x.recontact++
          x.pending = false
          x.returnTick ??= t
        }
        if (r.wind && u.wind === 0) {
          const key = u.cmd?.mode === 'move' ? 'cancelOrMove' : 'windEnd'
          x[key] = (x[key] ?? 0) + 1
        }
        if (r.attack || r.hurt || r.exit) assert.equal(m.q, 0)
        if (r.exit) {
          x.exits++
          assert.equal(x.exits, 1)
          exitState[id] = m.D
        }
        if (r.q === 39 && r.nextQ === 40 && r.D) examples.wait ??= e()
        if (r.attack && r.wind && u.wind === 0) examples.windEnd ??= e()
        if (labs && ally(u)) {
          x.bill ??= createHash('sha256')
          x.bill.update(JSON.stringify([r.nextD, r.nextQ, r.rest, r.r, r.l, r.ramp]))
        }
      }
      if (m.exit && m.exit === t)
        x.exit = { t, D: m.D, q: m.q, kind: m.loose ? 'loose' : u.hp ? 'fall' : 'both' }
      if (m.exit && b.experiment) {
        assert.equal(m.D, exitState[id])
        assert.equal(m.q, 0)
        assert(!u.mounted)
      }
      if (ally(u) && labs && u.mounted && u.speed === 0 && u.x > 59 && Math.abs(u.a) > 3.13) x.aligned ??= t
      if (labs && ally(u) && input.id === 'crowd' && u.x >= 58.8) x.arrive ??= t
      x.D = m.D
      x.up = u.up
      x.death = u.dead
      x.shots = u.shots
      const d = dest[u.id]
      if (d && u.x >= 58.8) d.arrive ??= t
      if (input.id === 'straight' && ally(u)) {
        const release = [360, 540, 400, 580, 720][u.id]
        if (t === release) x.start = [u.x, u.a, u.speed, m.D, m.q]
        if (t > release && u.x <= -20) x.seg ??= t
        if (t > release && u.x <= -58.8) x.back ??= t
      }
    }
    if (!t) return
    if (input.id === 'hill') peakWidth = Math.max(peakWidth, Math.abs(own[14].x - own[15].x))
    const front = own.filter((u) => u.k < 2 && u.hp),
      group = own.filter((u) => u.k === 3 && u.j < 6)
    const riders = group.map((u) => {
      const m = b.mounts[u.mount],
        g = nearest(u, enemies)
      return [
        u.mounted && u.hp ? 1 : 0,
        g <= 6 ? 1 : 0,
        m.D ?? 0,
        m.q ?? 0,
        samples.get(u.id)?.rest ?? 0,
        u.cmd?.group ?? -1,
        +((u.hp && u.cmd && dist(u, u.cmd) <= 1.2) || false),
        +u.x.toFixed(2),
        +u.z.toFixed(2),
        u.run >= 8 ? 1 : 0,
      ]
    })
    const close = enemies.filter((e) => dist(e, lord) <= 6)
    const engaged = riders.map((a) => a[0] * a[1])
    const strike = fresh.filter(
      (e) => e[1].startsWith('charge') && ally(b.units[e[2]]) && b.units[e[2]].j < 3,
    )
    const metrics = [
      engaged.slice(0, 3).reduce((a, b) => a + b, 0),
      engaged.slice(3).reduce((a, b) => a + b, 0),
      close.length,
      fresh.filter((e) => e[1] === 'fire' && ally(b.units[e[2]]) && b.units[e[2]].k === 2).length,
      strike.length,
      front.length,
      front.reduce((a, u) => a + u.hp, 0),
      lord.hp,
      b.mounts[lord.mount].hp,
    ]
    if (!labs) series.push({ metrics, riders })
    const groups = riders.map((a) => a[5]).join('/')
    if (groups !== prev) {
      transitions.push([t, groups])
      prev = groups
    }
    if ((t % 20 === 0 || t === 1 || b.result) && !labs)
      marks[t] = { metrics, riders, lord: [lord.x, lord.z, b.mounts[lord.mount].D] }
    if (labs && (t % 20 === 0 || [39, 40, 41, 379, 380, 381].includes(t)))
      marks[t] = mounts.filter(ally).map((u) => {
        const m = b.mounts[u.mount],
          r = samples.get(u.id)
        return [u.x, u.z, u.speed, m.D, m.q, r?.r, r?.l, r?.rest, u.jam]
      })
  }
  function finish() {
    for (const x of Object.values(units)) if (x.bill) x.bill = x.bill.digest('hex')
    return {
      witnesses,
      plain: exact.digest('hex'),
      motion: normalized.digest('hex'),
      foot: foot.digest('hex'),
      peakWidth,
      dest,
      units,
      examples,
      transitions,
      marks,
    }
  }
  return { sample, finish, series, hist }
}
export function windows(series, n) {
  return [
    [0, 400],
    [400, 720],
    [720, 1120],
  ].map(([l, h]) => {
    const range = series.slice(l, Math.min(h, n))
    if (!range.length) return null
    const sum = (f) => range.reduce((a, b) => a + f(b), 0)
    return {
      steps: range.length,
      total: [0, 1, 2, 3, 4].map((i) => sum((s) => s.metrics[i])),
      end: range.at(-1).metrics.slice(5),
      bySeat: Array.from({ length: 6 }, (_, i) => {
        const selected = (f) => sum((s) => f(s.riders[i]))
        const first = (f) => {
          const at = range.findIndex((s) => f(s.riders[i]))
          return at < 0 ? null : l + at + 1
        }
        return {
          live: selected((a) => a[0]),
          contact: selected((a) => a[0] * a[1]),
          post: selected((a) => a[0] * a[6] * +(a[5] === 1 || a[5] === 0)),
          rest: selected((a) => a[4]),
          first: first((a) => a[0] * a[1]),
          run: first((a) => a[0] * a[9]),
          release: first((a) => a[0] && a[5] > 1),
          start: range[0].riders[i],
          end: range.at(-1).riders[i],
        }
      }),
    }
  })
}
