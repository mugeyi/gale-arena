import { tableState } from './planner.js'
import { tacticalState } from './tactics.js'
import { meterProgram } from './program.js'
import { limits, previous } from './plan-limits.js'
import { combatVersion } from './combat-v2/version.js'
import { waiting } from './combat-v2/obstruction.js'
import { giveWay, obstructed } from './combat-v2/spacing.js'
import { readyLine, adjust, exchange } from './combat-v2/formation.js'
import { settings } from './combat-v2/settings.js'
import * as balance from './combat-v2/tactics.js'
import * as field from './combat-v2/field.js'
import * as infantry from './combat-v2/melee.js'
import {
  currentRules,
  bowGates,
  blade,
  archer,
  occupiedUntil,
  reserveHands,
  enemyGap,
  issueKit,
  isMounted,
  maxPace,
  profile,
  changing,
  equipped,
  measureRide,
  updateLoadout,
  interruptLoadout,
  straightAcceleration,
} from './cavalry.js'
import { emptyCredit, recordCredit } from './combat-v2/credit.js'
import { attach, down, recoveryLeft, unseat, recover, slide } from './mounts.js'
import { bypass } from './bypass.js'
import {
  actual,
  formed,
  lane,
  fronts,
  melee,
  nearestPenalty,
  armor,
  shotPoint,
} from './conditions.js'
import { roster, decide, feedback, plans, validate, rankTurn, retainRanks } from './orders.js'
export const hz = 20,
  limit = 120 * hz
