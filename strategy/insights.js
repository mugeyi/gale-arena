import { contactLog } from './contact.js'
import { creditStep } from '../combat-v2/credit.js'

// Offline only. Keep ordered debrief attribution separate from event amounts.
// Consume every hit, including non-selected actors and steps before a trace window.
const inc = (o, k) => {
  o[k] = (o[k] ?? 0) + 1
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const isCav = (u) => u.k === 3 || u.k === 4
export function insights(b, ids, from, radius = 3) {
  const hp = b.units.map((u) => u.hp),
    horses = b.units.map((u) => b.mounts?.[u.mount]?.hp ?? 0)
  const commanders = b.units.filter((u) => u.k === 5).sort((a, c) => a.team - c.team)
  const sides = commanders.map((u) => ({
    team: u.team,
    lord: u.id,
    firstHit: null,
    lastHit: null,
    fall: null,
    death: null,
    firstBreach: null,
    soloSteps: 0,
    soloClose: 0,
  }))
  const teams = [...new Set(ids.map((id) => b.units[id].team))]
  const coverage = Object.fromEntries(
    teams.map((t) => [
      t,
      b.plans[t].rules.map((_, rule) => ({ rule, offers: 0, wins: 0, rounds: {}, rejected: {} })),
    ]),
  )
  const actors = Object.fromEntries(
    ids.map((id) => [
      id,
      {
        rules: {},
        registrations: 0,
        moves: 0,
        ordered: 0,
        changed: 0,
        changedBy: {},
        preferences: {},
        starts: 0,
        hits: 0,
        credit: { damage: 0, horse: 0, hits: 0 },
        damage: 0,
        horse: 0,
        excess: 0,
        horseExcess: 0,
      },
    ]),
  )
  const contact = contactLog(commanders, from, radius)
  const bounds = []
  function settle(events, rows) {
    if (b.tick > from && events.length)
      creditStep(
        events,
        b.units,
        (id, mounted) => (mounted ? horses[id] : hp[id]),
        (r) => {
          const a = actors[r.id]
          if (a) {
            a.credit.hits += r.hits
            a.credit[r.mounted ? 'horse' : 'damage'] += r.loss
          }
          for (const key of [r.id, r.target]) {
            const row = rows?.get(key)
            if (row) (row.credit ??= []).push({ ...r, tick: b.tick })
          }
        },
      )
    for (const [tick, kind, id, target, person, , , mount] of events) {
      const unit = b.units[id]
      if (kind === 'unseated' && unit.k === 5) sides[unit.team].fall = tick
      if (kind === 'death' && unit.k === 5) sides[unit.team].death = tick
      if (!(person > 0 || mount > 0)) continue
      const ledger = mount ? horses : hp,
        amount = mount || person
      const loss = Math.min(ledger[target], amount)
      ledger[target] -= loss
      const hit = {
        tick,
        kind,
        id,
        target,
        amount,
        loss,
        remaining: ledger[target],
        excess: amount - loss,
        part: mount ? 'horse' : 'person',
      }
      const victim = b.units[target]
      if (!mount && victim.k === 5 && loss) {
        const side = sides[victim.team]
        if (!side.firstHit) {
          side.firstHit = hit
          side.nearbyAllies = b.units.filter(
            (u) => u.team === victim.team && u !== victim && u.hp && distance(u, victim) <= 5,
          ).length
        }
        side.lastHit = hit
      }
      if (tick <= from) continue
      for (const key of [id, target]) {
        const row = rows?.get(key)
        if (row) (row.settled ??= []).push(hit)
      }
      const a = actors[id]
      if (a) {
        a.hits++
        a[mount ? 'horse' : 'damage'] += loss
        a[mount ? 'horseExcess' : 'excess'] += amount - loss
        a.firstHit ??= hit
        a.lastHit = hit
      }
    }
    for (const side of sides) {
      const lord = b.units[side.lord]
      let alive = 0,
        nearest = null
      for (const u of b.units) {
        if (!u.hp) continue
        if (u.team === side.team) {
          alive++
          continue
        }
        const d = distance(u, lord)
        if (nearest === null || nearest > d) nearest = d
        if (lord.hp && d <= 8 && isCav(u))
          side.firstBreach ??= { tick: b.tick, id: u.id, mounted: u.mounted }
      }
      side.alive = alive
      side.hp = lord.hp
      side.nearest = nearest
      if (lord.hp && alive === 1) {
        side.soloSteps++
        if (nearest !== null && nearest <= 5) side.soloClose++
      }
    }
  }
  function observe(row) {
    const a = actors[row.id]
    if (row.engagement) contact.observe(row, a)
    for (const r of row.rules ?? []) {
      const rule = coverage[row.team][r.rule]
      rule.offers++
      if (r.selected) {
        rule.wins++
        inc(rule.rounds, r.round ?? 1)
        rule.first ??= { tick: row.tick, id: row.id }
      } else inc(rule.rejected, r.rejected)
    }
    if (row.selection?.limit) a.registrations++
    if (row.winner !== undefined) inc(a.rules, row.winner)
    if (row.preference) inc(a.preferences, row.preference.reason)
    if (row.started) {
      a.starts++
      a.firstStart ??= row.started
    }
    if (row.dispatch?.reason) a.firstMiss ??= { tick: row.tick, reason: row.dispatch.reason }
    const e = row.execution
    if (e) {
      a.moves++
      if (e.ordered !== null) a.ordered++
      if (e.changed) {
        a.changed++
        inc(a.changedBy, e.override)
        a.firstChange ??= { tick: row.tick, ...e }
      }
    }
    // Planner log is shared by all watched actors of one side.
    if (
      row.planner?.bounds.length &&
      bounds.length < 16 &&
      !bounds.some((x) => x.tick === row.tick && x.team === row.team)
    )
      bounds.push({
        team: row.team,
        tick: row.tick,
        samples: row.planner.bounds,
        reads: row.planner.invalidReads,
        writes: row.planner.outOfBounds,
      })
  }
  return {
    settle,
    observe,
    sample: contact.sample,
    output: {
      radius,
      attribution: 'debrief-order/1',
      creditMethod: 'proportional/1',
      coverage,
      actors,
      bounds,
      sides,
    },
  }
}
