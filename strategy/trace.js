import { outcomes } from './outcomes.js'
import { signals } from './signals.js'
import { insights } from './insights.js'
import { cupBytes } from '../plan-limits.js'
import { expandedCup, coordinationCup, plannerCup } from '../combat-v2/version.js'
import { prepare, currentCup } from '../arena.js'
import { presets, roles } from '../orders.js'
import { startBattle, step, finish, report, limit } from '../sim.js'
import { statSync } from 'node:fs'
import { check, integer, entry, digest, environment, read } from './session.js'
import { recorded } from './evaluate.js'
import { reserve } from './seeds.js'

function select(b, text, swap) {
  const ids = new Set()
  for (const part of text.split(',')) {
    if (/^\d+$/.test(part)) ids.add(integer(part, 0, b.units.length - 1))
    else {
      const match = /^([ab]):(\w+|\*)$/.exec(part)
      check(match, '选择器应为全场 ID 或 a:槽号、b:兵种、a:*')
      const team = Number(match[1] === 'b') ^ Number(swap)
      const key = match[2]
      const found = b.units.filter(
        (u) => u.team === team && (key === '*' || String(u.idx) === key || roles[u.k] === key),
      )
      check(found.length, '无对应单位 · ' + part)
      for (const u of found) ids.add(u.id)
    }
  }
  return [...ids].sort((a, b) => a - b)
}
function taskFor(b, key, swap) {
  const m = /^([ab]):(\d+):(\d+)$/.exec(key)
  check(m, '任务格式为 a:规则下标:期望人数')
  const team = Number(m[1] === 'b') ^ Number(swap)
  const rule = integer(m[2], 0, b.plans[team].rules.length - 1),
    wanted = integer(m[3], 1, 50)
  const { group } = b.plans[team].rules[rule]
  return { team, rule, wanted, group, beats: 0, vacant: 0, longest: 0, intervals: [], changes: [] }
}
function recordTask(task, live, tick) {
  const own = live.filter((u) => u.team === task.team)
  const slots = own.filter((u) => u.cmd?.group === task.rule).map((u) => u.idx)
  const available = own.filter(
    (u) => task.group === '*' || [task.group].flat().includes(roles[u.k]),
  ).length
  task.beats++
  if (slots.length < task.wanted && available > slots.length) {
    task.vacant++
    const last = task.intervals.at(-1)
    if (last?.to === tick - 10) {
      last.to = tick
      last.beats++
    } else task.intervals.push({ from: tick, to: tick, beats: 1 })
    task.longest = Math.max(task.longest, task.intervals.at(-1).beats)
  }
  const prev = task.changes.at(-1)
  if (!prev || prev.slots.join() !== slots.join() || prev.available !== available)
    task.changes.push({ tick, available, slots })
}

function allocations(b, live) {
  // Count everyone on the side, including earlier registrations outside the selection.
  const totals = new Map()
  for (const u of live) {
    if (u.cmd && 'targetLimit' in b.plans[u.team].rules[u.cmd.group]) {
      const id = u.cmd.target
      totals.set(id, (totals.get(id) ?? 0) + 1)
    }
  }
  return totals
}

function dispatch(row, ruleCount, totals) {
  const order = row.planner?.order ?? null
  const rule = row.rules.find((r) => r.rule === order)
  const failed =
    order === -1
      ? 'wait'
      : order !== null && (order < 0 || order >= ruleCount)
        ? 'invalid-order'
        : (rule?.rejected ?? (row.rules.length === 1 ? row.rules[0].rejected : 'unmatched'))
  const command = row.issued
  row.dispatch = { request: order, winner: row.winner ?? null, reason: command ? null : failed }
  if (row.planner?.choices) {
    const choices = row.planner.choices
    row.dispatch.choices = choices
    if (!command) row.dispatch.reason = choices.at(-1) === -1 ? 'wait' : 'exhausted'
    else row.dispatch.round = choices.indexOf(row.winner) + 1
  }
  if (!command) return
  const picked = row.pool.find((e) => e.id === command.target)
  const cap = row.layout?.targetLimit || null
  row.selection = {
    sequence: row.sequence,
    preferred: row.preferred,
    candidates: row.pool.length,
    target: command.target,
    ...(row.preference ? { preference: row.preference } : {}),
    score: picked.score,
    limit: cap,
    before: cap ? picked.claims : null,
    tier: cap ? picked.tier : null,
    registered: totals.get(command.target) ?? 0,
  }
}

