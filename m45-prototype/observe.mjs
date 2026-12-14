import assert from 'node:assert/strict'
import { hash } from './build.mjs'
import { plain } from './session.mjs'
import { silhouette } from '../conditions.js'
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
function flight(a, g) {
  const h = g(a.sx, a.sz) + (a.riding ? 2.18 : 1.44),
    dh = g(a.x, a.z) + 1 - h
  let line = Infinity,
    arc = Infinity
  for (let j = 0; j <= 128; j++) {
    const f = j / 128,
      d = h + dh * f - g(a.sx + (a.x - a.sx) * f, a.sz + (a.z - a.sz) * f)
    line = Math.min(line, d)
    arc = Math.min(arc, d + 0.01225 * (a.end - a.start) ** 2 * f * (1 - f))
  }
  return { line, arc }
}
const total = (list, key) => list.reduce((s, v) => s + v[key], 0)
export function observer(row, sim, b) {
  const t0 = b.units.map((u) => u.hp)
  const stats = [0, 1].map((team) => ({
    team,
    firstZone: null,
    lastZone: null,
    firstHit: null,
    guardArrive: null,
    bowArrive: null,
    firstReady: null,
    firstCharge: null,
    longestJam: 0,
    blocked: 0,
    formed: 0,
    runs: 0,
    charges: 0,
    kite: 0,
    exposed: 0,
    opportunities: 0,
    guardPath: 0,
    bowPath: 0,
    bowExposed: 0,
    volleyHits: 0,
    fire: 0,
    cut: 0,
    nearCut: 0,
    miss: 0,
    over: 0,
    loss: 0,
    horse: 0,
    hitBow: 0,
    hitGuard: 0,
    maxAdvance: -100,
    firstMove: null,
    firstWindow: null,
    firstShot: null,
  }))
  const record = {
    times: [],
    arrows: [],
    trace: [],
    timeline: [],
    groups: [],
    snapshots: {},
    history: [],
    diagnostic: [],
    frames: [],
  }
  let ne = 0,
    lastDecision = '',
    command = '',
    releases = 0,
    terminals = 0
  const prior = b.units.map((u) => u.hp),
    units = [0, 1].map((i) => b.units.filter((u) => u.team === i)),
    due = new Map()
  const byId = new Map(),
    alive = new Set()
  const tape = ['window-A0', 'window-C11', 'pass-C11', 'volley-C11', 'shift-C111a'].includes(row.key)
  function observe(ms) {
    const t = b.tick,
      events = b.events.slice(ne)
    ne = b.events.length
    const fired = b.arrows.filter((a) => a.start === t)
    const cost = fired.map((a) => a.cover?.evals ?? 0)
    record.times.push([
      ms,
      fired.length,
      cost.reduce((x, y) => x + y, 0),
      b.arrows.length,
      Buffer.byteLength(JSON.stringify(b.arrows)),
    ])
    if (tape && (row.name !== 'shift' || (t >= 420 && t <= 870)))
      record.frames.push({
        tick: t,
        units: b.units,
        mounts: b.mounts,
        arrows: b.arrows,
        ne,
        result: b.result,
      })
    if (record.frames.at(-1)?.tick === t)
      record.frames[record.frames.length - 1] = JSON.parse(JSON.stringify(record.frames.at(-1)))
    const before = b.units
      .filter((u) => u.hp || (u.dead === t && t > 0))
      .map((u) => (b.mounts[u.mount]?.exit === t && t > 0 ? { ...u, mounted: true } : u))
    for (const a of fired) {
      const u = b.units[a.id],
        target = events.find((e) => e[1] === 'fire' && e[2] === u.id)[3]
      const shot = {
        ...a,
        seq: u.shots,
        team: u.team,
        target,
        velocity: [b.units[target].vx, b.units[target].vz],
        ...flight(a, sim.ground),
      }
      record.arrows.push(shot)
      assert(!byId.has(u.id))
      byId.set(u.id, shot)
      alive.add(shot)
      if (!due.has(a.end)) due.set(a.end, [])
      due.get(a.end).push(shot)
      stats[u.team].fire++
      releases++
    }
    for (const [tick, kind, id, to, n, aux, , hp] of events) {
      if (kind === 'end') continue
      const u = b.units[id],
        s = stats[u.team]
      if (kind === 'terrain') {
        const a = byId.get(id)
        assert.equal(a.seq, aux.seq)
        assert.equal(tick, a.cover.cut.tick)
        assert(alive.delete(a))
        byId.delete(id)
        terminals++
        a.outcome = 'cut'
        s.cut++
      }
      if (kind.startsWith('charge')) {
        s.charges++
        s.firstCharge ??= t
      }
      if (n || hp) {
        s.firstHit ??= t
        if (kind.startsWith('arrow')) {
          const a = byId.get(id)
          assert.equal(a.end, t)
          assert(!a.cover?.cut)
          a.victim = to
          a.damage = [n, hp ?? 0]
          s.volleyHits++
        }
      }
    }
    for (const a of due.get(t) ?? []) {
      const victim = before
        .filter((v) => v.team !== a.team && dist(a, v) < silhouette(v, a))
        .sort((p, q) => dist(a, p) - dist(a, q))[0]?.id
      const s = stats[a.team]
      if (a.outcome === 'cut') {
        a.candidate = victim ?? null
        if (victim != null) s.nearCut++
      } else {
        assert.equal(victim, a.victim)
        assert(alive.delete(a))
        byId.delete(a.id)
        terminals++
        a.outcome = victim === undefined ? 'miss' : 'hit'
        if (a.outcome === 'miss') s.miss++
        if (a.line < -0.05 && a.arc > 0.05) s.over++
      }
    }
    assert.equal(releases - terminals, b.arrows.length)

    for (const s of stats) {
      const team = s.team,
        list = units[team],
        lord = list.at(-1),
        foes = units[1 - team].filter((v) => v.hp)
      const living = list.filter((u) => u.hp),
        zone = []
      let reserves = 0
      for (const u of list) {
        const hurt = prior[u.id] - u.hp
        prior[u.id] = u.hp
        if (u.k === 2) s.hitBow += hurt
        if (u.k === 0) s.hitGuard += hurt
        if (!u.hp) continue
        const x = u.x * u.sign,
          z = u.z * u.sign
        if (u.k !== 5) s.maxAdvance = Math.max(s.maxAdvance, x)
        if (
          (Math.abs(x + 32) < 10 && Math.abs(z - 10) < 13) ||
          (Math.abs(x - 32) < 10 && Math.abs(z + 10) < 13)
        )
          zone.push(u)
        if (u.jam >= 14) s.blocked++
        s.longestJam = Math.max(s.longestJam, u.jam)
        if (u.k === 1 && u.braced) s.formed++
        if (u.k === 3 && u.run >= 8) s.runs++
        if (u.k === 4 && u.cmd?.mode === 'kite') s.kite++
        if (
          (u.k === 0 || u.k === 2) &&
          foes.some((v) => (v.k === 2 || v.k === 4) && !v.kit && dist(u, v) <= (v.k === 2 ? 21 : 18))
        ) {
          if (u.k === 0) s.exposed++
          else s.bowExposed++
        }
        if (u.k === 2 && !u.kit && !u.change && !u.cmd?.transit && foes.some((v) => dist(u, v) <= 21)) {
          s.opportunities++
          s.firstWindow ??= t
        }
        if (!u.contact && u.k !== 5) reserves++
      }
      for (const [k, key] of [
        [0, 'guard'],
        [2, 'bow'],
      ]) {
        const group = living.filter((u) => u.k === k)
        s[key + 'Path'] = total(
          list.filter((u) => u.k === k),
          'path',
        )
        if (
          group.length &&
          group.filter((u) => u.cmd && ['move', 'hold'].includes(u.cmd.mode) && dist(u, u.cmd) < 1.2)
            .length >=
            0.75 * group.length
        )
          s[key + 'Arrive'] ??= t
      }
      if (zone.length) {
        s.firstZone ??= t
        s.lastZone = t
      }
      const horses = b.mounts.filter((m) => m.team === team)
      s.loss = list.reduce((v, u) => v + t0[u.id] - u.hp, 0)
      s.horse = horses.reduce((v, m) => v + m.capacity - m.hp, 0)
      s.seats = horses.filter((m) => m.dead).length
      s.lord = [lord.hp, lord.dead, lord.path]
      s.alive = living.length
      s.zone = zone.length
      s.guardZone = zone.filter((u) => u.k === 0).length
      s.lordZone = zone.includes(lord)
      s.contact = living.filter((u) => u.contact).length
      s.moveReady = living.filter((u) => !u.contact && u.mounted && u.k !== 5).length
      s.reserve = reserves
      if (
        team === Number(row.swap) &&
        living.filter((u) => u.k === 0 && Math.hypot(u.x * u.sign - 24, u.z * u.sign + 10) < 5).length >= 7
      )
        s.pocket ??= t
      const rel = row.name === 'shift' ? 560 : 680
      if (t > rel && team !== Number(row.swap)) {
        const bows = living.filter((u) => u.k === 2)
        if (bows.some((u) => u.cmd?.transit)) s.firstMove ??= t
        if (bows.length && bows.filter((u) => u.cmd && dist(u, u.cmd) < 1.2).length >= 0.75 * bows.length)
          s.firstReady ??= t
        if (fired.some((a) => b.units[a.id].k === 2 && b.units[a.id].team === team)) s.firstShot ??= t
      }
    }
    const normal = plain(b)
    if (t % 10 === 1 || t === 0) {
      command = hash(b.units.map((u) => u.cmd))
      lastDecision = hash(b.groups)
      record.groups.push([
        t,
        b.groups
          .flat()
          .map((g) => [g.team, g.id, g.mode, g.size, g.width, g.cohesion, g.arrived, g.blocked, g.cx, g.cz]),
      ])
    }
    const d = hash(normal)
    record.trace.push([
      d,
      command,
      hash(b.units.map((u) => [u.x, u.z])),
      hash(fired.map(({ cover, ...a }) => a)),
      hash(events),
      lastDecision,
    ])
    if (t % 10 === 0 || t === 1 || b.result || t === row.ticks)
      record.timeline.push([t, JSON.parse(JSON.stringify(stats))])
    if (row.name === 'window' && row.cover) {
      if (t === 0 || (!record.snapshots.flight && b.arrows.length))
        record.snapshots[t === 0 ? 'zero' : 'flight'] = JSON.stringify(b)
      const first = record.arrows.find((a) => a.cover?.cut)?.cover.cut.tick
      if (t === first - 1) record.snapshots.before = JSON.stringify(b)
      if (t === first) record.snapshots.after = JSON.stringify(b)
    }
  }
  return { observe, record }
}
