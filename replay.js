import { bowRules, mountRules, lanceRules } from './cavalry.js'
import { rankTurn } from './orders.js'
import { step, init, report, limit } from './sim.js'

// The movement rules are fixed from tick zero. Trigger flags only describe
// what has happened so far. Keep historical imports and comparison runs old.
const movementVersion = 1
function usesCurrentMovement(b) {
  return (
    b.ruleset === mountRules &&
    !b.legacyMovement &&
    !b.legacyRanks &&
    !b.legacyReturn &&
    !b.legacyBypass &&
    (b.rankTurns || !b.plans.some((p) => p.rules.some(rankTurn)))
  )
}
// Events and decision entries are append-only. Only clone mutable state every second.
export function recording(start) {
  const checkpoints = []
  let events = [],
    decisions = [],
    last = 0
  function save(b) {
    if (b.tick <= last && checkpoints.length) return
    last = b.tick
    events = b.events
    decisions = b.decisions
    if (last % 20 === 0) {
      const { events, decisions, plans, ...state } = b
      checkpoints.push({ state: structuredClone(state), ne: events.length, nd: decisions.length })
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
    while (b.tick < t) step(b)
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

export function archive(b) {
  if (b.experiment || b.mounts?.some((m) => 'D' in m || 'q' in m))
    throw Error('Experiment requires its own envelope')
  const counts = [0, 1].map((team) =>
    [0, 1, 2, 3, 4].map((k) => b.units.filter((u) => u.team === team && u.k === k).length),
  )
  if (b.ruleset && ![mountRules, bowRules, lanceRules].includes(b.ruleset))
    throw Error('实验规则不可导出战报')
  return {
    ...(b.ruleset ? { slopes: b.slopes } : {}),
    ...(usesCurrentMovement(b) ? { movementVersion } : {}),
    ...(b.rankTurns ? { rankTurns: true } : {}),
    ...(b.rankReturn ? { rankReturn: true } : {}),
    ...(b.rankMerge ? { rankMerge: true } : {}),
    ...(b.bypass ? { bypass: true } : {}),
    version:
      b.ruleset === mountRules
        ? 10
        : b.ruleset === bowRules
          ? 9
          : b.ruleset
            ? 8
            : b.slopes
              ? 7
              : b.legacy
                ? 2
                : b.classic
                  ? 3
                  : b.tight
                    ? 6
                    : b.routing
                      ? 5
                      : 4,
    seed: b.seed,
    counts,
    plans: b.plans,
    ...report(b),
  }
}
// Never trust saved world state. Rebuild from the inputs, then compare.
export function restore(file) {
  if (file?.experiment) throw Error('Not a formal replay')
  if (
    ![2, 3, 4, 5, 6, 7, 8, 9, 10].includes(file?.version) ||
    (Object.hasOwn(file, 'movementVersion') &&
      (file.version !== 10 || file.movementVersion !== movementVersion)) ||
    (Object.hasOwn(file, 'rankTurns') && (file.version !== 10 || file.rankTurns !== true)) ||
    (Object.hasOwn(file, 'rankReturn') && (file.rankReturn !== true || file.rankTurns !== true)) ||
    (Object.hasOwn(file, 'rankMerge') && (file.version !== 10 || file.rankMerge !== true)) ||
    (Object.hasOwn(file, 'bypass') && (file.version !== 10 || file.bypass !== true)) ||
    (file.version >= 8 &&
      (typeof file.slopes !== 'boolean' ||
        file.ruleset !==
          (file.version === 10 ? mountRules : file.version === 9 ? bowRules : lanceRules))) ||
    (file.version < 8 && Object.hasOwn(file, 'ruleset')) ||
    (file.version < 10 && Object.hasOwn(file, 'mounts')) ||
    !Number.isInteger(file.tick) ||
    file.tick < 0 ||
    file.tick > limit ||
    !Number.isInteger(file.seed) ||
    file.seed < 0 ||
    file.seed > 4294967295 ||
    !Array.isArray(file.plans) ||
    file.plans.length !== 2 ||
    file.plans.some((p) => new TextEncoder().encode(JSON.stringify(p)).length > 32768) ||
    !Array.isArray(file.counts) ||
    file.counts.length !== 2 ||
    !file.counts.every(Array.isArray)
  )
    throw Error('战报格式或版本不符')
  const b = init(
    file.seed,
    ...file.plans,
    ...file.counts,
    file.version === 2,
    file.version < 4,
    file.version >= 5,
    file.version >= 6,
    file.version >= 8 ? file.slopes : file.version === 7,
    file.version >= 8 ? file.ruleset : 0,
  )
  if (Object.hasOwn(file, 'movementVersion')) {
    // init selects rankTurns from the plans. Rebuild all other mechanisms
    // from the beginning, including progress accumulated before bypass.
    if (!!file.rankTurns !== !!b.rankTurns) throw Error('战报换排标记与命令不符')
  } else {
    // Pre-version files cannot distinguish "not yet used" from "disabled".
    // Preserve their exact interpretation, including after seek/re-export.
    if (file.version === 10) b.legacyMovement = true
    if (!file.rankTurns) delete b.rankTurns
    else if (!b.rankTurns) throw Error('战报换排标记与命令不符')
    if (!file.rankReturn) b.legacyReturn = true
    if (!file.bypass) b.legacyBypass = true
    if (file.version === 10 && !file.rankMerge) b.legacyRanks = true
  }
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