function note(n) {
  const { tick, code, mode, start, end, from, target, by, reason } = n
  return {
    tick,
    code,
    mode,
    start,
    end,
    from,
    target,
    by,
    reason,
    contact: n.hit?.who,
    part: n.hit?.part ?? n.part,
    ...(mode === 'shoot' && start != null && end != null ? { shot: [n.id, start, end] } : {}),
  }
}
const inc = (o, k) => {
  o[k] = (o[k] ?? 0) + 1
}
const attack = /^(fire|arrow|strike|charge|checked|brace|cut)(-|$)/
function observe(row, u, b, events, totals, stats) {
  row.post = b.tick
  row.slot = u.idx
  row.team = u.team
  row.role = roles[u.k]
  if (!row.execution) row.inactive = row.actor.hp ? 'down' : 'dead'
  else {
    const { override, ordered, target } = row.execution
    row.execution.changed = ordered !== null && target !== ordered
    if (override) inc(stats.overrides, override)
    if (row.execution.changed) stats.retargeted++
  }
  if (row.rules) {
    dispatch(row, b.plans[u.team].rules.length, totals)
    stats.decisions++
    if (row.issued) stats.assigned++
    else inc(stats.unassigned, row.dispatch.reason)
    if (row.selection?.tier > 0) stats.aboveLimit++
  }
  row.events = events.filter(
    (e) => e[1] !== 'end' && (e[2] === u.id || (attack.test(e[1]) && e[3] === u.id)),
  )
  row.notes = b.notes.filter((n) => n.id === u.id).map(note)
  const action = u.stroke?.start === b.tick ? u.stroke : u.field?.start === b.tick ? u.field : null
  if (action)
    row.started = { mode: action.mode, target: action.target, start: action.start, end: action.end }
  for (const n of row.notes) inc(stats.notes, n.code)
  for (const e of row.events) {
    if (e[2] !== u.id || !attack.test(e[1])) continue
    if (e[1] === 'fire') stats.fired++
    else {
      stats.damage += e[4] ?? 0
      stats.mountDamage += e[7] ?? 0
    }
  }
}

const stamp = (b) => {
  const state = report(b)
  return { state: digest(state), events: digest(state.events) }
}
function verify(b, expected) {
  const actual = stamp(b)
  if (expected)
    check(
      actual.state === expected.state && actual.events === expected.events,
      '复算与同向状态或有序事件指纹不符',
    )
  return actual
}
async function stored(path, n) {
  if (statSync(path).isDirectory()) return recorded(path, n)
  check(statSync(path).size <= cupBytes, '赛事大于 64 MiB')
  const cup = read(path)
  check(
    [currentCup.format, expandedCup.format, coordinationCup.format, plannerCup.format].includes(
      cup.spec?.format,
    ),
    '仅支持 cup/8 至 cup/11 赛事',
  )
  const { spec, jobs, players } = await prepare(cup.spec)
  const number = integer(n, 1, jobs.length)
  const { i, j, field, seed } = jobs[number - 1],
    row = cup.rows[number - 1]
  check(
    row.i === i &&
      row.j === j &&
      row.field === field &&
      row.seed === seed &&
      row.hashes?.length === 2,
    '赛事组不符',
  )
  return {
    row,
    slopes: spec.slopes,
    number,
    key: digest(spec),
    protocol: { format: spec.format, api: spec.api, rules: spec.rules },
    entries: [i, j].map((index) => ({ plan: spec.entries[index], meta: players[index] })),
  }
}

