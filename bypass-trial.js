import { init, step } from './sim.js'
import { recording } from './replay.js'
import { blank, tests as ranks } from './rank-trial.js'
export const end = 2399
export const cases = {
  pass3: { n: 3 },
  pass5: { n: 5 },
  pass7: { n: 7 },
  pass1: { n: 1 },
  pass2: { n: 2 },
  pass4: { n: 4 },
  left: { n: 5, offset: -1.05 },
  right: { n: 5, offset: 1.05 },
  slightL: { n: 3, offset: -0.15 },
  slightR: { n: 3, offset: 0.15 },
  edgeL: { n: 3, z: -46.6 },
  edgeR: { n: 3, z: 46.6 },
  gap: { n: 2, gap: 3 },
  open: { n: 3, z: 9, offset: -9 },
  wait: { n: 3, wait: true },
  sealed: { n: 8, sealed: true },
  manual: { n: 3, manual: true },
  forward: { n: 14, forward: true },
  seed73: { n: 3, seed: 73 },
  redirect: { n: 3, redirect: true },
}
export function setup(name, side = 0, before = false) {
  const {
    n,
    z = 0,
    offset = 0,
    gap,
    wait,
    sealed,
    manual,
    forward,
    seed = 17,
    redirect,
  } = cases[name]
  const hold = (x, z, cols) => ({ group: 'guard', mode: 'hold', at: [x, z], cols, face: 0 })
  const move = (x, z, until) => ({
    group: 'pike',
    mode: 'move',
    at: [x, z],
    cols: 1,
    face: 0,
    ...(until ? { until } : {}),
  })
  let wall = hold(-40, z, n)
  if (gap) wall.gap = gap
  const rules = forward
    ? ranks.forward
    : [
        ...(sealed
          ? Array.from({ length: 8 }, (_, i) => ({
              ...hold(
                -41.7 + 1.25 * Math.cos((i * Math.PI) / 4),
                1.25 * Math.sin((i * Math.PI) / 4),
                1,
              ),
              slice: [i, i + 1],
            }))
          : wait
            ? [{ ...wall, until: 1 }, hold(-40, 8, n)]
            : [wall]),
        ...(manual ? [move(-42, 0.3, 2), move(-42, 3, 4), move(-37, 3, 7)] : []),
        ...(redirect ? [move(-31, 0, 3), move(-48, -3)] : [move(-31, z + offset)]),
      ]
  const active = { name: 'Probe', rules }
  const b = init(seed, side ? blank : active, side ? active : blank, [n, forward ? 0 : 1, 0, 0, 0])
  if (before) b.legacyBypass = true
  for (const u of b.units.filter((u) => u.team === side)) {
    if (sealed && !u.k) {
      u.x = u.sign * rules[u.idx].at[0]
      u.z = u.sign * rules[u.idx].at[1]
    } else if (!u.k && (gap || z)) u.z = (z + (u.idx - (n - 1) / 2) * (gap ?? 1.2)) * u.sign
    else if (u.k === 1) u.z = (z + offset) * u.sign || 0
  }
  return b
}
const r = (x) => +x.toFixed(5)
export const distance = (u) => Math.hypot(u.x - u.cmd.x, u.z - u.cmd.z)
export const squad = (b, side) => b.units.filter((u) => u.team === side && u.k !== 5)
export function run(name = 'pass3', side = 0, before = false, observe = null, record = false) {
  const b = setup(name, side, before),
    tape = record ? recording(b) : null
  const members = squad(b, side),
    p = members.at(-1)
  const stats = members.map((u) => ({
    idx: u.idx,
    first: null,
    stable: null,
    jam: 0,
    peak: 0,
    path: 0,
    net: 0,
    turn: 0,
    routes: [],
    samples: [],
  }))
  const origin = members.map((u) => [u.x, u.z]),
    frames = [{ path: 0, net: 0, jam: [0, 0], x: p.x, z: p.z }]
  let stable = null,
    guardStable = null,
    minSep = Infinity,
    firstTouch = null,
    clear = null,
    peakSide = 0
  const changes = [],
    turns = members.map(() => 0)
  let guardRest = null
  for (let t = 1; t <= end; t++) {
    step(b)
    tape?.save(b)
    let out = 0,
      guards = 0
    for (const [i, u] of members.entries()) {
      const s = stats[i],
        d = cases[name].manual && u.k === 1 ? Math.hypot(u.x + 31 * u.sign, u.z) : distance(u)
      turns[i] += Math.abs(Math.atan2(Math.sin(u.a - u.pa), Math.cos(u.a - u.pa)))
      s.turn = r(turns[i])
      const m = b.passes?.[u.id]
      if (m?.last === t && m.route) {
        const points = m.route.map((q) => [r(q.x * u.sign), r(q.z * u.sign)])
        if (s.routes.at(-1)?.[1]?.length !== points.length) s.routes.push([t, points])
      } else if (s.routes.at(-1)?.[1]) s.routes.push([t, null])
      if (d < 1.2) {
        s.first ??= t
        s.stable ??= t
      } else {
        s.stable = null
        out++
        if (!u.k) guards++
      }
      s.jam += +(u.jam > 0)
      if (u.jam > 0 && t >= 300) s.lateJam = (s.lateJam ?? 0) + 1
      s.peak = Math.max(s.peak, r(d))
      s.path = r(u.path)
      s.net = r(Math.hypot(u.x - origin[i][0], u.z - origin[i][1]))
      s.distance = r(d)
      if ([1, 6, 12, 30, 60, 100, 150, 200, 299, 300, 600, 2399].includes(t))
        s.samples.push([t, r(u.x * u.sign), r(u.z * u.sign), r(d), s.path, s.net, s.jam])
      if (u === p && !cases[name].forward) {
        const prev = changes.at(-1)
        const current = (u.passUntil ?? 0) >= t
        const id = current ? b.units[u.passId].idx : null,
          dir = current ? u.passSide : null
        if (!prev || prev[1] !== id || prev[2] !== dir) changes.push([t, id, dir])
      }
    }
    stable = out ? null : (stable ?? t)
    guardStable = guards ? null : (guardStable ?? t)
    guardRest = members.every((u) => u.k || distance(u) < 0.16) ? (guardRest ?? t) : null
    if (!cases[name].forward) {
      for (const u of members.slice(0, -1)) {
        const sep = Math.hypot(p.x - u.x, p.z - u.z)
        if (sep < 0.880001) firstTouch ??= t
        minSep = Math.min(minSep, sep)
      }
      if (p.x * p.sign >= -39.12) clear ??= t
      peakSide = Math.max(peakSide, Math.abs(p.z - origin.at(-1)[1]))
    }
    if (record)
      frames.push({
        path: p.path,
        net: stats.at(-1).net,
        x: p.x,
        z: p.z,
        jam: [stats.at(-1).jam, stats.slice(0, -1).reduce((a, s) => a + s.jam, 0)],
      })
    observe?.(b, members)
  }
  return {
    b,
    tape,
    frames,
    data: {
      stable,
      guardStable,
      guardRest,
      firstTouch,
      clear,
      minSep: Number.isFinite(minSep) ? r(minSep) : null,
      peakSide: r(peakSide),
      changes,
      stats,
    },
  }
}
