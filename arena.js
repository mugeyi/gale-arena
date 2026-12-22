import { limits, profile, previous, sizeError, planBytes } from './plan-limits.js'
import {
  currentCup,
  expandedCup,
  coordinationCup,
  plannerCup,
  tacticalCup,
  capacityCup,
  previousCup,
} from './combat-v2/version.js'
import { plans, validate, presets } from './orders.js'
import { meterProgram } from './program.js'
import { startBattle, finish, report, assertBattle } from './sim.js'
import { summary } from './debrief.js'
import { mergeMounts } from './mount-summary.js'
import { archive } from './replay.js'

export { currentCup }
export const { format, api, rules } = currentCup

function checkVersion(spec) {
  if (/^gale-cup\/[1-4]$/.test(spec?.format))
    throw Error('历史赛事请在原版环境复算。本版仅支持战斗 V2。')
  const profile = [
    currentCup,
    expandedCup,
    coordinationCup,
    plannerCup,
    tacticalCup,
    capacityCup,
    previousCup,
  ].find((x) => x.format === spec?.format)
  check(
    profile && spec.api === profile.api && spec.rules === profile.rules,
    '赛事格式、策略接口或规则版本不符',
  )
}
export const builtin = plans.slice()
export const names = {
  standard: '均衡',
  infantry: '步兵偏重',
  mounted: '骑兵偏重',
  bows: '弓手偏重',
  line: '厚阵长弓',
  mixed: '步弓协同',
}
function check(ok, message) {
  if (!ok) throw Error(message)
}
const encode = (x) => new TextEncoder().encode(JSON.stringify(x))
async function hash(x) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', encode(x)))
  return Array.from(bytes, (v) => v.toString(16).padStart(2, '0')).join('')
}
function canonical(x) {
  if (Array.isArray(x)) return x.map(canonical)
  if (x && typeof x === 'object')
    return Object.fromEntries(
      Object.keys(x)
        .sort()
        .map((k) => [k, canonical(x[k])]),
    )
  return x
}
export function parsePlan(bytes) {
  check(bytes.byteLength <= limits.bytes, sizeError)
  let plan
  try {
    plan = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch (err) {
    if (bytes.byteLength > profile().bytes) throw Error(sizeError)
    throw err
  }
  check(bytes.byteLength <= profile(plan).bytes, sizeError)
  return plan
}
export const inspectPlan = (p) => inspect(p, currentCup.api)
async function inspect(p, api) {
  const prior = api === previousCup.api
  check(
    p &&
      Object.keys(p).every((k) =>
        ['name', 'program', 'unitProgram', 'planner', 'rules'].includes(k),
      ),
    '策略仅接受 name、program、unitProgram、planner、rules',
  )
  check(planBytes(p) <= profile(p).bytes, sizeError)
  try {
    validate(p)
  } catch (err) {
    if (
      p.planner !== undefined ||
      err.bill ||
      !Array.isArray(p.rules) ||
      p.rules.length > limits.rules
    )
      throw err
    for (const [i, r] of p.rules.entries()) {
      try {
        validate({ ...p, rules: [r] })
      } catch (e) {
        const message = e.message.replace('rules[0]', 'rules[' + i + ']')
        throw Error('检查规则 ' + (i + 1) + ' 或公共程序 · ' + message)
      }
    }
    throw err
  }
  check(!/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(p.name), '名称含控制字符')
  const bill = meterProgram(p)
  if (api !== currentCup.api)
    check(!bill.planner?.feedback, '战果反馈需要 gale-plan/11 与 gale-cup/11')
  if (api !== currentCup.api && api !== expandedCup.api)
    check(!bill.planner?.capacity, '扩容需要 gale-plan/10 与 gale-cup/10')
  if (api !== currentCup.api && api !== expandedCup.api && api !== coordinationCup.api)
    check(!bill.planner?.coordination, '协同指令需要 gale-plan/9 与 gale-cup/9')
  if (![currentCup.api, expandedCup.api, coordinationCup.api, plannerCup.api].includes(api))
    check(!bill.planner, 'planner 需要 gale-plan/8 与 gale-cup/8 或以上')
  if (prior) check(bill.v5, '策略超出 gale-plan/5 的范围，请使用 gale-cup/10')
  if (api === capacityCup.api)
    check(!bill.tactical, '策略超出 gale-plan/6 的范围，请使用 gale-cup/10')
  return {
    name: p.name,
    cost: prior ? bill.v5Cost : bill.cost,
    budget: prior ? previous.budget : bill.budget,
    id: await hash(
      canonical([
        p.program ?? [],
        p.rules,
        ...(p.unitProgram ? [p.unitProgram] : []),
        ...(p.planner ? [p.planner] : []),
      ]),
    ),
  }
}
function unique(xs, max, label) {
  check(
    Array.isArray(xs) && xs.length > 0 && xs.length <= max && new Set(xs).size === xs.length,
    label + ' 需互异，数量 1 至 ' + max,
  )
}
export async function prepare(input) {
  checkVersion(input)
  check(
    Object.keys(input).every((k) =>
      ['format', 'api', 'rules', 'entries', 'seeds', 'fields', 'slopes'].includes(k),
    ),
    '未知赛事字段',
  )
  const spec = structuredClone(input)
  const { entries, seeds, fields, slopes } = spec
  check(typeof slopes === 'boolean', 'slopes 必须为布尔值')
  check(
    Array.isArray(entries) && entries.length >= 2 && entries.length <= 16,
    '请选 2 至 16 套策略',
  )
  unique(seeds, 64, '种子')
  check(
    seeds.every((n) => Number.isInteger(n) && n >= 0 && n <= 4294967295),
    '种子必须是 0 至 4294967295 的整数',
  )
  unique(fields, 6, '编制')
  check(
    fields.every((f) => typeof f === 'string' && Object.hasOwn(presets, f)),
    '编制不存在',
  )
  const players = []
  for (const [i, item] of entries.entries()) {
    const p = Number.isInteger(item) ? builtin[item] : item
    try {
      const info = await inspect(p, spec.api)
      check(!players.some((v) => v.id === info.id), '重复策略，改名不算新版本')
      check(
        !players.some((v) => v.name.trim().normalize() === info.name.trim().normalize()),
        '策略重名',
      )
      players.push(info)
      entries[i] = structuredClone(p)
    } catch (e) {
      throw Error('参赛项 ' + (i + 1) + ' · ' + e.message)
    }
  }
  const jobs = []
  for (let i = 0; i < players.length; i++)
    for (let j = i + 1; j < players.length; j++)
      for (const field of fields) for (const seed of seeds) jobs.push({ i, j, field, seed })
  check(jobs.length <= 2048, '超过 2048 组，请减少种子、编制或参赛者')
  return { spec, players, jobs }
}
function run(spec, { i, j, field, seed }, swap) {
  checkVersion(spec)
  if (spec.api !== currentCup.api)
    for (const k of [i, j]) {
      const bill = meterProgram(spec.entries[k])
      check(!bill.planner?.feedback, '战果反馈与赛事版本不符')
      if (spec.api === expandedCup.api) continue
      check(
        spec.api === coordinationCup.api
          ? !bill.planner?.capacity
          : spec.api === plannerCup.api
            ? !bill.planner?.capacity && !bill.planner?.coordination
            : !bill.planner &&
              (spec.api === tacticalCup.api ||
                (spec.api === previousCup.api ? bill.v5 : !bill.tactical)),
        '策略与赛事版本不符',
      )
    }
  const counts = presets[field]
  return finish(
    startBattle(
      seed,
      spec.entries[swap ? j : i],
      spec.entries[swap ? i : j],
      counts,
      counts,
      spec.slopes,
    ),
  )
}
const flip = (w) => (w < 0 ? -1 : 1 - w)
// Renumber the swapped IDs and compare same-step events as multisets.
function flipId(b) {
  const split = b.units.findIndex((u) => u.team)
  return (i) => (i < 0 ? i : i < split ? i + b.units.length - split : i - split)
}
function events(b, swap) {
  const other = flipId(b)
  return b.events
    .map(([t, k, i, j, ...v]) => {
      if (swap) {
        if (k === 'end') i = flip(i)
        else {
          i = other(i)
          if (Number.isInteger(j)) j = other(j)
        }
      }
      return JSON.stringify([t, k, i, j, ...v])
    })
    .sort()
}
export function mirror(a, b) {
  assertBattle(a)
  assertBattle(b)
  check(
    a.tick === b.tick &&
      a.result.reason === b.result.reason &&
      a.result.winner === flip(b.result.winner),
    '换边赛果不符',
  )
  const other = flipId(a)
  check(a.units.length === b.units.length, '换边人数不符')
  check(
    a.mounts.length === b.mounts?.length &&
      a.mounts.every((m, i) => m.id === i && a.units[m.owner]?.mount === i),
    '换边坐骑数不符',
  )
  for (const m of a.mounts) {
    const rider = b.units[other(m.owner)],
      v = b.mounts[rider.mount]
    check(
      v?.owner === rider.id &&
        v.team === rider.team &&
        m.team === a.units[m.owner].team &&
        v.team !== m.team &&
        v.id === rider.mount,
      '换边人马绑定不符',
    )
    for (const key of [
      'capacity',
      'hp',
      'dead',
      'hit',
      'loose',
      'exit',
      'path',
      'speed',
      'a',
      'side',
    ])
      check(v[key] === m[key], '换边坐骑不符 #' + m.id + ' ' + key)
    if (m.exit)
      check(
        m.x === -v.x &&
          m.z === -v.z &&
          JSON.stringify({ ...m.gesture, aim: other(m.gesture.aim) }) === JSON.stringify(v.gesture),
        '换边离鞍状态不符',
      )
  }
  function flipArrow(p) {
    const reflected = { ...p, id: other(p.id), sx: -p.sx, sz: -p.sz, x: -p.x, z: -p.z }
    check(p.flight, '在途箭缺少 V2 轨迹')
    const flight = { ...p.flight, target: other(p.flight.target) }
    for (const key of ['start', 'end', 'departure']) {
      if (!flight[key]) continue
      const [x, y, z] = flight[key]
      flight[key] = [-x, y, -z]
    }
    reflected.flight = flight
    return reflected
  }
  const arrows = (s, swap) => s.arrows.map((p) => JSON.stringify(swap ? flipArrow(p) : p)).sort()
  check(JSON.stringify(arrows(a, true)) === JSON.stringify(arrows(b, false)), '换边在途箭不符')
  check(JSON.stringify(a.memory) === JSON.stringify(b.memory.slice().reverse()), '换边记忆不符')
  check(
    JSON.stringify(a.tactics) === JSON.stringify(b.tactics?.slice().reverse()),
    '换边战术状态不符',
  )
  check(
    JSON.stringify(a.tables) === JSON.stringify(b.tables?.slice().reverse()),
    '换边策略数组不符',
  )
  for (const u of a.units) {
    const v = b.units[other(u.id)]
    check(JSON.stringify(a.credit?.[u.id]) === JSON.stringify(b.credit?.[v.id]), '换边个人战果不符')
    check(
      u.hp === v.hp &&
        u.mounted === v.mounted &&
        u.fall === v.fall &&
        u.up === v.up &&
        u.stand === v.stand &&
        u.capacity === v.capacity &&
        u.k === v.k &&
        u.dead === v.dead &&
        u.x === -v.x &&
        u.z === -v.z &&
        u.kit === v.kit &&
        u.buckler === v.buckler &&
        u.defer === v.defer &&
        u.pinned === v.pinned &&
        u.turnBack === v.turnBack &&
        u.proximity === v.proximity &&
        u.ready === v.ready &&
        u.wind === v.wind &&
        u.shots === v.shots &&
        u.level === v.level &&
        u.forward === v.forward &&
        u.pending === v.pending &&
        u.straight === v.straight &&
        u.pressure === v.pressure &&
        u.free === v.free &&
        JSON.stringify(u.change) === JSON.stringify(v.change),
      '换边单位不符 #' + u.id,
    )
  }
  check(JSON.stringify(events(a, false)) === JSON.stringify(events(b, true)), '换边事件不符')
}
async function stamp(b) {
  const state = report(b)
  return { state: await hash(state), events: await hash(state.events) }
}
export async function pair(spec, job) {
  const a = run(spec, job, false),
    b = run(spec, job, true)
  mirror(a, b)
  const sides = summary(a).sides.map((s, team) => ({
    alive: s.alive,
    lord: s.lord,
    first: s.first ?? null,
    damage: s.damage,
    byRole: s.byRole,
    sources: s.sources,
    kits: s.kits,
    bows: s.bows,
    mounts: s.mounts,
    charges: a.events.filter((e) => e[1].startsWith('charge') && a.units[e[2]].team === team)
      .length,
    shots: s.ranged.reduce((n, r) => n + r.fired, 0),
    hits: s.ranged.reduce((n, r) => n + r.hits, 0),
  }))
  return { ...job, ...a.result, sides, hashes: [await stamp(a), await stamp(b)] }
}
export async function replayMatch(cup, index, swap = false) {
  const { spec, jobs } = await prepare(cup.spec)
  check(Number.isInteger(index) && jobs[index], '无此对局')
  const battle = run(spec, jobs[index], swap)
  check((await stamp(battle)).state === cup.rows[index].hashes[+swap].state, '战报复算不符')
  return archive(battle)
}
export function standings(players, rows) {
  const table = players.map((p, i) => ({
    ...p,
    i,
    win: 0,
    draw: 0,
    loss: 0,
    points: 0,
    damage: 0,
    charges: 0,
    shots: 0,
    hits: 0,
    byRole: Array(6).fill(0),
    sources: Array(6).fill(0),
  }))
  for (const r of rows)
    for (const [team, id] of [r.i, r.j].entries()) {
      const s = table[id],
        d = r.sides[team]
      s[r.winner < 0 ? 'draw' : r.winner === team ? 'win' : 'loss']++
      s.points += r.winner < 0 ? 1 : r.winner === team ? 3 : 0
      for (const key of ['damage', 'charges', 'shots', 'hits']) s[key] += d[key]
      if (d.kits) {
        s.kits ??= { blocks: 0, open: 0, sword: 0, lance: 0, lost: 0, hits: 0, damage: 0 }
        for (const key in s.kits) s.kits[key] += d.kits[key]
      }
      if (d.mounts) mergeMounts((s.mounts ??= {}), d.mounts)
      if (d.bows) {
        s.bows ??= { bow: {}, rider: {} }
        for (const role of ['bow', 'rider'])
          for (const [key, value] of Object.entries(d.bows[role])) {
            if (typeof value === 'number') s.bows[role][key] = (s.bows[role][key] ?? 0) + value
          }
      }
      for (const key of ['byRole', 'sources']) d[key].forEach((v, k) => (s[key][k] += v))
    }
  table.sort((a, b) => b.points - a.points)
  table.forEach(
    (p, i) => (p.rank = i && table[i - 1].points === p.points ? table[i - 1].rank : i + 1),
  )
  return table
}
export async function tournament(input, onProgress = () => {}) {
  const { spec, players, jobs } = await prepare(input.spec ?? input)
  const rows = []
  for (const job of jobs) {
    try {
      rows.push(await pair(spec, job))
    } catch (e) {
      throw Error(JSON.stringify(job) + ' · ' + e.message)
    }
    onProgress(rows.length, jobs.length)
  }
  const out = { spec, players, rows, table: standings(players, rows) }
  if (input.spec)
    check(
      JSON.stringify(canonical(out)) === JSON.stringify(canonical(input)),
      '赛事复算不一致，拒绝采信原成绩',
    )
  return out
}
