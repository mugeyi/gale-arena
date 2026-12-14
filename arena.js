import { bowRules, mountRules, lanceRules } from './cavalry.js'
import { plans, validate, presets } from './orders.js'
import { verifyProgram, budget } from './program.js'
import { init, finish, report } from './sim.js'
import { summary } from './debrief.js'
import { mergeMounts } from './mount-summary.js'
import { archive } from './replay.js'

export const format = 'gale-cup/4',
  api = 'gale-plan/5',
  rules = 'gale-m4/3'
export const bowCup = (spec) =>
  spec?.format === 'gale-cup/3' && spec.api === 'gale-plan/4' && spec.rules === 'gale-m4/2'
export const lanceCup = (spec) =>
  spec?.format === 'gale-cup/2' && spec.api === 'gale-plan/3' && spec.rules === 'gale-m4/1'
export const legacyCup = (spec) =>
  spec?.format === 'gale-cup/1' && spec.api === 'gale-plan/2' && spec.rules === 'gale-m1/17'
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
  check(bytes.byteLength <= 32768, '策略文件超过 32 KB')
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
}
export async function inspectPlan(p) {
  check(
    p && Object.keys(p).every((k) => ['name', 'program', 'rules'].includes(k)),
    '策略仅接受 name、program、rules',
  )
  check(encode(p).length <= 32768, '策略超过 32 KB')
  try {
    validate(p)
  } catch (err) {
    if (Array.isArray(p.rules)) {
      for (const [i, r] of p.rules.entries())
        try {
          validate({ ...p, rules: [r] })
        } catch (e) {
          throw Error('检查规则 ' + (i + 1) + ' 或公共程序 · ' + e.message)
        }
    }
    throw err
  }
  check(!/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(p.name), '名称含控制字符')
  return {
    name: p.name,
    cost: verifyProgram(p),
    budget,
    id: await hash(canonical([p.program ?? [], p.rules])),
  }
}
function unique(xs, max, label) {
  check(
    Array.isArray(xs) && xs.length > 0 && xs.length <= max && new Set(xs).size === xs.length,
    label + ' 需互异，数量 1 至 ' + max,
  )
}
export async function prepare(input) {
  if (input?.terrainExperiment) throw Error('隔离地形实验不能进入正式战报或赛事')
  check(
    legacyCup(input) ||
      lanceCup(input) ||
      bowCup(input) ||
      (input?.format === format && input.api === api && input.rules === rules),
    '赛事格式、策略接口或规则版本不符',
  )
  check(
    Object.keys(input).every((k) =>
      ['format', 'api', 'rules', 'entries', 'seeds', 'fields', 'slopes'].includes(k),
    ),
    '未知赛事字段',
  )
  const spec = structuredClone(input)
  const { entries, seeds, fields, slopes } = spec
  check(typeof slopes === 'boolean', 'slopes 必须为布尔值')
  check(Array.isArray(entries) && entries.length >= 2 && entries.length <= 16, '请选 2 至 16 套策略')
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
      const info = await inspectPlan(p)
      if (legacyCup(spec)) validate(p, false)
      if (lanceCup(spec)) validate(p, true, false)
      if (bowCup(spec)) validate(p, true, true, false)
      check(!players.some((v) => v.id === info.id), '重复策略，改名不算新版本')
      check(!players.some((v) => v.name.trim().normalize() === info.name.trim().normalize()), '策略重名')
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
  const counts = presets[field]
  return finish(
    init(
      seed,
      spec.entries[swap ? j : i],
      spec.entries[swap ? i : j],
      counts,
      counts,
      false,
      false,
      true,
      true,
      spec.slopes,
      legacyCup(spec) ? 0 : lanceCup(spec) ? lanceRules : bowCup(spec) ? bowRules : mountRules,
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
  check(
    a.tick === b.tick && a.result.reason === b.result.reason && a.result.winner === flip(b.result.winner),
    '换边赛果不符',
  )
  const other = flipId(a)
  check(a.ruleset === b.ruleset && a.units.length === b.units.length, '换边版本或人数不符')
  if (a.mounts) {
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
      for (const key of ['capacity', 'hp', 'dead', 'hit', 'loose', 'exit', 'path', 'speed', 'a', 'side'])
        check(v[key] === m[key], '换边坐骑不符 #' + m.id + ' ' + key)
      if (m.exit)
        check(
          m.x === -v.x &&
            m.z === -v.z &&
            JSON.stringify({ ...m.gesture, aim: other(m.gesture.aim) }) === JSON.stringify(v.gesture),
          '换边离鞍状态不符',
        )
    }
    const arrows = (s, swap) =>
      s.arrows
        .map((p) =>
          JSON.stringify(swap ? { ...p, id: other(p.id), sx: -p.sx, sz: -p.sz, x: -p.x, z: -p.z } : p),
        )
        .sort()
    check(JSON.stringify(arrows(a, true)) === JSON.stringify(arrows(b, false)), '换边在途箭不符')
    check(JSON.stringify(a.memory) === JSON.stringify(b.memory.slice().reverse()), '换边记忆不符')
  }
  for (const u of a.units) {
    const v = b.units[other(u.id)]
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
    ...(s.kits ? { kits: s.kits } : {}),
    ...(s.bows ? { bows: s.bows } : {}),
    ...(s.mounts ? { mounts: s.mounts } : {}),
    charges: a.events.filter((e) => e[1].startsWith('charge') && a.units[e[2]].team === team).length,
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
  table.forEach((p, i) => (p.rank = i && table[i - 1].points === p.points ? table[i - 1].rank : i + 1))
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
