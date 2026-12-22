import { profile, previous, planBytes } from './plan-limits.js'
import { currentRules } from './cavalry.js'
import {
  combatVersion,
  movementVersion,
  reportVersion,
  extendedReportVersion,
  currentCup,
  capacityCup,
  tacticalReportVersion,
  tacticalCup,
  plannerReportVersion,
  plannerCup,
  coordinationReportVersion,
  coordinationCup,
  expandedReportVersion,
  expandedCup,
  feedbackReportVersion,
} from './combat-v2/version.js'
import { sampleStride, copyStride } from './horse-clock.js'
import { rankTurn } from './orders.js'
import { step, startBattle, assertBattle, report, limit } from './sim.js'

// Events and decision entries are append-only. Only clone mutable state every second.
export function recording(start) {
  assertBattle(start)
  const checkpoints = []
  let events = [],
    decisions = [],
    last = 0
  function save(b) {
    if (b.tick <= last && checkpoints.length) return
    last = b.tick
    sampleStride(b)
    events = b.events
    decisions = b.decisions
    if (last % 20 === 0) {
      const { events, decisions, plans, ...state } = b
      checkpoints.push({ state: structuredClone(state), ne: events.length, nd: decisions.length })
      copyStride(b, checkpoints.at(-1).state)
    }
  }
  function seek(t) {
    t = Math.min(last, Math.max(0, Math.trunc(t)))
    const { state, ne, nd } = checkpoints[Math.floor(t / 20)]
    const b = {
      ...structuredClone(state),
      plans: start.plans,
      events: events.slice(0, ne),
      decisions: decisions.slice(0, nd),
    }
    copyStride(state, b)
    while (b.tick < t) {
      step(b)
      sampleStride(b)
    }
    return b
  }
  save(start)
  return {
    save,
    seek,
    get last() {
      return last
    },
    get decisions() {
      return decisions
    },
    get events() {
      return events
    },
  }
}

function wireVersion(b) {
  if (b.plans.some((p) => p.planner?.feedback))
    return { version: feedbackReportVersion, api: currentCup.api }
  if (b.plans.some((p) => p.planner?.capacity === 'expanded'))
    return { version: expandedReportVersion, api: expandedCup.api }
  if (b.plans.some((p) => p.planner?.coordination))
    return { version: coordinationReportVersion, api: coordinationCup.api }
  if (b.tables) return { version: plannerReportVersion, api: plannerCup.api }
  if (b.tactics) return { version: tacticalReportVersion, api: tacticalCup.api }
  if (b.memory[0].length > previous.registers)
    return { version: extendedReportVersion, api: capacityCup.api }
  return { version: reportVersion }
}

