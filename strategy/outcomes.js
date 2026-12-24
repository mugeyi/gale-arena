import { creditStep } from '../combat-v2/credit.js'
import { check, digest } from './session.js'
import { pressure } from './pressure.js'

const ending = new Set(['arrive', 'wide', 'intercept', 'friend'])
const cancel = new Set([
  'cancel',
  'lost',
  'flinch',
  'range',
  'angle',
  'rear',
  'holdFire',
  'interrupted',
  'break',
])
const inc = (obj, key) => (obj[key] = (obj[key] ?? 0) + 1)
const triple = (n) => [n.id, n.start, n.end]
const flight = (a) => [a.id, a.flight.draw, a.start]
const groupKey = (id, target, mounted) => [id, target, +mounted].join('/')

// Keep the two conventions separate. Only the event-order ledger has a
// meaningful per-event value when one source hits the same body twice.
export function losses(events, units, health) {
  const groups = new Map(),
    remaining = new Map(),
    result = []
  creditStep(events, units, health, (g) => groups.set(groupKey(g.id, g.target, g.mounted), g))
  for (const [tick, kind, id, target, hp, , , horse] of events) {
    if (!/^(arrow|strike|charge|checked|brace|cut)(-|$)/.test(kind)) continue
    const mounted = horse !== undefined,
      amount = mounted ? horse : hp
    const key = groupKey(id, target, mounted),
      group = groups.get(key)
    const victim = 2 * target + Number(mounted)
    const left = remaining.get(victim) ?? health(target, mounted),
      ordered = Math.min(left, amount)
    remaining.set(victim, left - ordered)
    result.push({
      tick,
      kind,
      id,
      target,
      mounted,
      amount,
      ordered,
      credit: group.hits === 1 ? group.loss : null,
      ...(group.hits > 1
        ? { group: [tick, id, target, mounted], groupHits: group.hits, groupCredit: group.loss }
        : {}),
    })
  }
  return result
}

