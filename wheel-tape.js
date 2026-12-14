// Observer data only. The command is evaluated at t and first visible after
// step t + 1. A dead person never contributes a run of artificial zero speeds.
import { recording } from './replay.js'
import { playExample } from './wheel-cases.js'
import { step } from './sim.js'
import { down } from './mounts.js'
const names = {
  'draw-sword': '开始换剑',
  'sword-ready': '剑盾就绪',
  'draw-lance': '开始回枪',
  'lance-ready': '回枪完成',
  'kit-cancel': '换装中断',
  unseated: '失马生还',
  'on-foot': '起身完成',
  death: '骑手阵亡',
}
const tag = (k, m) => {
  let name = k.startsWith('charge')
    ? '冲击'
    : k.startsWith('checked')
      ? '冲击被拦'
      : k.startsWith('cut')
        ? '剑击'
        : '持枪命中'
  if (k.includes('block')) name += ' · 遭格挡'
  if (m) name += ' · 对马'
  return name
}
export function createTrack(example, variant, recorder = recording) {
  const b = playExample(example, variant)
  const tape = recorder(b)
  const own = b.units.filter((u) => u.team === 0 && u.k === 3)
  const people = new Map(
    own.map((u) => [
      u.id,
      { id: u.id, pace: [], orders: [], events: [], charges: [], clear: 0, fast: 0, exposure: 0 },
    ]),
  )
  let cursor = 0,
    opening = 0
  const label = variant ? 'B' : 'A'
  function mark(person, text, type, at = b.tick) {
    person.events.push({ type, at, label, text, id: person.id })
  }
  function observe() {
    for (const u of own) {
      const p = people.get(u.id)
      p.pace.push(!u.hp || down(u) ? null : Math.hypot(u.vx, u.vz))
      if (!u.hp) continue
      const move = variant && u.mounted && u.cmd?.mode === 'move' && u.cmd.group >= 4 && u.cmd.group < 12
      if (move) {
        opening ||= b.tick
        const last = p.orders.at(-1)
        if (!last || last.to !== b.tick) {
          p.orders.push({ from: b.tick, to: b.tick + 1 })
          mark(p, '开始斜退', 'order')
        } else last.to++
      } else if (p.orders.at(-1)?.to === b.tick && u.mounted) {
        mark(p, '恢复接敌', 'release')
      }
      if (p.orders.length && !p.fast && u.mounted) {
        const clear = b.units.every(
          (v) => v.team === 0 || v.hp === 0 || (v.x - u.x) ** 2 + (v.z - u.z) ** 2 > 16,
        )
        p.exposure = clear && u.forward >= 5.8 ? p.exposure + 1 : 0
        if (p.exposure >= 10) {
          p.fast = b.tick
          mark(p, '持续高速 0.5 秒', 'fast')
        }
      }
    }
    for (; cursor < b.events.length; cursor++) {
      const [t, k, id, to, human, , , mount] = b.events[cursor]
      if (k !== 'end' && (human || mount) && people.has(to))
        mark(
          people.get(to),
          (mount ? '坐骑受击' : k.endsWith('-block') ? '格挡受击' : '人员受击') + ' · 来自 #' + id,
          'hurt',
          t,
        )
      const p = people.get(id)
      if (!p || k === 'end') continue
      if (names[k]) mark(p, names[k], k, t)
      if (human || mount) {
        if (k.startsWith('charge')) p.charges.push(t)
        mark(p, tag(k, mount), k.startsWith('charge') ? 'charge' : 'hit', t)
      }
    }
  }
  observe()
  return {
    label,
    b,
    tape,
    people,
    get opening() {
      return opening
    },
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
export function findMoments(pair, id) {
  const [a, b] = pair.map((q) => q.people.get(id))
  const list = [...a.events, ...b.events].sort((x, y) => x.at - y.at)
  const first = b.orders[0]?.from || pair[1].opening
  const beginning = Math.max(0, first - 46)
  const cutoff = Math.max(...pair.map((q) => q.tape.last))
  const action = b.charges.find((t) => t > (b.fast || first))
  const entries = [
    ['前奏', beginning],
    [b.orders.length ? '首次改令' : '队友改令', first],
    ['恢复高速', b.fast],
    [b.charges[0] === action ? '首次冲击' : '再次冲击', action],
    ['失马', list.find((e) => e.type === 'unseated')?.at],
    ['终局', cutoff],
  ].filter(([s, n]) => n > 0 || s === '前奏')
  return { beginning, first, cutoff, entries, list }
}