export function archive(b) {
  assertBattle(b)
  if (
    b.legacyMovement ||
    b.legacyRanks ||
    b.legacyReturn ||
    b.legacyBypass ||
    !!b.rankTurns !== b.plans.some((p) => p.rules.some(rankTurn))
  )
    throw Error('移动对照试验不可导出正式战报')
  const counts = [0, 1].map((team) =>
    [0, 1, 2, 3, 4].map((k) => b.units.filter((u) => u.team === team && u.k === k).length),
  )
  return {
    slopes: b.slopes,
    movementVersion,
    ...(b.rankTurns ? { rankTurns: true } : {}),
    ...(b.rankReturn ? { rankReturn: true } : {}),
    ...(b.rankMerge ? { rankMerge: true } : {}),
    ...(b.bypass ? { bypass: true } : {}),
    ...wireVersion(b),
    seed: b.seed,
    counts,
    plans: b.plans,
    ...report(b),
  }
}
export function checkReportVersion(file) {
  if (Number.isInteger(file?.version) && file.version >= 2 && file.version < reportVersion)
    throw Error(
      '历史战报 v' + file.version + ' 请在原版环境复算。本版仅支持战斗 V2 的 v11 至 v17 战报。',
    )
  if (
    !(
      (file?.version === reportVersion && !Object.hasOwn(file, 'api')) ||
      (file?.version === extendedReportVersion && file.api === capacityCup.api) ||
      (file?.version === tacticalReportVersion && file.api === tacticalCup.api) ||
      (file?.version === plannerReportVersion && file.api === plannerCup.api) ||
      (file?.version === coordinationReportVersion && file.api === coordinationCup.api) ||
      (file?.version === expandedReportVersion && file.api === expandedCup.api) ||
      (file?.version === feedbackReportVersion && file.api === currentCup.api)
    ) ||
    (file.version === feedbackReportVersion) !== Object.hasOwn(file, 'credit') ||
    file.version >= plannerReportVersion !== Object.hasOwn(file, 'tables') ||
    file.version >= tacticalReportVersion !== Object.hasOwn(file, 'tactics') ||
    file.combatVersion !== combatVersion ||
    file.movementVersion !== movementVersion ||
    file.ruleset !== currentRules ||
    [
      'trial',
      'notes',
      'legacy',
      'classic',
      'legacyMovement',
      'legacyRanks',
      'legacyReturn',
      'legacyBypass',
    ].some((key) => Object.hasOwn(file, key))
  )
    throw Error('战报格式或版本不符，需 v11 至 v17、战斗 V2、移动版本 1 和规则 63')
}
// Never trust saved world state. Rebuild from the inputs, then compare.
export function restore(file) {
  checkReportVersion(file)
  if (
    ['rankTurns', 'rankReturn', 'rankMerge', 'bypass'].some(
      (key) => Object.hasOwn(file, key) && file[key] !== true,
    ) ||
    (file.rankReturn && !file.rankTurns) ||
    typeof file.slopes !== 'boolean' ||
    !Number.isInteger(file.tick) ||
    file.tick < 0 ||
    file.tick > limit ||
    !Number.isInteger(file.seed) ||
    file.seed < 0 ||
    file.seed > 4294967295 ||
    !Array.isArray(file.plans) ||
    file.plans.length !== 2 ||
    file.plans.some((p) => planBytes(p) > profile(p).bytes) ||
    !Array.isArray(file.counts) ||
    file.counts.length !== 2 ||
    !file.counts.every(Array.isArray)
  )
    throw Error('战报格式或版本不符')
  const b = startBattle(file.seed, ...file.plans, ...file.counts, file.slopes)
  if (file.version !== wireVersion(b).version) throw Error('策略与战报容量版本不符')
  if (!!file.rankTurns !== !!b.rankTurns) throw Error('战报换排标记与命令不符')
  const tape = recording(b)
  while (b.tick < file.tick && !b.result) {
    step(b)
    tape.save(b)
  }
  if (!!file.rankMerge !== !!b.rankMerge) throw Error('战报并队标记与命令不符')
  if (!!file.bypass !== !!b.bypass) throw Error('战报绕行标记与命令不符')
  if (!!file.rankReturn !== !!b.rankReturn) throw Error('战报回正标记与命令不符')
  const clean = report(b)
  for (let k of Object.keys(clean))
    if (JSON.stringify(clean[k]) !== JSON.stringify(file[k]))
      throw Error('战报与本地复算不一致 · ' + k)
  return { b, tape }
}

// At decision tick t the new orders first appear in the post-step snapshot t+1.
export function wingChanges(units, decisions) {
  const prior = new Map(),
    seen = new Set(),
    marks = []
  for (const { tick, groups } of decisions)
    for (const g of groups) {
      for (const id of g.ids) {
        if (units[id].k !== 3) continue
        const old = prior.get(id)
        prior.set(id, g.mode)
        const change =
          old === 'attack' && g.mode === 'move'
            ? '接敌转移动'
            : old === 'hold' && g.mode === 'attack'
              ? '守阵转接敌'
              : old === 'move' && g.mode === 'attack'
                ? '移动转接敌'
                : null
        if (!change) continue
        const key = (g.team ? '蓝' : '红') + '方枪骑' + change
        if (!seen.has(key)) {
          marks.push([tick + 1, key])
          seen.add(key)
        }
      }
    }
  return marks
}
// Link consecutive impacts only when the same rider received both intervening orders.
export function rideCycles(units, decisions, events) {
  const history = new Map(),
    hits = new Map(),
    cycles = []
  for (const { tick, groups } of decisions)
    for (const g of groups)
      for (const id of g.ids) {
        if (units[id].k !== 3) continue
        if (!history.has(id)) history.set(id, [])
        const h = history.get(id)
        if (h.at(-1)?.mode !== g.mode || h.at(-1)?.group !== g.id)
          h.push({ tick: tick + 1, mode: g.mode, group: g.id })
      }
  for (const [tick, kind, id] of events) {
    if (!kind.startsWith('charge') || units[id].k !== 3) continue
    const first = hits.get(id)
    hits.set(id, tick)
    if (!first) continue
    const h = history.get(id) ?? []
    const between = h.filter((x) => x.tick > first && x.tick < tick)
    const out = between.findLast((x) => x.mode === 'move')
    const back = between.find((x) => x.tick > out?.tick && x.mode === 'attack')
    if (!back) continue
    const at = (t) => h.findLast((x) => x.tick <= t)?.group
    cycles.push({
      id,
      team: units[id].team,
      steps: [
        [first, at(first)],
        [out.tick, out.group],
        [back.tick, back.group],
        [tick, at(tick)],
      ],
    })
  }
  return cycles
}
