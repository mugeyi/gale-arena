import { roles, roster, decide, feedback, plans, validate } from './orders.js'
export const hz = 20,
  limit = 120 * hz
// hp, run speed, reach, damage, recovery cycle, windup (ticks)
export const stats = [
  [110, 2.75, 1.55, 25, 43, 6],
  [86, 2.6, 2.65, 24, 48, 8],
  [67, 2.6, 21, 21, 58, 15],
  [130, 6.35, 2.95, 29, 45, 7],
  [94, 5.85, 18, 17, 56, 13],
  [165, 5.3, 2, 31, 34, 6],
]
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export function ground(x, z) {
  return (
    0.52 * Math.sin(0.15 * x) * Math.sin(0.19 * z) +
    0.33 * Math.cos(0.24 * x + 0.11 * z) +
    0.0012 * z * z +
    0.00036 * x * x
  )
}
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const distance = (u, v) => Math.hypot(u.x - v.x, u.z - v.z)
function hash(s) {
  s = Math.imul(s ^ (s >>> 16), 0x7feb352d)
  s = Math.imul(s ^ (s >>> 15), 0x846ca68b)
  return ((s ^ (s >>> 16)) >>> 0) / 4294967296
}
export function init(
  seed = 1,
  red = plans[0],
  blue = plans[1],
  counts = roster,
  other = counts,
  legacy = false,
) {
  const b = {
    legacy,
    tick: 0,
    seed: seed >>> 0,
    plans: [validate(red), validate(blue)],
    memory: [Array(16).fill(0), Array(16).fill(0)],
    groups: [[], []],
    decisions: [],
    units: [],
    arrows: [],
    events: [],
    result: null,
  }
  for (let team of [0, 1]) {
    let list = team ? other : counts
    if (
      list.length !== 5 ||
      list.some((n) => !Number.isInteger(n) || n < 0) ||
      list.reduce((a, v) => a + v) > 49
    )
      throw Error('兵力超限')
    let sign = team ? -1 : 1
    ;[...list, 1].forEach((n, k) => {
      let cols = !legacy && k >= 3 ? 7 : [14, 13, 11, 5, 5, 1][k],
        gap = k >= 3 ? (legacy ? 1.85 : 2.05) : 1.2
      for (let j = 0; j < n; j++) {
        let row = Math.floor(j / cols),
          z = ((j % cols) - (Math.min(cols, n - row * cols) - 1) / 2) * gap
        let x = [-8.4, -10.05, -12.5, -10.8, -11, -16][k] - row * (k >= 3 ? 2.35 : 1.5)
        if (k === 3 || k === 4) z += (k === 3 ? 1 : -1) * (9 + (gap * (Math.min(cols, n) - 1)) / 2)
        if (!legacy) {
          const pike = -40 - Math.ceil(list[0] / 14) * 1.7
          const bow = pike - Math.ceil(list[1] / 13) * 1.7 - 2
          x = [-40, pike, bow, -43, -43, -52][k] - row * (k >= 3 ? 3 : 1.7)
          if (k === 3 || k === 4) z += k === 3 ? 6 : -6
        }
        let idx = b.units.filter((u) => u.team === team).length
        b.units.push({
          id: b.units.length,
          idx,
          team,
          sign,
          k,
          j,
          x: x * sign,
          z: z * sign,
          a: 0,
          hp: stats[k][0],
          r: k >= 3 ? 0.72 : 0.44,
          speed: 0,
          vx: 0,
          vz: 0,
          path: 0,
          ready: 0,
          wind: 0,
          aim: -1,
          hit: -100,
          dead: 0,
          shots: 0,
          run: 0,
          cmd: null,
          jam: 0,
          contact: false,
        })
      }
    })
  }
  return b
}
const fixed = (x) => (Math.round(Math.abs(x) * 1e7) * Math.sign(x)) / 1e7 || 0