export function outcomes(b, ids, header, radius) {
  const { from, swap, seed, field, slopes, source } = header
  const players = swap ? header.ids.toReversed() : header.ids
  const game = digest({ engine: header.environment.engine, seed, field, slopes, source, players })
  const direction = swap ? 'reverse' : 'forward'
  const selected = new Set(ids)
  const side = (u) => (u.team ^ Number(swap) ? 'b' : 'a')
  const slot = (id) => (id == null ? null : side(b.units[id]) + ':' + b.units[id].idx)
  const defense = pressure(b, from, radius, side)
  const hp = [],
    mount = [],
    attempts = new Map(),
    opening = [],
    damage = [],
    feedback = []
  const pending = new Map()
  let fired = 0
  function before(rows) {
    for (const u of b.units) {
      hp[u.id] = u.hp
      mount[u.id] = b.mounts?.[u.mount]?.hp ?? 0
    }
    if (b.tick === from) for (const a of b.arrows) if (selected.has(a.id)) opening.push(flight(a))
    if (b.tick % 10 === 0) {
      for (const [id, item] of pending) {
        if (b.tick >= from) {
          item.status = !hp[id]
            ? 'dead'
            : !b.plans[b.units[id].team].planner?.feedback
              ? 'disabled'
              : 'available'
          if (item.status === 'available') item.value = { ...b.credit[id] }
          feedback.push(item)
        }
      }
      pending.clear()
    }
    defense.before(rows)
  }
  function after(rows, events) {
    const settled = losses(events, b.units, (id, horse) => (horse ? mount[id] : hp[id]))
    defense.after(rows, settled)
    for (const id of rows.keys()) if (!selected.has(id)) rows.delete(id)
    const arrows = []
    for (const hit of settled) {
      if (!selected.has(hit.id)) continue
      if (hit.kind.startsWith('arrow')) arrows.push(hit)
      if (!pending.has(hit.id))
        pending.set(hit.id, {
          id: hit.id,
          decision: Math.ceil(hit.tick / 10) * 10,
          status: 'pending',
          hits: [],
        })
      const item = pending.get(hit.id)
      item.hits.push(hit.tick)
      hit.feedback = [hit.id, item.decision]
      if (b.tick > from) damage.push(hit)
    }
    let releases = 0
    for (const n of b.notes) {
      if (n.mode !== 'shoot' || !selected.has(n.id)) continue
      const shot = triple(n),
        key = shot.join('/'),
        row = rows.get(n.id)
      if (n.code === 'prepare') {
        check(!attempts.has(key), '重复起手 ' + key)
        const { ordered, target, override } = row.execution ?? {}
        const group = b.units[n.id].cmd?.group
        attempts.set(key, {
          shot,
          key: [game, direction, slot(n.id), n.start, n.end],
          pre: n.tick - 1,
          group,
          source: header.sourceMaps?.[b.units[n.id].team]?.rules[group],
          ordered,
          moving: target,
          override,
          retarget: b.notes.find((x) => x.id === n.id && x.from === target && x.target === n.target)
            ?.code,
          aim: n.target,
          aimSlot: slot(n.target),
          status: 'drawing',
        })
        continue
      }
      const a = attempts.get(key)
      check(a && a.aim === n.target, '射击起手不匹配 ' + key)
      if (n.code === 'aim') {
        a.lock = n.tick
        continue
      }
      if (n.code === 'release') {
        check(a.status === 'drawing' && n.tick === n.end, '重复或错拍发射 ' + key)
        releases++
        a.release = n.tick
        a.status = 'inFlight'
      } else if (cancel.has(n.code)) {
        check(a.status === 'drawing', '已发射的箭不能取消 ' + key)
        a.status = 'unreleased'
        a.reason = n.code
        if (n.by !== undefined) a.by = n.by
        a.stopped = n.tick
        if (n.code === 'holdFire')
          a.by = b.notes.find((x) => x.id === n.id && x.balance && x.code === 'holdFire')?.by
      } else if (ending.has(n.code)) {
        check(a.status === 'inFlight', '箭结算不唯一 ' + key)
        a.status = n.code
        a.settled = n.tick
        a.contact = n.hit?.who ?? null
        a.contactSlot = slot(a.contact)
        a.part = n.hit?.part
        a.afterDeath = !hp[n.id]
        a.movingAtImpact = row.execution?.target ?? null
        if (n.code === 'arrive' || n.code === 'intercept') {
          // advance() appends the note and hit in the same arrow iteration.
          const hit = arrows.shift()
          check(hit?.id === n.id && hit.target === a.contact, '箭与伤害顺序不一致 ' + key)
          a.loss = hit
        }
      } else throw Error('未知射击记录 ' + n.code)
    }
    check(
      !arrows.length &&
        releases === events.filter((e) => e[1] === 'fire' && selected.has(e[2])).length,
      '射击事件未对齐',
    )
    if (b.tick > from) fired += releases
  }
  function output() {
    const closing = b.arrows.filter((a) => selected.has(a.id)).map(flight)
    const live = new Set(closing.map((x) => x.join('/')))
    const shots = [],
      counts = { arrive: 0, wide: 0, friend: 0, intercept: 0 },
      unreleased = {}
    let afterDeath = 0
    const effects = { person: 0, horse: 0, lord: 0, redirected: 0 }
    for (const [key, a] of attempts) {
      if ((a.stopped ?? a.settled ?? Infinity) <= from) continue
      shots.push(a)
      if (a.status === 'unreleased') inc(unreleased, a.reason)
      if (a.status === 'inFlight') check(live.delete(key), '在途箭记录不一致')
      if (ending.has(a.status)) {
        inc(counts, a.status)
        if (a.ordered != null && a.ordered !== a.aim) effects.redirected++
        if (a.loss) {
          effects[a.loss.mounted ? 'horse' : 'person'] += a.loss.ordered
          if (!a.loss.mounted && b.units[a.contact].k === 5) effects.lord += a.loss.ordered
        }
      }
      if (a.afterDeath) afterDeath++
    }
    check(
      !live.size &&
        opening.length + fired ===
          closing.length + Object.values(counts).reduce((a, b) => a + b, 0),
      '窗口箭数不守恒',
    )
    for (const item of pending.values())
      if (item.hits.some((t) => t > from)) {
        if (b.result) item.status = 'terminal'
        feedback.push(item)
      }
    return {
      game,
      direction,
      roster: b.units.map((u) => slot(u.id)),
      opening,
      closing,
      fired,
      counts,
      effects,
      unreleased,
      afterDeath,
      shots,
      damage,
      feedback,
      pressure: defense.output(),
    }
  }
  return { before, after, output }
}
