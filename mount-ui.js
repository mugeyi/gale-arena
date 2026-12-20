// The observer sees both rosters. Only sim.observe supplies strategy input.
import { down, capHP, recoveryLeft } from './mounts.js'
import { hz, stats } from './sim.js'
import { labels } from './orders.js'
export const column = (u) => u.cmd?.column ?? u.cmd?.group
export const canTrack = (u) => !!(u?.secondary || u?.mount != null)
export const formationLabel = (g) => String((g.rule ?? g.id) + 1) + (g.detached ? '步' : '')
export const memberLabel = (u) =>
  labels[u.k] +
  ' #' +
  u.id +
  (u.mount == null ? '' : !u.hp ? ' · 阵亡' : u.mounted ? ' · 骑乘' : down(u) ? ' · 起身' : ' · 步行')
export const recovery = (u, t) => '起身 ' + (recoveryLeft(u, t) / hz).toFixed(2) + ' s'
export function horseText(m) {
  return m.dead ? '坐骑倒地' : m.loose ? '无主马退场' : '坐骑 ' + m.hp + ' / ' + m.capacity
}
export function riderPrefix(u, b) {
  const m = b.mounts?.[u.mount]
  if (!m) return 'HP ' + u.hp
  const pair = 'HP ' + u.hp + ' / ' + capHP(u, stats) + ' · ' + horseText(m)
  if (!u.hp) return pair + ' · 人员阵亡'
  const status = down(u) ? recovery(u, b.tick) : u.mounted ? '骑乘' : '步行'
  const hit = b.events.findLast((e) => e[0] === b.tick && e[3] === u.id && e[7])
  return (
    pair +
    ' · ' +
    status +
    (hit ? ' · 马受击 ' + hit[7] : '') +
    (u.cmd?.column != null ? ' · 步行分列' : '')
  )
}
export function riderRow(btn, b, units, team, k) {
  const extra = btn.querySelector('.mountLine')
  if (!extra) return
  extra.hidden = !b.mounts
  if (!b.mounts) return
  if (k === 5) {
    const u = units[0] ?? b.units.find((v) => v.team === team && v.k === 5)
    const m = b.mounts[u.mount]
    extra.textContent = m.loose
      ? '无主马退场'
      : m.dead
        ? u.dead
          ? '人马阵亡'
          : down(u)
            ? '失马 · ' + recovery(u, b.tick)
            : '失马 · 步行指挥'
        : horseText(m)
    btn.title = '跟随主帅 · ' + extra.textContent
    extra.dataset.warn = String(!!m.dead || (!m.loose && m.hp <= m.capacity / 3))
  } else {
    const riding = units.filter((u) => u.mounted).length
    const recovering = units.filter(down).length
    const foot = units.length - riding - recovering
    const numbers = [riding, recovering, foot]
    if (!extra.childElementCount) {
      extra.classList.add('mountCounts')
      for (const label of ['骑乘', '起身', '步行']) {
        const cell = document.createElement('span')
        cell.append(label + ' ', document.createElement('strong'))
        extra.append(cell)
      }
    }
    for (let i = 0; i < numbers.length; i++) {
      const cell = extra.children[i].lastChild
      const value = String(numbers[i])
      if (cell.textContent !== value) cell.textContent = value
    }
    extra.dataset.warn = String(recovering > 0)
    btn.title += ' · 骑乘 ' + riding + ' · 起身 ' + recovering + ' · 步行 ' + foot + ' · 再次点击轮换跟拍'
  }
}
export const previewMatches = {
  '#ride': [1, 9, 91, 'charge', 60],
  '#again': [2, 1, 39, 'charge', 60, 1],
  '#bow': [0, 1, 26, 'draw-sword', 30],
  '#rider': [0, 1, 43, 'draw-sword', 30],
  '#unseat': [2, 1, 39, 'unseated', 47],
  '#interrupt': [0, 9, 95, 'kit-cancel', 21],
  '#shortbow': [0, 1, 43, 'unseated', 22],
  '#captain': [0, 9, 99, 'unseated', 28],
  '#loose': [0, 1, 39, 'mount-loose', 20],
}
export function mountJumps(b, tape, team, jumps) {
  if (!b.mounts) return
  const who = (team ? '蓝' : '红') + '方'
  const seen = new Set()
  function add(t, action, id) {
    if (seen.has(action)) return
    seen.add(action)
    const g = tape.decisions.findLast((d) => d.tick < t)?.groups.find((g) => g.ids.includes(id))
    jumps.push([
      t,
      who + action + ' · ' + labels[b.units[id].k] + ' #' + id,
      g ? team + '-' + g.id : undefined,
      id,
    ])
  }
  const feet = new Set()
  for (const [t, k, id, target, n, _, __, horse] of tape.events) {
    const u = b.units[id]
    if (horse && b.units[target]?.team === team) add(t, '坐骑首次受击', target)
    if (u?.team !== team || u.mount == null) continue
    if (k === 'unseated') {
      add(t, '首次失马生还', id)
      if (u.k === 5) add(t, '主帅失马生还', id)
    }
    if (k === 'on-foot') {
      add(t, '首次起身', id)
      feet.add(id)
    }
    if (k === 'mount-loose') add(t, '首次无主马退场', id)
    if (!feet.has(id)) continue
    if (k === 'fire') add(t, '失马后首次步射', id)
    if ((n || horse) && !k.startsWith('arrow')) add(t, '失马后首次近战命中', id)
  }
}