export function observe(live, team) {
  const sign = team ? -1 : 1
  const view = (t) =>
    live
      .filter((u) => u.team === t)
      .map((u) => ({
        id: u.id,
        index: u.j,
        role: u.k,
        hp: u.hp,
        x: u.x * sign,
        z: u.z * sign,
        vx: u.vx * sign,
        vz: u.vz * sign,
        face: fixed((wrap(u.a + (t === team ? 0 : Math.PI)) * 180) / Math.PI),
        speed: u.speed,
        ...(t !== team
          ? {}
          : {
              wind: u.wind,
              jam: u.jam,
              contact: u.contact,
              cmd: u.cmd && { ...u.cmd, x: u.cmd.x * sign, z: u.cmd.z * sign },
            }),
      }))
  return [view(team), view(1 - team)]
}
function bounds(legacy) {
  return legacy ? [32, 23] : [72, 48]
}
function orders(b, live) {
  const [X, Z] = bounds(b.legacy)
  const snapshots = [observe(live, 0), observe(live, 1)]
  for (let team of [0, 1]) {
    let [own, enemies] = snapshots[team]
    let commands = decide(b.plans[team], own, enemies, b.tick / hz, b.memory[team])
    let map = new Map(own.map((u) => [u.id, u]))
    for (let u of own) b.units[u.id].cmd = null
    let groups = []
    for (let [id, cs] of Map.groupBy(commands, (c) => c.group)) {
      const members = cs.map((c) => map.get(c.id)),
        sign = team ? -1 : 1
      const mean = (fn) => cs.reduce((sum, c) => sum + fn(c), 0) / cs.length
      let mode = cs[0].mode,
        formed = mode === 'move' || mode === 'hold'
      const info = feedback(members.map((u, i) => ({ ...u, cmd: cs[i] })))
      const dx = mean((c) => c.x) - info.cx,
        dz = mean((c) => c.z) - info.cz
      let len = Math.hypot(dx, dz)
      let slowest = Math.min(...members.map((u) => stats[u.role][1]))
      let status = info.engaged
        ? 'engaged'
        : info.blocked
          ? 'blocked'
          : formed && info.arrived
            ? 'arrived'
            : 'moving'
      groups.push({
        id,
        team,
        mode,
        status,
        ids: cs.map((c) => c.id),
        ...info,
        cx: info.cx * sign,
        cz: info.cz * sign,
        x: fixed(mean((c) => c.x) * sign),
        z: fixed(mean((c) => c.z) * sign),
        face: fixed(cs[0].face),
      })
      for (let c of cs) {
        const u = b.units[c.id]
        // Limit the lead of the front rank. Stragglers keep their full speed.
        let ahead = len < 0.1 ? 0 : ((c.x - u.x * sign - dx) * dx + (c.z - u.z * sign - dz) * dz) / len
        c.pace =
          formed && len > 1.4 && cs.length > 1
            ? fixed(clamp(slowest * (0.64 + 0.28 * info.cohesion + 0.27 * ahead), 0.3, stats[u.k][1]))
            : stats[u.k][1]
        c.x = fixed(clamp(c.x * sign, -X, X))
        c.z = fixed(clamp(c.z * sign, -Z, Z))
        c.face = fixed(c.face)
        u.cmd = c
      }
    }
    b.groups[team] = groups
  }
  b.decisions.push({ tick: b.tick, groups: b.groups.flat() })
}
const towards = (u, v) => Math.atan2((v.z - u.z) * u.sign || 0, (v.x - u.x) * u.sign || 0)
export function shield(u, x, z) {
  return u.k === 0 && Math.cos(wrap(Math.atan2((z - u.z) * u.sign, (x - u.x) * u.sign) - u.a)) > 0.31
}
function move(b, u, live) {
  const [hp, top, reach, dmg, cycle, wind] = stats[u.k],
    m = u.k >= 3,
    arch = u.k === 2 || u.k === 4
  let c = u.cmd,
    closest = null,
    dmin = Infinity
  for (const v of live)
    if (v.team !== u.team) {
      let d = (v.x - u.x) ** 2 + (v.z - u.z) ** 2
      if (d < dmin) {
        dmin = d
        closest = v
      }
    }
  dmin = Math.sqrt(dmin)
  let target = b.units[c?.target]
  if (
    !target?.hp ||
    dmin < (c?.ignore ?? 0) ||
    (c?.mode === 'hold' && dmin <= reach && distance(u, target) > reach)
  )
    target = closest
  let d = distance(u, target),
    goal = c || u,
    face = c?.face ?? u.a
  let combat = c && c.mode !== 'move',
    aim = combat && d <= reach
  u.contact = !!(combat && dmin <= reach)
  if (combat) {
    if (c.mode === 'kite' && d < c.range - 1) {
      goal = {
        x: u.x + ((u.x - target.x) * 4) / Math.max(0.01, d),
        z: u.z + ((u.z - target.z) * 4) / Math.max(0.01, d),
      }
      aim = false
    } else if (
      c.mode === 'attack' ||
      c.mode === 'kite' ||
      (c.mode === 'hold' && (distance(target, c) < c.leash || (d < reach && !arch)))
    ) {
      goal = d > (arch ? (c.mode === 'kite' ? c.range + 1 : reach * 0.89) : reach * 0.82) ? target : u
    }
    if (aim) face = towards(u, target)
  }
  let left = distance(u, goal)
  if (left > 0.16 && !(aim && d <= reach && goal === u)) face = towards(u, goal)
  if (u.wind && c?.mode === 'move') u.wind = 0
  if (u.wind) {
    let v = b.units[u.aim]
    if (v.hp) face = towards(u, v)
    left = 0
  }
  let da = wrap(face - u.a),
    turn = (m ? 3.6 - u.speed * 0.31 : 5.8) / hz
  u.pa = u.a
  u.a = wrap(u.a + clamp(da, -turn, turn))
  let speed =
    left < 0.16
      ? 0
      : Math.min(
          goal === c ? c.pace : top,
          u.k === 3 && goal === target ? top : Math.sqrt(left * (m ? 11 : 18)),
        ) * Math.max(0, Math.cos(da))
  u.wanted = speed
  u.speed += clamp(speed - u.speed, -(m ? 8 : 16) / hz, (m ? 3.5 : 10) / hz)
  u.dx = (u.sign * Math.cos(u.a) * u.speed) / hz
  u.dz = (u.sign * Math.sin(u.a) * u.speed) / hz
  if (speed > 0.8 && left > 1.2) {
    // Steer away from imminent friendly overlaps without injecting position-order bias.
    let side = 0,
      brake = 1
    let fx = Math.cos(u.a) * u.sign,
      fz = Math.sin(u.a) * u.sign
    for (let v of live) {
      if (v === u || v.team !== u.team) continue
      let x = v.x - u.x,
        z = v.z - u.z
      if (Math.abs(x) > 2.1 || Math.abs(z) > 2.1) continue
      let front = x * fx + z * fz,
        lat = z * fx - x * fz,
        rr = u.r + v.r
      if (front < 0.15 || front > rr + 0.48 || Math.abs(lat) > rr * 0.92) continue
      let risk = clamp((rr + 0.48 - front) / 0.54, 0, 1) * (1 - Math.abs(lat) / rr)
      brake = Math.min(brake, 1 - 0.63 * risk)
      side += risk * (lat === 0 ? (u.idx > v.idx ? 1 : -1) : Math.sign(-lat))
    }
    side = (clamp(side, -0.48, 0.48) * u.speed) / hz
    u.dx = u.dx * brake - side * fz
    u.dz = u.dz * brake + side * fx
  }
  if (u.k === 3 && !b.legacy) {
    u.aligned = u.speed >= 4.8 && Math.abs(da) < 0.32
    if (!u.aligned) u.run = 0
  } else if (u.k === 3) u.run = u.speed >= 4.8 && Math.abs(da) < 0.32 ? u.run + u.speed / hz : 0
  if (!u.wind && aim && b.tick >= u.ready && Math.abs(wrap(towards(u, target) - u.a)) < 0.42) {
    u.wind = wind
    u.aim = target.id
    u.ready = b.tick + cycle
    u.charge = u.k === 3 && (b.legacy ? u.run > 2.2 : u.run >= 8)
    if (u.charge && !b.legacy) u.approach = u.run
  }
}
export function separate(live, legacy = false) {
  const [X, Z] = bounds(legacy)
  for (let pass = 0; pass < 3; pass++) {
    for (let u of live) {
      let dx = 0,
        dz = 0
      for (let v of live) {
        if (v === u) continue
        let x = u.x - v.x,
          z = u.z - v.z,
          r = u.r + v.r
        if (Math.abs(x) >= r || Math.abs(z) >= r) continue
        let d = Math.sqrt(x * x + z * z)
        if (d >= r) continue
        if (!d) {
          x = u.team !== v.team ? -u.sign : (u.idx > v.idx ? 1 : -1) * u.sign
          d = 0.001
          x *= d
        }
        let f = ((r - d) * 0.5) / d
        dx += Math.trunc(x * f * 1e8)
        dz += Math.trunc(z * f * 1e8)
      }
      u.dx = dx / 1e8
      u.dz = dz / 1e8
    }
    for (let u of live) {
      u.x = clamp(u.x + u.dx, -X, X)
      u.z = clamp(u.z + u.dz, -Z, Z)
    }
  }
}
function fire(b, u, v) {
  let ticks = Math.max(3, Math.ceil((distance(u, v) * hz) / 24))
  let n = hash(b.seed ^ Math.imul(509, u.idx + 1) ^ Math.imul(++u.shots, 691))
  let x = v.x + ((clamp(v.vx, -6, 6) * ticks) / hz) * 0.76 + u.sign * (n - 0.5) * 0.72
  let z = v.z + ((clamp(v.vz, -6, 6) * ticks) / hz) * 0.76 + u.sign * (hash(n * 4294967296) - 0.5) * 0.72
  b.arrows.push({
    id: u.id,
    start: b.tick,
    end: b.tick + ticks,
    sx: u.x,
    sz: u.z,
    x: fixed(x),
    z: fixed(z),
  })
  b.events.push([b.tick, 'fire', u.id, v.id])
}
export function step(b) {
  if (b.result) return
  const live = b.units.filter((u) => u.hp > 0)
  if (b.tick % 10 === 0) orders(b, live)
  b.tick++
  for (let u of live) move(b, u, live)
  for (let u of live) {
    u.px = u.x
    u.pz = u.z
    u.x += u.dx
    u.z += u.dz
  }
  separate(live, b.legacy)
  let hits = []
  for (let u of live) {
    u.x = fixed(u.x)
    u.z = fixed(u.z)
    u.a = fixed(u.a)
    u.speed = fixed(u.speed)
    u.run = fixed(u.run)
    u.vx = fixed((u.x - u.px) * hz)
    u.vz = fixed((u.z - u.pz) * hz)
    let moved = Math.hypot(u.vx, u.vz)
    u.jam = u.wanted > 1 && moved < 0.48 ? u.jam + 1 : 0
    u.wanted = fixed(u.wanted)
    u.path = fixed(u.path + moved / hz)
    if (u.k === 3 && !b.legacy) {
      const forward = u.sign * (u.vx * Math.cos(u.a) + u.vz * Math.sin(u.a))
      u.run = u.aligned && forward >= 4.8 ? fixed(u.run + Math.min(forward, u.speed) / hz) : 0
    } else if (u.k === 3 && moved < 3) u.run = 0
  }
  for (let u of live) {
    if (!u.wind || --u.wind) continue
    let v = b.units[u.aim]
    if (!v.hp || Math.abs(wrap(towards(u, v) - u.a)) > 0.77) continue
    if (u.k === 2 || u.k === 4) fire(b, u, v)
    else if (distance(u, v) <= stats[u.k][2] + 0.17)
      hits.push([u, v, u.x, u.z, u.charge ? 'charge' : 'strike'])
  }
  b.arrows = b.arrows.filter((a) => {
    if (a.end > b.tick) return true
    let u = b.units[a.id],
      v = null,
      best = Infinity
    for (let e of live)
      if (e.team !== u.team) {
        let d = distance(a, e)
        if (d < e.r + 0.22 && d < best) {
          best = d
          v = e
        }
      }
    if (v) hits.push([u, v, a.sx, a.sz, 'arrow'])
    return false
  })
  for (let [u, v, x, z, kind] of hits) {
    let n = stats[u.k][3]
    if (kind === 'charge') n += 35
    if (shield(v, x, z)) {
      n = Math.ceil(n * (kind === 'arrow' ? 0.23 : 0.56))
      kind += '-block'
    }
    v.hit = b.tick
    v.hp = Math.max(0, v.hp - n)
    b.events.push([
      b.tick,
      kind,
      u.id,
      v.id,
      n,
      ...(!b.legacy && kind.startsWith('charge') ? [u.approach] : []),
    ])
  }
  let fallen = []
  for (let u of live)
    if (!u.hp) {
      u.dead = b.tick
      b.events.push([b.tick, 'death', u.id])
      if (u.k === 5) fallen.push(u.team)
    }
  if (fallen.length || b.tick >= limit) {
    b.result = {
      winner: fallen.length === 1 ? 1 - fallen[0] : -1,
      reason: ['timeout', 'commander', 'both'][fallen.length],
      tick: b.tick,
    }
    b.events.push([b.tick, 'end', b.result.winner, b.result.reason])
  }
}
export function finish(b) {
  while (!b.result) step(b)
  return b
}
export const report = (b) =>
  JSON.parse(
    JSON.stringify({
      tick: b.tick,
      memory: b.memory,
      decisions: b.decisions,
      units: b.units,
      arrows: b.arrows,
      events: b.events,
      result: b.result,
    }),
  )