// Read-only trace. Keep the old single-ID invocation and emit one JSON row per
// selected actor per tick in pre-step order. Only b.notes survives until the next step.
export async function trace(args, options, review, emit) {
  const { swap = false, summary = false } = options
  const radius = Number(options.radius ?? 3)
  check(
    options.radius === undefined || summary || options.explain || options.outcomes,
    '--radius 需配合 --outcomes、--explain 或 --summary',
  )
  check(radius > 0 && radius <= 60, '接敌观测半径须大于 0 且不超过 60 米')
  let entries, field, slopes, seed, expected, source
  if (review) {
    const saved = await stored(args.shift(), args.shift())
    ;({ entries, slopes } = saved)
    ;({ seed, field } = saved.row)
    expected = saved.row.hashes[Number(swap)]
    check(expected?.state && expected?.events, '缺少方向指纹')
    source = {
      key: saved.key,
      group: saved.number,
      ...(saved.protocol ? { protocol: saved.protocol } : {}),
    }
  } else {
    seed = integer(args.shift(), 0, 4294967295)
    entries = await Promise.all([entry(args.shift()), entry(args.shift())])
    field = options.field ?? 'standard'
    slopes = options.slopes ?? false
    check(Object.hasOwn(presets, field), '未知编制 · ' + field)
  }
  if (swap) entries.reverse()
  const [selector, first = '0', last = summary ? String(limit - 1) : first] = args
  check(
    +first !== limit && +last !== limit,
    '步前需要 0 至 2399 的整数，查看结算 2400 请用 2399 或 --summary',
  )
  const from = integer(first, 0, limit - 1),
    to = integer(last, from, limit - 1)
  const start = () =>
    startBattle(seed, ...entries.map((e) => e.plan), presets[field], presets[field], slopes)
  const b = start()
  const ids = select(b, selector, swap)
  reserve(review ? 'review' : 'trace', [seed])
  const task = options.task ? taskFor(b, options.task, swap) : null
  const env = environment()
  if (expected) verify(finish(start()), expected)
  const header = {
    ...env.protocol,
    environment: env,
    seed,
    field,
    slopes,
    swap,
    source,
    expected,
    ids: entries.map((e) => e.meta.id),
    players: entries.map((e) => e.meta),
    sourceMaps: entries.some((e) => e.sourceMap) ? entries.map((e) => e.sourceMap) : undefined,
    from,
    to,
    ...(ids.length === 1 ? { id: ids[0], team: b.units[ids[0]].team } : {}),
    selected: ids.map((id) => ({
      id,
      team: b.units[id].team,
      slot: b.units[id].idx,
      role: roles[b.units[id].k],
    })),
  }
  const stats = Object.fromEntries(
    ids.map((id) => [
      id,
      {
        decisions: 0,
        assigned: 0,
        unassigned: {},
        aboveLimit: 0,
        overrides: {},
        retargeted: 0,
        notes: {},
        fired: 0,
        damage: 0,
        mountDamage: 0,
      },
    ]),
  )
  let decisionBeats = 0,
    firstDecision
  const analysis =
    options.explain || options.radius !== undefined ? insights(b, ids, from, radius) : null
  const ledger = options.outcomes ? outcomes(b, ids, header, radius) : null
  function advance(rows) {
    const offset = b.events.length
    ledger?.before(rows)
    step(b, rows)
    const events = b.events.slice(offset)
    ledger?.after(rows, events)
    return events
  }
  const probe = options.signals ? signals(b, ids) : null
  if (analysis)
    for (const [team, rules] of Object.entries(analysis.output.coverage)) {
      const map = entries[team].sourceMap
      if (map) for (const row of rules) row.source = map.rules[row.rule]
    }
  while (b.tick < from && !b.result) {
    const events = advance(ledger ? new Map(ids.map((id) => [id, { id }])) : undefined)
    analysis?.settle(events)
  }
  check(!b.result, '起步超出对局')
  if (!summary) emit(header)
  while (!b.result && b.tick <= to) {
    const tick = b.tick
    const live = tick % 10 === 0 ? b.units.filter((u) => u.hp > 0) : null
    const rows = new Map(
      ids.map((id) => {
        const { x, z, hp, mounted } = b.units[id]
        const row = { id, tick, actor: { x, z, hp, mounted } }
        if (analysis && hp) row.engagement = analysis.sample(b.units[id])
        return [id, row]
      }),
    )
    if (live) probe?.sample()
    const events = advance(rows)
    const totals = live ? allocations(b, live) : null
    if (live) {
      if (task) recordTask(task, live, tick)
      decisionBeats++
    }
    analysis?.settle(events, rows)
    const targets = new Map()
    let commands = 0,
      aboveLimit = 0,
      registrations = 0
    const reasons = {}
    for (const [id, row] of rows) {
      observe(row, b.units[id], b, events, totals, stats[id])
      const map = entries[row.team].sourceMap
      if (map && row.dispatch) {
        for (const offer of row.rules) offer.source = map.rules[offer.rule]
        row.dispatch.source = map.rules[row.winner]
        if (row.planner?.unit)
          for (const [key, branches] of Object.entries(map.first)) {
            const branch = row.planner.unit[key]
            if (branch) (row.dispatch.first ??= []).push({ key, branch, ...branches[branch - 1] })
          }
      }
      analysis?.observe(row)
      if (row.selection) {
        const { target, limit, tier } = row.selection
        targets.set(target, (targets.get(target) ?? 0) + 1)
        commands++
        if (limit) registrations++
        if (tier > 0) aboveLimit++
      } else if (row.dispatch) inc(reasons, row.dispatch.reason)
      if (!summary) emit(row)
    }
    if (live && !firstDecision)
      firstDecision = {
        tick,
        commands,
        reasons,
        registrations,
        aboveLimit,
        targets: Object.fromEntries(targets),
        peak: targets.size ? Math.max(...targets.values()) : null,
        teamClaims: Object.fromEntries(totals),
      }
  }
  const result = {
    outcomes: ledger?.output(),
    coordination: probe?.output(),
    end: b.result,
    post: b.tick,
    ...(analysis ? { analysis: analysis.output } : {}),
    decisionBeats,
    firstDecision,
    stats,
    task,
    inFlight: b.arrows
      .filter((a) => ids.includes(a.id))
      .map((a) => [a.id, a.flight?.draw, a.start]),
    hashes: b.result ? verify(b, expected) : null,
  }
  if (summary) emit({ ...header, ...result })
  else if (ledger || probe || analysis || b.result || task || ids.length > 1) emit(result)
}