// hp, run speed, reach, damage, recovery cycle, windup (ticks)
export const stats = [
  [110, 2.35, 1.55, 25, 43, 6],
  [86, 2.6, 2.65, 24, 48, 8],
  [67, 2.6, 21, 21, 58, 15],
  [130, 6.35, 2.95, 23, 45, 7],
  [94, 5.85, 18, 17, 56, 13],
  [165, 5.3, 2, 31, 34, 6],
]
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export { ground } from './terrain.js'
import { uphill } from './terrain.js'
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const distance = (u, v) => Math.hypot(u.x - v.x, u.z - v.z)
function hash(s) {
  s = Math.imul(s ^ (s >>> 16), 0x7feb352d)
  s = Math.imul(s ^ (s >>> 15), 0x846ca68b)
  return ((s ^ (s >>> 16)) >>> 0) / 4294967296
}
// The short form is the public API. Accept the old positional layout only
// for an unambiguous current game, so legacy scripts cannot relabel a run.
export function startBattle(seed, red, blue, counts, other, slopes = false) {
  return init(seed, red, blue, counts, other, false, false, true, true, slopes)
}
export function init(
  seed = 1,
  red = plans[0],
  blue = plans[1],
  counts = roster,
  other = counts,
  legacy = false,
  classic = false,
  routing = true,
  tight = true,
  slopes = false,
  ruleset = currentRules,
  version = combatVersion,
) {
  if (
    legacy !== false ||
    classic !== false ||
    routing !== true ||
    tight !== true ||
    ruleset !== currentRules ||
    version !== combatVersion ||
    typeof slopes !== 'boolean'
  )
    throw Error('仅支持战斗 V2 和现行移动规则，旧档请使用原版环境复算')
  const accepted = [red, blue].map((p) => validate(p))
  const bills = accepted.map((p) => meterProgram(p))
  const slots = bills.every((bill) => bill.v5) ? previous.registers : limits.registers
  const b = {
    combatVersion,
    notes: [],
    ruleset,
    slopes,
    tick: 0,
    seed: seed >>> 0,
    plans: accepted,
    memory: [Array(slots).fill(0), Array(slots).fill(0)],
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
      const cols = k >= 3 ? 7 : [14, 13, 11][k],
        gap = k >= 3 ? 2.05 : 1.2
      for (let j = 0; j < n; j++) {
        let row = Math.floor(j / cols),
          z = ((j % cols) - (Math.min(cols, n - row * cols) - 1) / 2) * gap
        if (k === 3 || k === 4) {
          z += (k === 3 ? 1 : -1) * (9 + (gap * (Math.min(cols, n) - 1)) / 2)
          z += k === 3 ? 6 : -6
        }
        const pike = -40 - Math.ceil(list[0] / 14) * 1.7
        const bow = pike - Math.ceil(list[1] / 13) * 1.7 - 2
        const x = [-40, pike, bow, -43, -43, -52][k] - row * (k >= 3 ? 3 : 1.7)
        let idx = b.units.filter((u) => u.team === team).length
        b.units.push({
          id: b.units.length,
          idx,
          team,
          sign,
          k,
          j,
          ...issueKit(k, ruleset),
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
  if (bills.some((x) => x.tactical))
    b.tactics = bills.map((bill, t) => (bill.tactical ? tacticalState(t ? other : counts) : null))
  if (bills.some((x) => x.planner))
    b.tables = accepted.map((p) => (p.planner ? tableState(p.planner) : null))
  if (accepted.some((p) => p.planner?.feedback)) b.credit = b.units.map(emptyCredit)
  attach(b)
  if (b.plans.some((p) => p.rules.some(rankTurn))) b.rankTurns = true
  return b
}
const fixed = (x) => (Math.round(Math.abs(x) * 1e7) * Math.sign(x)) / 1e7 || 0

export function observe(live, team, tight = true, tick = 0, mounts = undefined) {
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
        speed: t === team ? u.speed : fixed(actual(u)),
        actual: fixed(actual(u)),
        reach: changing(u) || down(u) ? 0 : profile(u, stats[u.k])[2],
        ...(mounts ? { unhorsed: +!!u.fall, rising: +down(u) } : {}),
        braced: +formed(u, live),
        ...(u.mounted === undefined
          ? {}
          : {
              mounted: +u.mounted,
              kit: u.kit ?? 0,
              switching: +changing(u),
              buckler: +!!u.buckler,
              level: (u.level ?? 0) / 11,
            }),
        ...(t !== team
          ? {}
          : {
              ...(mounts
                ? { horse: mounts[u.mount]?.hp ?? 0, recover: recoveryLeft(u, tick) }
                : {}),
              ready: Math.max(0, u.ready - tick),
              top: maxPace(u, stats[u.k][1]),
              ...(u.fast ? { fast: true, straight: u.straight } : {}),
              ...(u.secondary
                ? {
                    pressure: u.pressure,
                    ...(archer(u) ? { pinned: u.pinned } : {}),
                    free: u.free,
                    proximity: enemyGap(u, live),
                    lock: Math.max(0, occupiedUntil(u) - tick),
                    forward:
                      (u.fall ? undefined : u.forward) ??
                      fixed(Math.max(0, u.sign * (u.vx * Math.cos(u.a) + u.vz * Math.sin(u.a)))),
                    wait: changing(u) ? u.pending : 0,
                  }
                : {}),
              lane: fixed(lane(u, live)),
              run: u.run,
              wind: u.wind,
              penalty: tight && !equipped(u) && !changing(u) ? nearestPenalty(u, live) : 0,
              transit: +!!u.cmd?.transit,
              jam: u.jam,
              contact: u.contact,
              cmd: u.cmd && { ...u.cmd, x: u.cmd.x * sign, z: u.cmd.z * sign },
            }),
      }))
  return [view(team), view(1 - team)]
}
const X = 72,
  Z = 48
function orders(b, live, trace) {
  const snapshots = [
    observe(live, 0, true, b.tick, b.mounts),
    observe(live, 1, true, b.tick, b.mounts),
  ]
  for (let team of [0, 1]) {
    let [own, enemies] = snapshots[team]
    if (b.plans[team].planner?.feedback) for (const u of own) Object.assign(u, b.credit[u.id])
    if (b.tables?.[team])
      for (const roster of snapshots[team]) for (const u of roster) u.slot = b.units[u.id].idx
    // A batch shares the team's immutable diagnostics. Only live, selected
    // members receive per-actor rows. The original single-actor API still works.
    let watch
    if (trace instanceof Map) {
      const members = new Map()
      for (const u of own) if (trace.has(u.id)) members.set(u.id, trace.get(u.id))
      if (members.size) watch = { members }
    } else if (trace && own.some((u) => u.id === trace.id)) watch = trace
    if (watch) watch.before = b.memory[team].slice()
    let commands = decide(
      b.plans[team],
      own,
      enemies,
      b.tick / hz,
      b.memory[team],
      b.slopes,
      !!b.rankTurns,
      !b.legacyReturn,
      watch,
      b.tactics?.[team],
      b.tables?.[team],
    )
    if (watch) {
      watch.after = b.memory[team].slice()
      if (watch.members) {
        for (const row of watch.members.values()) {
          row.before = watch.before
          row.after = watch.after
          if (watch.signals) row.signals = watch.signals
          if (watch.planner) row.planner = { ...watch.planner, ...row.planner }
        }
      }
    }
    let map = new Map(own.map((u) => [u.id, u]))
    for (let u of own) b.units[u.id].cmd = null
    let groups = []
    for (let [id, cs] of Map.groupBy(commands, (c) => c.column ?? c.group)) {
      if (cs[0].rankReturn) b.rankReturn = true
      if (!b.legacyRanks && retainRanks(cs, map, b.plans[team].rules[cs[0].group]))
        b.rankMerge = true
      const members = cs.map((c) => map.get(c.id)),
        sign = team ? -1 : 1
      const mean = (fn) => cs.reduce((sum, c) => sum + fn(c), 0) / cs.length
      let mode = cs[0].mode,
        formed = mode === 'move' || mode === 'hold'
      const info = feedback(members.map((u, i) => ({ ...u, cmd: cs[i] })))
      const dx = mean((c) => c.x) - info.cx,
        dz = mean((c) => c.z) - info.cz
      let len = Math.hypot(dx, dz)
      let slowest = Math.min(...members.map((u) => u.top))
      let status = info.engaged
        ? 'engaged'
        : info.blocked
          ? 'blocked'
          : formed && info.arrived
            ? 'arrived'
            : 'moving'
      groups.push({
        id,
        ...(cs[0].column != null ? { rule: cs[0].group, detached: true } : {}),
        team,
        mode,
        status,
        ids: cs.map((c) => c.id),
        ...('quota' in cs[0] ? { quota: cs[0].quota, candidates: cs[0].candidates } : {}),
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
        let ahead =
          len < 0.1 ? 0 : ((c.x - u.x * sign - dx) * dx + (c.z - u.z * sign - dz) * dz) / len
        c.pace =
          formed && len > 1.4 && cs.length > 1
            ? fixed(
                clamp(
                  slowest * (0.64 + 0.28 * info.cohesion + 0.27 * ahead),
                  0.3,
                  maxPace(u, stats[u.k][1]),
                ),
              )
            : maxPace(u, stats[u.k][1])
        c.x = fixed(clamp(c.x * sign, -X, X))
        c.z = fixed(clamp(c.z * sign, -Z, Z))
        c.face = fixed(c.face)
        const prev = map.get(c.id).cmd
        if (
          prev &&
          c.mode === 'hold' &&
          (prev.group === c.group ? prev.transit : distance(u, c) > 3)
        ) {
          c.transit = true
          c.pace = maxPace(u, stats[u.k][1])
        }
        u.cmd = c
        if (watch) {
          const row = watch.members ? watch.members.get(u.id) : watch.id === u.id && watch
          if (row) row.issued = { ...c }
        }
      }
    }
    b.groups[team] = groups
  }
  b.decisions.push({ tick: b.tick, groups: b.groups.flat() })
}
const towards = (u, v) => Math.atan2((v.z - u.z) * u.sign || 0, (v.x - u.x) * u.sign || 0)
// Read only simultaneous positions and last step velocities. Bias persists through a pass.
// A waiting rider can have a teammate directly ahead while the closest
// opponent is still beyond reach. Probe both shoulders in the local frame.
// Only use the snapshot of positions. Integer sums are order independent.
function openShoulder(u, live, obstacle, fx, fz, fallback) {
  let cost = 0
  for (const v of live) {
    if (v === u || v === obstacle) continue
    const x = v.x - u.x,
      z = v.z - u.z
    if (Math.abs(x) > 3.6 || Math.abs(z) > 3.6) continue
    const front = x * fx + z * fz - 0.85,
      side = z * fx - x * fz
    const radiusSq = (u.r + v.r + 0.35) ** 2
    const negative = front * front + (side + 1.3) ** 2
    const positive = front * front + (side - 1.3) ** 2
    cost += Math.round(100 * (Math.max(0, radiusSq - negative) - Math.max(0, radiusSq - positive)))
  }
  return cost > 35 ? 1 : cost < -35 ? -1 : fallback
}
function detour(u, live, face, left, top, tick, close) {
  const fx = Math.cos(face) * u.sign,
    fz = Math.sin(face) * u.sign
  let nearest = Math.min(left, 1.2 + top * 0.48),
    obstacle,
    offset
  for (const v of live) {
    if (v === u || v.team !== u.team) continue
    const x = v.x - u.x,
      z = v.z - u.z,
      front = x * fx + z * fz
    if (front < 0.15 || front >= nearest || v.vx * fx + v.vz * fz > top * 0.72) continue
    const lat = z * fx - x * fz
    if (Math.abs(lat) >= u.r + v.r + 0.12) continue
    nearest = front
    offset = lat
    obstacle = v
  }
  if (!obstacle) return face
  if (u.passId !== obstacle.id || tick > u.passUntil) {
    u.passId = obstacle.id
    const fallback = Math.abs(offset) < 0.05 ? (u.idx > obstacle.idx ? 1 : -1) : -Math.sign(offset)
    u.passSide = close ? openShoulder(u, live, obstacle, fx, fz, fallback) : fallback
  }
  u.passUntil = tick + 10
  // Request the widest normal detour here. Angular speed, acceleration and
  // collision constraints still apply to the resulting movement.
  if (close) return face + u.passSide * 1.24
  const clearance = u.r + obstacle.r + 0.22 + offset * u.passSide
  return face + u.passSide * Math.min(1.24, Math.atan2(clearance, nearest * 0.72))
}
function move(b, u, live, choices, trace) {
  const [, , , , cycle, wind] = profile(u, stats[u.k]),
    baseSpeed = stats[u.k][1],
    top = maxPace(u, baseSpeed),
    m = isMounted(u),
    lance = m && u.k === 3 && !equipped(u) && !changing(u),
    bowRole = archer(u),
    drawingBlade = bowRole && (changing(u) ? u.change.to === 1 : equipped(u))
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
  if (u.fast) u.nearContact = dmin < 3.4
  // Guard only the local pocket. Once separated, use the ordered bow
  // distance even before it comes back into the hands. No sword chase.
  const defending = drawingBlade && u.proximity < bowGates(u)[2]
  const arch = bowRole && !defending
  const reach = defending ? blade(u)[2] : bowRole ? stats[u.k][2] : profile(u, stats[u.k])[2]
  let target = b.units[c?.target]
  const override = defending
    ? 'self-defense'
    : !target?.hp
      ? c
        ? 'target-down'
        : 'no-command'
      : dmin < (c?.ignore ?? 0)
        ? 'ignore'
        : c?.mode === 'hold' && dmin <= reach && distance(u, target) > reach
          ? 'hold-reach'
          : null
  if (override) target = closest
  if (trace && trace.id === u.id)
    trace.execution = { ordered: c?.target ?? null, target: target.id, override }
  let d = distance(u, target),
    goal = c || u,
    face = c?.face ?? u.a
  if (c?.transit && distance(u, c) <= 1.35) c.transit = false
  let combat = c && c.mode !== 'move' && !c.transit,
    aim = combat && d <= reach
  const defendingKite = defending && c?.mode === 'kite'
  // A kiter keeps trying to leave. Only a blocked or prolonged failed
  // escape buys one stationary turn toward a foe already inside reach.
  // No pursuit and no new order: the old radius is recovered immediately.
  if (bowRole && u.secondary) {
    if (!defendingKite || !aim || !equipped(u) || changing(u)) u.turnBack = 0
    else if (
      u.turnBack <= b.tick &&
      !u.wind &&
      b.tick >= u.ready &&
      (u.jam >= 5 || u.pinned >= 28)
    ) {
      u.turnBack = b.tick + 22
      u.pinned = 0
    }
  }
  const counter = defendingKite && u.turnBack > b.tick
  u.contact = !!(
    combat && dmin <= (bowRole ? (changing(u) ? 0 : profile(u, stats[u.k])[2]) : reach)
  )
  if (combat) {
    if (counter) goal = u
    else if (c.mode === 'kite' && d < c.range - 1) {
      goal = {
        x: u.x + ((u.x - target.x) * 4) / Math.max(0.01, d),
        z: u.z + ((u.z - target.z) * 4) / Math.max(0.01, d),
      }
      aim = defendingKite && d <= reach
    } else if (
      c.mode === 'attack' ||
      c.mode === 'kite' ||
      (c.mode === 'hold' && (distance(target, c) < c.leash || (d < reach && !arch)))
    ) {
      // A close-combat destination must be reachable after separation. Otherwise
      // both sides keep pushing at full drive against the horse's front.
      const stop = arch
        ? c.mode === 'kite'
          ? c.range + 1
          : reach * 0.89
        : u.fast || target.fast
          ? Math.min(reach - 0.01, Math.max(reach * 0.82, u.r + target.r + 0.33))
          : reach * 0.82
      // A withdrawing enemy supplies the very space needed to resume
      // shooting. Read its previous velocity, not its current orders.
      const leavingPocket =
        defending && target.vx * (target.x - u.x) + target.vz * (target.z - u.z) > 0.85 * d
      goal = d > stop && !leavingPocket ? target : u
      if (leavingPocket) face = towards(u, target)
    }
    if (aim) face = towards(u, target)
  }
  if (u.braced && c?.mode === 'hold' && distance(u, c) < 0.9 && fronts(u, target)) goal = u
  // Mounted kite orders trace a lateral arc while maintaining the requested radius.
  const riding = !counter && m && u.k === 4 && c?.mode === 'kite' && d <= c.range + 2 && d > 0.1
  if (riding) {
    const dx = (target.x - u.x) / d,
      dz = (target.z - u.z) / d
    const radial = clamp((d - c.range) * 0.74, -1.6, 1.6)
    const side = u.j % 2 ? 1 : -1
    goal = { x: u.x + 4 * (radial * dx - side * dz), z: u.z + 4 * (radial * dz + side * dx) }
    aim = d <= reach
  }
  let left = distance(u, goal)
  if (left > 0.16 && !(aim && d <= reach && goal === u)) face = towards(u, goal)
  if (u.wind && (c?.mode === 'move' || (bowRole && u.secondary && c?.transit))) {
    if (trace?.id === u.id && trace.engagement) trace.engagement.cancelledWind = u.wind
    u.wind = 0
    u.animEnd = -100
  }
  if (u.wind) {
    let v = b.units[u.aim]
    if (!riding && (!defendingKite || counter)) {
      if (u.stroke?.axis != null) face = u.stroke.axis
      else if (u.field?.mode === 'mounted') face = u.field.axis ?? towards(u, v) - 0.51
      else if (v.hp) face = towards(u, v)
      left = u.charge && v.hp ? distance(u, v) : 0
    }
  }
  // Braking begins at 3.4 m. It must not disable steering in the remaining
  // gap before reach. Acquired melee targets still keep their facing.
  const pass =
    u.fast &&
    (!u.nearContact || (lance && dmin > reach)) &&
    !aim &&
    goal === target &&
    (u.jam >= 3 || (u.passUntil ?? 0) >= b.tick)
  if (!u.wind && left > 1.4 && (c?.transit || c?.mode === 'move' || pass)) {
    const waypoint =
      !b.legacyBypass && !m && c?.mode === 'move' && dmin > 6 && bypass(b, u, live, c)
    face = waypoint
      ? towards(u, waypoint)
      : detour(u, live, face, left, top, b.tick, pass && u.nearContact)
  }
  if (u.watch) {
    face = u.watch.axis
    left = 0
    aim = false
  }
  let da = wrap(face - u.a),
    turn = (m ? 3.6 - u.speed * 0.31 : 5.8) / hz
  u.pa = u.a
  // The old atan2(sin(angle),cos(angle)) identity can move half-grid
  // values across the rounding boundary on another JS engine. A single step
  // turns by less than pi, so at most one crossing needs to be unwrapped.
  const nextAngle = u.a + clamp(da, -turn, turn)
  u.a =
    nextAngle > Math.PI
      ? nextAngle - 2 * Math.PI
      : nextAngle < -Math.PI
        ? nextAngle + 2 * Math.PI
        : nextAngle
  let speed =
    left < 0.16
      ? 0
      : Math.min(
          goal === c ? c.pace : top,
          lance && goal === target ? top : Math.sqrt(left * (m ? 11 : 18)),
        ) * Math.max(0, Math.cos(da))
  if (riding) speed = Math.min(speed, 4.9)
  if (lance && u.wind && u.charge) speed = top * Math.max(0, Math.cos(da))
  // A faster straight gait is earned after real travel. Wheel, orbit and crowd
  // behaviour retain their previous caps and do not inherit a speed multiplier.
  const longRun =
    u.fast &&
    !riding &&
    Math.abs(da) < 0.24 &&
    (left > 4 || (lance && (goal === target || (u.wind && u.charge))))
  if (u.fast && (!longRun || u.straight < 7)) speed = Math.min(speed, baseSpeed)
  if (b.slopes && speed > 0)
    speed *= uphill(u.x, u.z, u.sign * Math.cos(u.a), u.sign * Math.sin(u.a))
  u.wanted = speed
  u.speed += clamp(
    speed - u.speed,
    -(m ? 8 : 16) / hz,
    (longRun && left > 4 && u.speed >= 1.4 ? straightAcceleration : m ? 3.5 : 10) / hz,
  )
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
  if (u.k === 3) {
    u.aligned = lance && u.speed >= 4.8 && Math.abs(da) < 0.32
    if (!u.aligned) u.run = 0
  }
  // On foot the rider looks straight ahead. Use the same quantised angle
  // as the body, including on the final step and in replay checkpoints.
  adjust(b, u, live)
  if (u.k === 4 && !m) u.look = u.oldLook = fixed(u.a)
  if (u.k === 4 && m) {
    const mark = u.wind ? b.units[u.aim] : target
    const look = !drawingBlade && (aim || u.wind) ? towards(u, mark) : u.a
    const prev = u.look ?? u.a
    u.oldLook = fixed(prev)
    const next = prev + clamp(wrap(look - prev), -0.27, 0.27)
    u.look = fixed(
      u.secondary
        ? next > Math.PI
          ? next - 2 * Math.PI
          : next < -Math.PI
            ? next + 2 * Math.PI
            : next
        : wrap(next),
    )
  }
  // Two fixed steps of anticipation for an already levelled rider. Use
  // velocities from the common input snapshot, never a future enemy order.
  // This can start an action, not authorise a hit outside the usual range.
  if (
    !aim &&
    combat &&
    lance &&
    u.fast &&
    u.level >= 9 &&
    u.run >= 8 &&
    u.aligned &&
    !u.wind &&
    d > reach &&
    d < reach + 1.9 &&
    goal === target
  ) {
    const closing =
      ((u.vx - target.vx) * (target.x - u.x) + (u.vz - target.vz) * (target.z - u.z)) / d
    const delta = Math.min(16.4, closing) / hz
    const forwardMount =
      target.mounted && Math.abs(Math.cos(towards(target, u) - target.before)) >= 0.62
    if (closing > 0 && (d - delta * 2 <= reach + 0.07 || (forwardMount && d - delta <= 4.05)))
      aim = true
  }
  // Use the same gate for diagnostics and action start. Keep the original
  // short circuit order. The reason only leaves the engine on traced steps.
  let blocked = null
  if (changing(u)) blocked = 'switching'
  else if (reserveHands(u)) blocked = 'hands'
  else if (drawingBlade && !defending) blocked = 'blade'
  else if (u.wind) blocked = 'windup'
  else if (!aim) {
    if (!c) blocked = 'no-command'
    else if (c.mode === 'move') blocked = 'move'
    else if (c.transit) blocked = 'transit'
    else if (u.watch) blocked = 'watch'
    else blocked = d > reach ? 'range' : 'no-aim'
  } else if (!(b.tick >= u.ready)) blocked = 'cooldown'
  else if (!(Math.abs(wrap(towards(u, target) - (equipped(u) ? u.a : (u.look ?? u.a)))) < 0.42))
    blocked = 'facing'
  const probe = trace?.id === u.id && trace.engagement
  if (probe) {
    const bearing = towards(u, target)
    const facing = equipped(u) ? u.a : (u.look ?? u.a)
    Object.assign(probe, {
      mode: c?.mode ?? null,
      transit: !!c?.transit,
      target: target.id,
      nearest: closest.id,
      near: dmin,
      distance: d,
      reach,
      facing,
      bearing,
      error: wrap(bearing - facing),
      cooldown: Math.max(0, u.ready - b.tick),
      switching: changing(u),
      pending: u.pending ?? 0,
      wind: u.wind,
      aim: !!aim,
      reason: blocked,
    })
  }
  if (!blocked) {
    if (waiting(b, u, target)) {
      if (probe) probe.reason = 'obstructed'
      return
    }
    if (lance && u.run >= 8 && giveWay(b, u, target, live)) {
      if (probe) probe.reason = 'give-way'
      return
    }
    target = balance.select(b, u, target, choices)
    if (probe) {
      probe.reason = 'started'
      probe.actionTarget = target.id
    }
    u.wind = wind
    if (counter) u.turnBack = b.tick + wind
    u.aim = target.id
    u.ready = b.tick + cycle
    u.charge = lance && u.run >= 8
    if (u.charge) {
      u.approach = u.run
      // The running pose is established before contact. Do not play a second
      // complete thrust while the horse moves past the intended contact.
      u.wind = u.fast && u.level >= 9 ? (target.mounted ? 3 : 2) : 4
    }
    u.animEnd = b.tick + u.wind - 1
    u.pre = u.wind
    infantry.begin(b, u, target, live)
    field.begin(b, u, target)
  }
}
export function separate(live) {
  // Work on a separate ordering so combat, targeting and ties still see the
  // original unit order. Rebuild the sweep after every simultaneous move.
  const line = live.slice()
  let largest = 0
  for (const u of line) largest = Math.max(largest, u.r)
  for (let pass = 0; pass < 3; pass++) {
    line.sort((a, b) => a.x - b.x)
    for (const u of line) u.dx = u.dz = 0
    for (let i = 0; i < line.length; i++) {
      const u = line[i], reach = u.r + largest + 0.3
      for (let j = i + 1; j < line.length; j++) {
        const v = line[j]
        if (v.x - u.x >= reach) break
        let x = u.x - v.x,
          z = u.z - v.z,
          r = u.r + v.r
        const margin = u.fast || v.fast ? 0.3 : 0
        if (Math.abs(x) >= r + margin || Math.abs(z) >= r + margin) continue
        // The forward part of a running horse needs more space than its
        // flank. Cap the pair correction so close-range combat stays possible.
        if (margin && x * x + z * z > 1e-10) {
          const along = Math.max(
            0,
            u.fast ? -u.sign * (x * Math.cos(u.a) + z * Math.sin(u.a)) : 0,
            v.fast ? v.sign * (x * Math.cos(v.a) + z * Math.sin(v.a)) : 0,
          )
          r += (margin * along * along) / (x * x + z * z)
        }
        let d = Math.sqrt(x * x + z * z)
        if (d >= r) continue
        if (!d) {
          x = u.team !== v.team ? -u.sign : (u.idx > v.idx ? 1 : -1) * u.sign
          d = 0.001
          x *= d
        }
        let f = ((r - d) * 0.5) / d
        // Each pair contributes opposite integer corrections. Sums stay
        // within exact integer range even with all 100 actors overlapping.
        const dx = Math.trunc(x * f * 1e8), dz = Math.trunc(z * f * 1e8)
        u.dx += dx
        u.dz += dz
        v.dx -= dx
        v.dz -= dz
      }
    }
    for (let u of live) {
      u.dx /= 1e8
      u.dz /= 1e8
      u.x = clamp(u.x + u.dx, -X, X)
      u.z = clamp(u.z + u.dz, -Z, Z)
    }
  }
}
function fire(b, u, v, mark = v) {
  let ticks = Math.max(3, Math.ceil((distance(u, v) * hz) / 24))
  mark = balance.trim(u, v, mark, settings.balance)
  ticks = balance.timeOfFlight(b, u, v, mark, ticks)
  if (obstructed(b, u, v, mark, ticks)) return false
  let n = hash(b.seed ^ Math.imul(509, u.idx + 1) ^ Math.imul(++u.shots, 691))
  const [x, z] = balance.scatter(
    settings.balance,
    u,
    mark,
    ticks / hz,
    shotPoint(u, mark, ticks / hz, 2 * n - 1, 2 * hash(n * 4294967296) - 1),
  )
  b.arrows.push({
    id: u.id,
    start: b.tick,
    end: b.tick + ticks,
    power: stats[u.k][3],
    riding: !!u.mounted,
    sx: u.x,
    sz: u.z,
    x: fixed(x),
    z: fixed(z),
  })
  b.events.push([b.tick, 'fire', u.id, v.id])
}
export function assertBattle(b) {
  if (
    b?.combatVersion !== combatVersion ||
    b.ruleset !== currentRules ||
    b.trial ||
    b.legacy ||
    b.classic
  )
    throw Error('仅支持正式战斗 V2 对局')
}
export function step(b, trace) {
  assertBattle(b)
  if (b.result) return
  const live = b.units.filter((u) => u.hp > 0)
  if (b.tick % 10 === 0) {
    orders(b, live, trace)
    if (b.credit) b.credit = b.units.map(emptyCredit)
  }
  b.tick++
  b.notes = []
  for (const u of live) u.braced = formed(u, live)
  // Keep incoming formation checks on a simultaneous pose snapshot.
  for (const u of live) u.before = u.a
  for (const u of live) recover(b, u)
  for (const u of live) if (!down(u)) updateLoadout(b, u, live)
  readyLine(b, live)
  const choices = balance.allocation(b, live)
  for (let u of live)
    if (down(u)) slide(b, u)
    else move(b, u, live, choices, trace instanceof Map ? trace.get(u.id) : trace)
  for (let u of live) {
    u.px = u.x
    u.pz = u.z
    u.x += u.dx
    u.z += u.dz
  }
  separate(live)
  const firstDamage = b.events.length
  const hits = []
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
    if ((u.k === 3 && !u.fall) || u.fast) {
      const forward = u.sign * (u.vx * Math.cos(u.a) + u.vz * Math.sin(u.a))
      // Lose drive when the solver stopped most of the intended travel.
      // Sideways crowd displacement cannot be carried over as mounted speed.
      if (u.fast && u.nearContact && forward < 0.72 * u.speed)
        u.speed = fixed(Math.max(0.55 * u.speed, forward + 0.1 * u.speed))
      measureRide(u, forward, Math.abs(wrap(u.a - u.pa)))
      if (u.k === 3)
        u.run = u.aligned && forward >= 4.8 ? fixed(u.run + Math.min(forward, u.speed) / hz) : 0
    }
  }
  for (const u of live) u.braced = formed(u, live)
  const verdicts = infantry.resolve(b, live)
  field.resolve(b, live, hits, verdicts, fire)
  for (const u of live) {
    // Only swept contacts can deal damage. Never resolve a missing action
    // by target distance, or a missing trajectory by the arrow's endpoint.
    if (!verdicts.has(u.id) && u.wind)
      throw Error('缺少战斗轨迹 ' + [b.tick, u.id, u.k, u.aim, u.kit])
    const hit = verdicts.get(u.id)
    if (!hit) continue
    const { v, factor, surface } = hit
    const [kind, raw] = melee(u, v, distance(u, v))
    hits.push([u, v, kind, Math.round(raw * factor), undefined, surface])
  }
  b.arrows = b.arrows.filter((a) => field.advance(b, live, a, hits))
  // Decide every recipient from the same post-movement snapshot. No
  // dismount, shield change or casualty can reroute the next simultaneous hit.
  const hitStart = b.events.length
  const losses = new Map()
  for (let [u, v, kind, raw, penalty, part] of hits) {
    if (field.horsePart(part)) {
      const horse = b.mounts[v.mount]
      horse.hit = b.tick
      losses.set(horse, (losses.get(horse) ?? 0) + raw)
      // Keep the original rider as the target key. Slot 4 is always
      // personnel damage. Slot 7 is mount damage, mutually exclusive.
      b.events.push([
        b.tick,
        kind + '-mount',
        u.id,
        v.id,
        0,
        kind === 'charge' ? u.approach : null,
        penalty ?? null,
        raw,
      ])
      continue
    }
    let n = Math.round(raw * (1 - armor[v.k]))
    if (part === 'shield') {
      n = Math.ceil(
        n * (v.buckler ? (kind === 'arrow' ? 0.68 : 0.84) : kind === 'arrow' ? 0.23 : 0.56),
      )
      kind += '-block'
    }
    v.hit = b.tick
    losses.set(v, (losses.get(v) ?? 0) + n)
    b.events.push([
      b.tick,
      kind,
      u.id,
      v.id,
      n,
      ...(kind.startsWith('charge') ? [u.approach] : penalty ? [null, penalty] : []),
    ])
  }
  if (b.credit && b.events.length > hitStart) recordCredit(b, b.events.slice(hitStart))
  if (losses.size) {
    for (const [v, n] of losses) v.hp = Math.max(0, v.hp - n)
    for (const u of live) if (u.mounted && (!u.hp || !b.mounts[u.mount].hp)) unseat(b, u)
  }
  let fallen = []
  for (let u of live)
    if (!u.hp) {
      u.dead = b.tick
      interruptLoadout(b, u)
      b.events.push([b.tick, 'death', u.id])
      if (u.k === 5) fallen.push(u.team)
    }
  infantry.after(b, live, verdicts)
  field.after(b, live)
  balance.aftermath(b, live, firstDamage)
  exchange(b)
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
  assertBattle(b)
  while (!b.result) step(b)
  return b
}
export function report(b) {
  assertBattle(b)
  return JSON.parse(
    JSON.stringify({
      combatVersion,
      ruleset: b.ruleset,
      tick: b.tick,
      memory: b.memory,
      ...(b.tactics ? { tactics: b.tactics } : {}),
      ...(b.credit ? { credit: b.credit } : {}),
      ...(b.tables ? { tables: b.tables } : {}),
      decisions: b.decisions,
      units: b.units,
      mounts: b.mounts,
      arrows: b.arrows,
      events: b.events,
      result: b.result,
    }),
  )
}
