import { formed, actual } from '../conditions.js'
import { changing } from '../cavalry.js'
const distance = (u, v) => Math.hypot(u.x - v.x, u.z - v.z)
const living = (u) => u.hp > 0
const round = (x) => +x.toFixed(5)
const idx = (u) => u.idx
const mark = (a, i) => {
  if (!a.includes(i)) a.push(i)
}
const group = () => ({
  alive: 0,
  hp: 0,
  damage: 0,
  taken: 0,
  arrows: 0,
  melee: 0,
  shots: 0,
  draw: 0,
  sword: 0,
  cuts: 0,
  bow: 0,
  resumeOnce: 0,
  afterBow: 0,
  switching: 0,
  contact: 0,
  pressure: 0,
  rear: 0,
  firstContact: null,
  firstPressure: null,
  firstFire: null,
  firstMelee: null,
})
const ride = () => ({
  ...group(),
  lost: [],
  fellAlive: [],
  up: [],
  footOrders: 0,
  footShots: 0,
  footStarts: 0,
  footMelee: 0,
  footModes: {},
  mountedTicks: 0,
  fullRun: [],
  starts: 0,
  chargeStarts: 0,
  charges: 0,
  chargers: [],
  twice: [],
  retreat: 0,
  pulled: [],
  returned: [],
  rerun: [],
  again: [],
  reserve: 0,
  kite: 0,
  band: 0,
  mountedShots: 0,
  movingShots: 0,
  kiteShots: 0,
  enemyOrders: 0,
  enemyChase: 0,
  enemyFlank: 0,
  enemySwitch: 0,
})
const cohort = (u, k) => u.k === k
function converge(u, v) {
  const dx = v.px - u.px,
    dz = v.pz - u.pz,
    len = Math.hypot(dx, dz)
  return distance(u, v) < len && (u.x - u.px) * dx + (u.z - u.pz) * dz > 0.02 * len
}
export function observe(b, side, block, key) {
  const a = block.topic === 'A',
    bow = block.topic === 'B',
    c = block.topic === 'C'
  const own = b.units.filter((v) => v.team === side),
    foes = b.units.filter((v) => v.team !== side)
  const lord = own.at(-1),
    sign = lord.sign,
    horse = b.mounts[lord.mount]
  const wings = foes.filter((u) => u.k === 3 || u.k === 4)
  const focal = own.filter((u) => (a ? u.k === 1 && u.j >= 4 && u.j < 8 : u.k === 2 && u.j >= 10))
  const line = own.filter((u) => u.k < 2),
    core = own.filter((u) => u.k === 2 && u.j < 10)
  const sets = {
    line,
    core,
    focal,
    lance: own.filter((u) => cohort(u, 3)),
    rider: own.filter((u) => cohort(u, 4)),
  }
  const location = (u) => [round(u.x * sign), round(u.z * sign)]
  const build = (list) => list.map((u) => [u.idx, u.k, u.j, ...location(u)])
  const trace = {
    initial: [build(own), build(foes)],
    opening: [],
    actions: [],
    threat: [],
    guard: [],
    release: [],
    route: [],
    events: [],
    snapshots: [],
  }
  const r = {
    chief: { hit: null, mountHit: null },
    wing: {
      alive: 0,
      lances: 0,
      exposure: 0,
      escortExposure: 0,
      opportunities: 0,
      eligible: 0,
      react: 0,
      reactors: [],
      sideTravel: 0,
      firstReact: null,
      chase: 0,
      pursue: 0,
      near: [],
      hitters: [],
      firstNear: null,
      firstHit: null,
      hits: 0,
    },
    bow: {
      orders: 0,
      slot: 0,
      nearPost: 0,
      firstSlot: null,
      firstAttack: null,
      attacked: [],
      firstRear: null,
    },
    field: { behind: 0, far: 0, breach: [], nearLord: 0, enemyDead: 0 },
    line: group(),
    core: group(),
    focal: group(),
    lance: ride(),
    rider: ride(),
  }
  const { wing: w, chief: h, bow: p, field: f } = r
  const groups = new Map(
    own.map((u) => [
      u,
      Object.entries(sets)
        .filter(([, vs]) => vs.includes(u))
        .map(([k]) => r[k]),
    ]),
  )
  const pending = new Set(),
    rearmed = new Set(),
    previous = new Map(),
    priorGroup = new Map()
  const order = (u) => [u.cmd.group, u.cmd.mode, b.units[u.cmd.target].idx]
  const input = () => {
    const live = b.units.filter(living)
    const snap = {
      n: b.events.length,
      hp: new Map(live.map((u) => [u, u.hp])),
      mounted: new Set(live.filter((u) => u.mounted)),
    }
    if (a && b.tick % 10 === 0) {
      const braced = own.filter((v) => living(v) && formed(v, live) && distance(v, lord) < 4)
      const guards = braced.filter((v) => v.cmd?.group === 3 && focal.includes(v))
      const eligible = wings.filter(
        (v) =>
          living(v) &&
          v.k === 3 &&
          v.mounted &&
          distance(v, lord) < 18 &&
          b.tick >= 170 &&
          b.tick < 1800,
      )
      snap.sight = { braced, guards, eligible }
    }
    return snap
  }
  function record({ n, hp, mounted, sight }) {
    const t = b.tick,
      decision = (t - 1) % 10 === 0,
      live = foes.filter(living)
    const triggered = wings.filter((u) => hp.has(u) && key === 'Q' && u.cmd.group === 4)
    if (a) {
      if (sight) {
        const { braced, guards, eligible } = sight
        w.exposure += +(braced.length > 0)
        w.escortExposure += +(guards.length > 0)
        w.eligible += eligible.length
        if (braced.length) w.opportunities += eligible.length
        if (braced.length || eligible.length)
          trace.threat.push([t, braced.map(idx), guards.map(idx), eligible.map(idx), triggered.map(idx)])
        if (triggered.length) {
          w.firstReact ??= t
          w.react += triggered.length
          for (const u of triggered) mark(w.reactors, u.idx)
        }
      }
      if (block.seed === 73024193 && block.id.includes('GP') && t >= 258 && t <= 263) {
        trace.guard.push([
          t,
          focal.map((u) => [
            u.idx,
            ...location(u),
            round((u.a * 180) / Math.PI),
            round(actual(u)),
            +u.braced,
            u.cmd.group,
            ...location(u.cmd),
            round(distance(u, u.cmd)),
            focal.map((v) => [
              v.idx,
              round(distance(u, v)),
              round(Math.abs((v.x - u.x) * Math.cos(u.a) + (v.z - u.z) * Math.sin(u.a))),
              round(Math.cos(v.a - u.a)),
            ]),
          ]),
        ])
      }
      for (const u of triggered) w.sideTravel += Math.abs(u.z - u.pz)
      for (const u of wings)
        if (hp.has(u)) {
          if (u.cmd.mode === 'attack' && u.cmd.target === lord.id) {
            w.chase++
            if (converge(u, lord)) w.pursue++
          }
          if (distance(u, lord) <= 4) {
            w.firstNear ??= t
            mark(w.near, u.idx)
          }
        }
      w.alive = wings.filter(living).length
      w.lances = wings.filter((u) => living(u) && u.k === 3).length
    }
    if (decision) {
      for (const u of b.units)
        if (hp.has(u)) {
          const target = b.units[u.cmd.target],
            team = +(u.team !== side)
          const current = order(u),
            old = previous.get(u)
          if (t === 1) trace.opening.push([team, u.idx, ...current, ...location(u.cmd)])
          if (!old || old.some((x, j) => x !== current[j])) {
            if (
              (a && wings.includes(u)) ||
              (bow && focal.includes(u)) ||
              (c && (team || u.k === 3 || u.k === 4))
            )
              trace.actions.push([t, team, u.idx, ...current, ...location(u), ...location(u.cmd)])
            if (c && team && old && old[2] !== target.idx && [3, 4].includes(target.k))
              r[target.k === 3 ? 'lance' : 'rider'].enemySwitch++
            previous.set(u, current)
          }
          if (bow && focal.includes(u))
            trace.release.push([
              t,
              u.idx,
              ...current,
              ...location(u),
              ...location(u.cmd),
              live.filter((v) => distance(u, v) <= 5).map(idx),
            ])
        }
    }
    if (bow)
      for (const u of focal)
        if (living(u)) {
          if (u.cmd.group === 0) {
            p.orders++
            if (distance(u, u.cmd) < 1.2) {
              p.slot++
              p.firstSlot ??= t
            }
          } else {
            p.firstAttack ??= t
            mark(p.attacked, u.idx)
          }
          if (
            Math.abs(u.x * sign - (key[0] === 'R' ? -13.6 : -6)) <= 2 &&
            Math.abs(u.z * sign - 5.8) <= 4
          )
            p.nearPost++
        }
    for (const v of live) {
      if (v.x * sign < -9) {
        f.behind++
        mark(f.breach, v.idx)
      }
      if (Math.abs(v.z) > 12) f.far++
      if (distance(v, lord) <= 6) f.nearLord++
      if (c) {
        const q = b.units[v.cmd.target]
        if (hp.has(q) && (q.k === 3 || q.k === 4) && v.cmd.mode === 'attack') {
          const l = q.k === 3 ? r.lance : r.rider
          l.enemyOrders++
          if (converge(v, q)) {
            l.enemyChase++
            if (Math.abs(v.z) > 12) l.enemyFlank++
          }
        }
      }
    }
    f.enemyDead = 50 - live.length
    if (c && t % 100 === 0)
      trace.route.push([
        t,
        ...[own, foes].map((list) =>
          list
            .filter(living)
            .map((v) => [v.idx, ...location(v), v.cmd.group, b.units[v.cmd.target].idx]),
        ),
      ])
    for (const [k, vs] of Object.entries(sets)) {
      const q = r[k]
      q.hp = 0
      q.alive = 0
      for (const u of vs)
        if (living(u)) {
          q.hp += u.hp
          q.alive++
          if (changing(u)) q.switching++
          if (u.contact) {
            q.firstContact ??= t
            q.contact++
          }
          if (live.some((v) => Math.abs(v.x - u.x) <= 3 && distance(u, v) <= 3)) {
            q.pressure++
            q.firstPressure ??= t
            if (u.x * sign < -9) {
              q.rear++
              if (k === 'focal') p.firstRear ??= t
            }
          }
        }
    }
    if (c)
      for (const u of sets.lance.concat(sets.rider))
        if (hp.has(u)) {
          const q = u.k === 3 ? r.lance : r.rider,
            i = u.idx,
            cmd = u.cmd
          if (u.fall === t && u.hp) mark(q.fellAlive, i)
          if (u.up === t) mark(q.up, i)
          const start = u.wind > 0 && u.animEnd === t + u.pre - 1 && u.wind === u.pre - 1
          if (!mounted.has(u)) {
            if (u.up && u.up <= t) {
              q.footOrders++
              q.footModes[cmd.mode] = (q.footModes[cmd.mode] || 0) + 1
              if (start) q.footStarts++
            }
            continue
          }
          q.mountedTicks++
          if (cmd.mode === 'move') q.reserve++
          if (u.k === 3) {
            if (u.run >= 8 || (start && u.charge)) mark(q.fullRun, i)
            if (start) {
              q.starts++
              if (u.charge) q.chargeStarts++
            }
            if (cmd.group >= 4 && cmd.group <= 11) {
              q.retreat++
              mark(q.pulled, i)
              priorGroup.set(u, true)
            } else if (priorGroup.has(u) && cmd.mode === 'attack') {
              mark(q.returned, i)
              if (u.run >= 8 || (start && u.charge)) mark(q.rerun, i)
            }
          } else if (cmd.mode === 'kite') {
            q.kite++
            const v = b.units[cmd.target]
            if (hp.has(v) && Math.abs(distance(u, v) - cmd.range) <= 2) q.band++
          }
        }
    const ev = b.events.slice(n),
      total = new Map()
    for (const e of ev) if (e[4] > 0) total.set(e[3], (total.get(e[3]) || 0) + e[4])
    for (const e of ev) {
      const [, kind, id, j, power] = e
      if (kind === 'end') continue
      const u = b.units[id],
        v = b.units[j],
        mine = groups.get(u) || [],
        victim = groups.get(v) || []
      if (
        v === lord ||
        u === lord ||
        focal.includes(u) ||
        focal.includes(v) ||
        (c && u.team === side && [3, 4].includes(u.k)) ||
        (a && wings.includes(u))
      )
        trace.events.push(e)
      if (kind === 'bow-ready') {
        pending.add(u)
        rearmed.add(u)
      }
      if (kind === 'draw-sword') pending.delete(u)
      if (kind === 'fire') {
        for (const g of mine) {
          g.shots++
          g.firstFire ??= t
          if (pending.has(u)) g.resumeOnce++
          if (rearmed.has(u)) g.afterBow++
        }
        pending.delete(u)
        if (c && u.team === side && u.k === 4) {
          if (mounted.has(u)) {
            r.rider.mountedShots++
            if (actual(u) >= 2) r.rider.movingShots++
            if (u.cmd.mode === 'kite') r.rider.kiteShots++
          } else r.rider.footShots++
        }
      }
      const act = { 'draw-sword': 'draw', 'sword-ready': 'sword', 'bow-ready': 'bow' }[kind]
      if (act) for (const g of mine) g[act]++
      if (kind === 'mount-down') for (const g of mine) if (g.lost) mark(g.lost, u.idx)
      if (!(power || e[7])) continue
      if (v === lord) {
        if (power) h.hit ??= t
        if (e[7]) h.mountHit ??= t
        if (wings.includes(u)) {
          w.hits++
          w.firstHit ??= t
          mark(w.hitters, u.idx)
        }
      }
      if (c && u.team === side && kind.startsWith('charge')) {
        const l = r.lance
        l.charges++
        if (l.chargers.includes(u.idx)) mark(l.twice, u.idx)
        mark(l.chargers, u.idx)
        if (priorGroup.has(u)) mark(l.again, u.idx)
      }
      if (!power) continue
      const amount = power * Math.min(1, hp.get(v) / total.get(j))
      for (const g of victim) g.taken += amount
      for (const g of mine) {
        g.damage += amount
        if (kind.startsWith('arrow')) g.arrows += amount
        else {
          g.melee += amount
          g.firstMelee ??= t
          if (kind.startsWith('cut')) g.cuts++
          if (g.footMelee != null && !mounted.has(u)) g.footMelee += amount
        }
      }
    }
    Object.assign(h, { hp: lord.hp, horse: horse.hp, fall: lord.fall || null, death: lord.dead || null })
  }
  function snap() {
    const value = JSON.parse(
      JSON.stringify({ t: b.tick, ...r }, (_, v) => (typeof v === 'number' ? round(v) : v)),
    )
    trace.snapshots.push(value)
    return value
  }
  return { trace, input, record, snap }
}
