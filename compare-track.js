// Spectator telemetry for custom paired reports. Read the *issued* mode and
// preference after a step. Nothing here runs at decision time or reaches an AI.
import { step, limit } from './sim.js'
import { mirror } from './arena.js'
import { changing } from './cavalry.js'
import { down } from './mounts.js'
import { labels } from './orders.js'
import { primaryName, secondaryName, kitReason } from './riding-display.js'
const names = ['待命', '行军', '接敌', '守位', '控距']
const modes = ['', 'move', 'attack', 'hold', 'kite']
const mode = (u) => modes.indexOf(u.cmd?.mode ?? '')
const preference = (u) =>
  u.cmd?.kitPolicy === 'preferSidearm' ? 2 : u.cmd?.kitPolicy === 'preferPrimary' ? 1 : 0
const kit = (u) => (changing(u) ? 2 + u.change.to : (u.kit ?? 0))
// Different preferences might never change what someone actually does.
// The highlighted spans are reserved for observable orders and equipment.
const signal = (u) => (!u.hp ? -1 : 4 * mode(u) + (u.secondary ? kit(u) : 0))
const command = (u) => names[mode(u)] ?? '待命'
export function personTag(u, short = false) {
  const label = short ? ['刀盾', '枪兵', '弓手', '枪骑', '弓骑', '主帅'][u.k] : labels[u.k]
  return label + ' #' + u.id
}
export function gearTag(u, t) {
  if (!u.hp) return '已阵亡'
  if (down(u)) return '起身还需 ' + ((u.stand - t) / 20).toFixed(2) + ' 秒'
  if (!u.secondary) return ['刀盾', u.braced ? '成阵' : '持枪', '', '', '', '佩剑'][u.k]
  const current = changing(u)
    ? u.change.to
      ? '换剑中'
      : u.k === 3
        ? '回枪中'
        : '回弓中'
    : u.kit
      ? secondaryName(u)
      : u.k === 3 && u.level === 11
        ? '持平'
        : primaryName(u)
  return current + ' · ' + ['自动', '主装优先', '副装优先'][preference(u)]
}
export function commandTag(u) {
  if (!u.hp) return '阵亡'
  if (down(u)) return '起身中'
  const ride = u.mount == null ? '' : u.mounted ? '骑乘 · ' : '步行 · '
  return (
    ride + command(u) + (u.cmd ? ' · 令 ' + (u.cmd.group + 1) + (u.cmd.column != null ? '步' : '') : '')
  )
}
function describe(u, kind, n, h, reason) {
  if (n || h) {
    const form = kind.split('-')[0]
    const text =
      { charge: '冲击', checked: '冲击受阻', arrow: '箭命中', cut: '副装命中', brace: '拒马命中' }[
        form
      ] ?? '近战命中'
    return text + (kind.endsWith('-block') ? ' · 遭格挡' : '') + (h ? ' · 对马' : '')
  }
  if (kind === 'draw-sword' || kind === 'draw-lance' || kind === 'draw-bow') {
    const reasonName = Object.hasOwn(kitReason, reason) ? ' · ' + kitReason[reason] : ''
    return '换' + (kind === 'draw-sword' ? secondaryName(u) : primaryName(u)) + reasonName
  }
  return {
    'sword-ready': secondaryName(u) + '就绪',
    'lance-ready': '长枪就绪',
    'bow-ready': primaryName(u) + '就绪',
    'kit-cancel': '换装中断',
    unseated: '失马生还',
    'on-foot': '起身完成',
    death: '人员阵亡',
    fire: '放箭',
  }[kind]
}

