// Observers only write to this record. No decisions or changes to game state.
import { formed, fronts } from '../conditions.js'
import { changing } from '../cavalry.js'
const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const round = (n) => +n.toFixed(3)
const live = (v) => v.hp > 0
const tally = (v) => v.filter(live).length
const group = () => ({
  alive: 0,
  hp: 0,
  pressure: 0,
  pressureTicks: 0,
  firstPressure: null,
  taken: 0,
  block: 0,
  damage: 0,
  melee: 0,
  arrows: 0,
  shots: 0,
  firstFire: null,
  lastFire: null,
  firing: 0,
  switching: 0,
  draw: 0,
  sword: 0,
  cut: 0,
  cutDamage: 0,
  returning: 0,
  bow: 0,
  resumed: 0,
})
export function observer(b, team, key, opp) {
  const own = b.units.filter((v) => v.team === team),
    enemy = b.units.filter((v) => v.team !== team)
  const lord = own.at(-1),
    s = lord.sign,
    horse = b.mounts[lord.mount]
  const x = (u) => round(u.x * s),
    z = (u) => round(u.z * s)
  const escort = key.startsWith('G')
  const squad = own.filter((v) =>
    escort
      ? key === 'GS'
        ? v.k === 0 && v.j >= 5 && v.j < 9
        : key === 'GP' && v.k === 1 && v.j >= 4 && v.j < 8
      : v.k === (key === 'A' ? 0 : 2) && v.j >= 10,
  )
  const foot = own.filter((v) => v.k < 2 && !squad.includes(v))
  const line = escort || key === 'B' ? foot : foot.concat(squad)
  const wings = enemy.filter((v) => [3, 4].includes(v.k))
  const sets = {
    focal: squad,
    front: line,
    core: own.filter((v) => v.k === 2 && v.j < 10),
    ranged: own.filter((v) => v.k === 2),
    ten: own.filter((v) => v.k === 0 && v.j < 10),
    army: own.slice(0, -1),
  }
  const gs = Object.fromEntries(Object.keys(sets).map((k) => [k, group()]))
  const belong = new Map(
    own.map((u) => [
      u,
      Object.keys(sets)
        .filter((k) => sets[k].includes(u))
        .map((k) => gs[k]),
    ]),
  )
  const r = {
    groups: gs,
    chief: { hit: null, mountHit: null, fall: null, death: null },
    guard: {
      ordered: 0,
      assigned: [],
      arrived: [],
      onSlot: 0,
      near: 0,
      cover: 0,
      three: 0,
      threat: 0,
      underThreat: 0,
      engaged: 0,
      engagedWing: 0,
      braced: 0,
      line: 0,
      breaks: 0,
      checked: 0,
      braceHits: 0,
      charges: 0,
    },
    field: { station: 0, span: 0, cross: 0, around: 0, charges: 0, checked: 0, braces: 0 },
    wing: {
      alive: wings.length,
      firstOrder: null,
      firstNear: null,
      firstHit: null,
      orders: 0,
      advance: 0,
      pursuers: [],
      close: [],
      hitters: [],
      aimChief: 0,
      hitChief: 0,
      slow: 0,
      slowActual: 0,
      jam: 0,
      score: 0,
      avoid: 0,
      avoidFocal: 0,
      follow: 0,
      orderChanges: 0,
      targetChanges: 0,
    },
  }
  const { guard: g, field: f, wing: w, chief: h } = r
  const trace = {
    initial: [own, enemy].map((list) => list.map((u) => [u.idx, u.k, u.j, x(u), z(u)])),
    opening: [],
    orders: [],
    avoid: [],
    cross: [],
    events: [],
    guard: [],
    snapshots: [],
  }
  let prevGuard = '',
    lastLine = false
  const crossed = new Set(),
    previous = new Map(),
    back = new Set(),
    lastTarget = new Map()
  const add = (arr, u) => {
    if (!arr.includes(u.idx)) arr.push(u.idx)
  }
  function before() {
    const people = b.units.filter(live)

    const scores = new Map(),
      check = new Set()
    for (const u of wings) {
      if (!live(u) || u.k !== 3) continue
      let nearest,
        dist = Infinity
      for (const v of own)
        if (live(v) && d(u, v) < dist) {
          dist = d(u, v)
          nearest = v
        }
      if (u.mounted && dist < 2.66 && formed(nearest, people) && fronts(nearest, u)) check.add(u)
      if (opp === 'O4' && b.tick % 10 === 0 && formed(nearest, people)) scores.set(u, [nearest, dist])
    }
    return { prior: new Map(people.map((u) => [u, u.hp])), scores, check, n: b.events.length }
  }
  function after({ prior, scores, check, n }) {
    const t = b.tick,
      decision = (t - 1) % 10 === 0
    const events = b.events.slice(n)
    const living = enemy.filter(live)
    const threat = living.some((v) => d(v, lord) < 8)
    const active = squad.filter((u) => escort && live(u) && u.cmd.group === 3)
    const slot = active.filter((u) => d(u, u.cmd) < 1.2)
    const near = active.filter((u) => d(u, lord) <= 4)
    const brace = near.filter((u) => u.braced)
    g.ordered += active.length
    for (const u of active) add(g.assigned, u)
    for (const u of slot) add(g.arrived, u)
    g.onSlot += slot.length
    g.near += near.length
    g.cover += +(near.length > 0)
    g.three += +(near.length >= 3)
    g.threat += +threat
    g.underThreat += +(threat && near.length > 0)
    g.engaged += +near.some((u) => living.some((v) => d(u, v) <= 3))
    g.engagedWing += +near.some((u) => wings.some((v) => live(v) && d(u, v) <= 3))
    g.braced += brace.length
    g.line += +(brace.length >= 3)
    if (lastLine && brace.length < 3) g.breaks++
    lastLine = brace.length >= 3
    const counts = [active.length, slot.length, near.length, brace.length, +threat]
    if (escort && counts.join() !== prevGuard) {
      trace.guard.push([t, ...counts])
      prevGuard = counts.join()
    }
    const stationed = line.filter((u) => live(u) && u.x * s >= -9 && u.x * s <= -3 && Math.abs(u.z) <= 9)
    f.station += stationed.length
    let width = 0
    for (let j = 0; j < 14; j++)
      if (stationed.some((u) => Math.abs(u.z * s - (j - 6.5) * 1.16) <= 0.65)) width++
    f.span += width
    for (const u of living)
      if (u.x * s < -9 && !crossed.has(u)) {
        crossed.add(u)
        const inside = Math.abs(u.z) <= 9
        f[inside ? 'cross' : 'around']++
        trace.cross.push([t, u.idx, z(u), width])
      }
    if (decision)
      for (const u of [...own, ...wings])
        if (prior.has(u)) {
          const c = u.cmd
          const target = b.units[c.target].idx
          if (t === 1)
            trace.opening.push([
              u.team === team ? 0 : 1,
              u.idx,
              c.group,
              target,
              x(c),
              z(c),
              round(c.pace),
            ])
          const old = previous.get(u)
          if (!old || old[0] !== c.group || old[1] !== target) {
            trace.orders.push([t, u.team === team ? 0 : 1, u.idx, c.group, target])
            if (old && u.team !== team) {
              w.orderChanges += +(old[0] !== c.group)
              w.targetChanges += +(old[1] !== target)
            }
            previous.set(u, [c.group, target])
          }
          if (u.team !== team && opp === 'O4' && u.k === 3 && c.group === 6) {
            w.score++
            const pair = scores.get(u)
            lastTarget.delete(u)
            if (pair && pair[0].id !== c.target) {
              const [v, dist] = pair,
                q = b.units[c.target],
                trip = Math.hypot(u.px - q.px, u.pz - q.pz)
              if (trip > dist + 1e-6) {
                w.avoid++
                w.avoidFocal += +squad.includes(v)
                trace.avoid.push([t, u.idx, v.idx, q.idx, round(dist), round(trip)])
                lastTarget.set(u, c.target)
              }
            }
          } else lastTarget.delete(u)
        }
    w.alive = tally(wings)
    for (const u of wings)
      if (prior.has(u)) {
        const cmd = u.cmd
        const toward = (v) =>
          Math.hypot(u.px - v.px, u.pz - v.pz) - d(u, v) > 0 &&
          (u.x - u.px) * (v.px - u.px) + (u.z - u.pz) * (v.pz - u.pz) >
            0.02 * Math.hypot(u.px - v.px, u.pz - v.pz)
        if (cmd.mode === 'attack' && cmd.target === lord.id) {
          w.orders++
          w.firstOrder ??= t
          if (toward(lord)) {
            w.advance++
            add(w.pursuers, u)
          }
        }
        if (
          lastTarget.has(u) &&
          prior.has(b.units[lastTarget.get(u)]) &&
          toward(b.units[lastTarget.get(u)])
        )
          w.follow++
        if (d(u, lord) <= 4) {
          w.firstNear ??= t
          add(w.close, u)
        }
        w.slow += +check.has(u)
        w.slowActual += +(check.has(u) && Math.hypot(u.vx, u.vz) < 1.5)
        w.jam += +(u.jam > 0)
        if (u.aim === lord.id && u.wind > 0 && u.animEnd === t + u.pre - 1) w.aimChief++
      }
    const pressed = new Set(
      own.filter((u) => living.some((v) => Math.abs(v.x - u.x) <= 3 && d(u, v) <= 3)),
    )
    for (const [k, list] of Object.entries(sets)) {
      const a = gs[k]
      a.alive = tally(list)
      a.hp = list.reduce((n, u) => n + u.hp, 0)
      if (k === 'army') continue
      let pressure = 0
      for (const u of list)
        if (live(u)) {
          if (pressed.has(u)) pressure++
          if (changing(u)) a.switching++
          if (u.k === 2 && u.contact && !u.kit && !changing(u)) a.firing++
        }
      if (pressure) {
        a.pressure += pressure
        a.pressureTicks++
        a.firstPressure ??= t
      }
    }
    // Split simultaneous excess personnel damage in proportion to each raw post-armour hit.
    const totals = new Map()
    for (const e of events) if (e[4] > 0) totals.set(e[3], (totals.get(e[3]) || 0) + e[4])
    for (const e of events) {
      const [, kind, id, target, power] = e
      if (kind === 'end') continue
      const u = b.units[id],
        v = b.units[target],
        a = belong.get(u) || [],
        victim = belong.get(v) || []
      if (
        v === lord ||
        u === lord ||
        squad.includes(u) ||
        squad.includes(v) ||
        /^(charge|checked|brace)/.test(kind)
      )
        trace.events.push(e)
      if (kind === 'fire')
        for (const o of a) {
          o.shots++
          o.firstFire ??= t
          o.lastFire = t
          if (back.has(u)) o.resumed++
        }
      if (kind === 'bow-ready') back.add(u)
      const item = {
        'draw-sword': 'draw',
        'sword-ready': 'sword',
        'draw-bow': 'returning',
        'bow-ready': 'bow',
      }[kind]
      if (item) for (const o of a) o[item]++
      if (!(power > 0 || e[7] > 0)) continue
      if (v === lord) {
        if (power) h.hit ??= t
        if (e[7]) h.mountHit ??= t
        if (wings.includes(u)) {
          w.hitChief++
          w.firstHit ??= t
          add(w.hitters, u)
        }
      }
      if (v.team === team) {
        const tag = kind.startsWith('checked') ? 'checked' : kind.startsWith('charge') ? 'charges' : null
        if (tag) {
          f[tag]++
          if (squad.includes(v) && escort && v.cmd.group === 3) g[tag]++
        }
      }
      if (u.team === team && kind.startsWith('brace')) {
        f.braces++
        if (escort && squad.includes(u) && u.cmd.group === 3) g.braceHits++
      }
      if (!power) continue
      const effective = power * Math.min(1, prior.get(v) / totals.get(target))
      for (const o of victim) {
        o.taken += effective
        o.block += +kind.endsWith('-block')
      }
      for (const o of a) {
        o.damage += effective
        if (kind.startsWith('arrow')) o.arrows += effective
        else o.melee += effective
        if (kind.startsWith('cut')) {
          o.cut++
          o.cutDamage += effective
        }
      }
    }
    Object.assign(h, {
      hp: lord.hp,
      horse: horse.hp,
      x: x(lord),
      z: z(lord),
      fall: lord.fall || null,
      death: lord.dead || null,
    })
  }
  function snapshot() {
    const obj = JSON.parse(
      JSON.stringify({ tick: b.tick, ...r }, (_, v) => (typeof v === 'number' ? round(v) : v)),
    )
    trace.snapshots.push(obj)
    return obj
  }
  return { before, after, snapshot, trace }
}