export function compareTrack(b, recorder, variant, camp = 0) {
  const tape = recorder(b)
  const label = variant ? 'B' : 'A'
  const own = b.units.filter((u) => u.team === camp)
  const people = new Map(
    own.map((u) => [
      u.id,
      {
        id: u.id,
        role: u.k,
        events: [],
        hits: [],
        pace: [],
        flags: new Int8Array(limit + 1),
      },
    ]),
  )
  let cursor = 0
  function observe() {
    for (const u of own) {
      const r = people.get(u.id)
      r.pace.push(!u.hp || down(u) ? null : Math.hypot(u.vx, u.vz))
      r.flags[b.tick] = signal(u)
      if (b.tick && u.hp) {
        const rule = u.cmd ? u.cmd.group + 1 : 0
        const key = rule * 100 + mode(u) * 10 + preference(u)
        if (r.order !== key) {
          const text = rule ? '令 ' + rule + ' · ' + command(u) : '待命'
          r.events.push({ label, at: b.tick, id: u.id, type: 'order', text })
          r.order = key
        }
      }
    }
    for (; cursor < b.events.length; cursor++) {
      const [at, kind, id, to, n, reason, , h] = b.events[cursor]
      if (kind === 'end') continue
      const target = people.get(to)
      if (target && (n || h)) {
        const text =
          (h ? '坐骑受击' : kind.endsWith('-block') ? '格挡受击' : '人员受击') + ' · 来自 #' + id
        target.events.push({ label, at, id: to, type: 'hurt', text })
      }
      const r = people.get(id)
      if (!r) continue
      const text = describe(b.units[id], kind, n, h, reason)
      if (!text) continue
      if (n || h) r.hits.push(at)
      r.events.push({ label, at, id, type: kind, text })
    }
  }
  observe()
  return {
    label,
    b,
    tape,
    people,
    advance() {
      if (!b.result) {
        step(b)
        tape.save(b)
        observe()
      }
      return !!b.result
    },
  }
}
// Check both complete battles with the same mirror test as the tournament.
// The playback check also covers tracked speed and mode/gear on every tick.
export function verifySwap(before, after) {
  if (before.length !== 2 || after.length !== 2) throw Error('需要两场比赛')
  for (let i = 0; i < 2; i++) {
    const a = before[i],
      b = after[i]
    mirror(a.b, b.b)
    const next = [...b.people.values()]
    if (!next.length || next.length !== a.people.size) throw Error('跟拍名册不符')
    let j = 0
    for (const [id, previous] of a.people) {
      const person = next[j++]
      if (
        person.role !== previous.role ||
        person.id === id ||
        person.pace.length !== previous.pace.length
      )
        throw Error('换边跟拍对象不符 #' + id)
      for (let t = 0; t < previous.pace.length; t++) {
        if (previous.pace[t] !== person.pace[t] || previous.flags[t] !== person.flags[t])
          throw Error('换边轨迹不符 #' + id + ' · 步 ' + t)
      }
    }
  }
}
// Use a half-open band for each continuous difference. A dead participant or
// a finished game cannot start a new band and contributes no synthetic speed.
export function diffMoments(pair, id) {
  const [a, b] = pair.map((q) => q.people.get(id))
  const cutoff = Math.max(...pair.map((q) => q.tape.last))
  const last = Math.min(...pair.map((q) => q.tape.last))
  const areas = []
  let gear = 0
  for (let i = 1; i <= last; i++) {
    const x = a.flags[i],
      y = b.flags[i]
    if (x < 0 || y < 0) break
    if (x === y) continue
    if ((x & 3) !== (y & 3)) gear ||= i
    const prev = areas.at(-1)
    if (prev?.to === i) prev.to = i + 1
    else areas.push({ from: i, to: i + 1 })
  }
  const list = [...a.events, ...b.events].sort((x, y) => x.at - y.at)
  const first = areas[0]?.from ?? 0
  const hit = Math.min(a.hits[0] ?? Infinity, b.hits[0] ?? Infinity)
  const unseated = list.find((e) => e.type === 'unseated')?.at
  const death = list.find((e) => e.type === 'death')?.at
  const focus =
    gear || (first > 45 ? first : 0) || (Number.isFinite(hit) ? hit : 0) || unseated || death || first
  const beginning = Math.max(0, focus - 42)
  const marks = [
    ['开局', 0],
    ['模式分歧', first === gear ? Infinity : first || Infinity],
    ['换装分歧', gear || Infinity],
    ['首次命中', hit],
    ['失马', unseated ?? Infinity],
    ['阵亡', death ?? Infinity],
  ]
  const times = new Set()
  const entries = marks
    .filter(([, tick]) => {
      if (tick >= cutoff || times.has(tick)) return false
      times.add(tick)
      return true
    })
    .sort((a, b) => a[1] - b[1])
  entries.push(['终局', cutoff])
  return { areas, first, gear, hit, list, beginning, entries, cutoff }
}
export function firstDifference(pair) {
  const list = [...pair[0].people.keys()].map((id) => {
    const { gear, first, hit } = diffMoments(pair, id)
    return { id, gear: gear || Infinity, first: first || Infinity, hit }
  })
  // Show the first observable equipment divergence. Do not select by outcome.
  list.sort((x, y) => x.gear - y.gear || x.first - y.first || x.hit - y.hit || x.id - y.id)
  return list[0].id
}
