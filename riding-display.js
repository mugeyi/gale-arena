import { profile } from './plan-limits.js'
import {
  changing,
  maxPace,
  archer,
  leaving,
  pinTicks,
  needsEscape,
  bowGates,
  occupiedUntil,
  clearTicks,
} from './cavalry.js'
import { stats, hz } from './sim.js'
export const policyName = { auto: '自动', preferPrimary: '长枪优先', preferSidearm: '剑盾优先' }
export const kitReason = {
  pressure: '持续受阻',
  prepare: '提前准备',
  moving: '转场',
  clear: '空间恢复',
  pinned: '脱离受阻',
}
export const captions = {
  lance: policyName,
  bow: { auto: '自动', preferPrimary: '强弓优先', preferSidearm: '大剑优先' },
  rider: { auto: '自动', preferPrimary: '骑弓优先', preferSidearm: '剑盾优先' },
}
const short = { lance: '枪', bow: '弓', rider: '骑' }
const mark = { auto: '自', preferPrimary: '主', preferSidearm: '副' }
// Fold personal choices into the protocol. A mixed formation remains ONE
// rule (same quota, prev and group geometry) even when all three differ.
export function kitPlan(plan, input) {
  if (!input) return plan
  const options = typeof input === 'string' ? { lance: input } : input
  const active = Object.entries(options).filter(([_, pref]) => pref !== '')
  if (active.some(([role, pref]) => !Object.hasOwn(short, role) || !Object.hasOwn(policyName, pref)))
    throw Error('未知换装偏好')
  if (!active.length) return plan
  let changed = false
  const rules = plan.rules.map((r) => {
    const map = { ...r.kitByRole }
    let next = r
    for (const [role, pref] of active) {
      if (r.group !== '*' && r.group !== role && !(Array.isArray(r.group) && r.group.includes(role)))
        continue
      if ((map[role] ?? r.kitPolicy ?? 'auto') === pref) continue
      changed = true
      if (role === r.group && !r.kitByRole) next = { ...r, kitPolicy: pref }
      else {
        map[role] = pref
        next = { ...r, kitByRole: map }
      }
    }
    return next
  })
  if (!changed) return plan
  const suffix = '·' + active.map(([role, pref]) => short[role] + mark[pref]).join('')
  const name =
    plan.name
      .replace(/·(?:[枪弓骑][自主副]){1,3}$/, '')
      .slice(0, 14 - suffix.length)
      .replace(/[\uD800-\uDBFF]$/, '') + suffix
  const result = { ...plan, name, rules }
  if (new TextEncoder().encode(JSON.stringify(result)).length > profile(result).bytes)
    throw Error('附加偏好后策略超过当前文件上限，请选“听从策略”')
  return result
}
export const kitRole = (u) => (u.k === 2 ? 'bow' : u.k === 3 ? 'lance' : 'rider')
export const primaryName = (u) => (u.k === 2 ? '强弓' : u.k === 4 ? '骑弓' : '长枪')
export const secondaryName = (u) => (u.k === 2 ? '大剑' : '剑盾')
export function bowStatus(u, tick) {
  if (!u.hp) return '已阵亡'
  const [near, need, safe] = bowGates(u)
  if (changing(u)) return kitReason[u.change.reason]
  if (leaving(u) && !u.kit) return '赶路 · 暂停交战'
  if (u.wind) return u.kit ? '挥剑中' : '拉弓中'
  if (u.turnBack > tick) return '控距受阻 · 就地还击'
  if (tick < occupiedUntil(u)) return '动作恢复 ' + ((occupiedUntil(u) - tick) / hz).toFixed(2) + ' s'
  if (u.kit)
    return u.proximity < safe
      ? '回弓需净距 ≥ ' + safe + ' m'
      : '空间恢复 ' + Math.min(u.free, clearTicks(u)) + '/' + clearTicks(u) + ' 步'
  if (u.pressure && !u.pinned) return '正在拉开 · 保持用弓'
  if (u.pressure && needsEscape(u))
    return '脱离受阻 ' + Math.min(u.pinned, pinTicks(u)) + '/' + pinTicks(u) + ' 步'
  if (u.pressure) return '受压 ' + Math.min(u.pressure, need) + '/' + need + ' 步'
  return '受压判定 ≤ ' + near + ' m'
}
export function rideLabel(u) {
  if (u.dead) return '已阵亡'
  if(u.fall&&!u.up)return '失马 · 起身中'
  if(u.k===5)return (u.mounted?'骑乘':'步行')+(u.wind?' · 挥刀':' · 主帅')
  if (changing(u))
    return (u.change.to ? '换剑' : archer(u) ? '回弓' : '回枪') + ' ' + (u.pending / hz).toFixed(2) + ' s'
  if (u.kit) return (u.fall?'步行 · ':'')+(u.wind ? '挥剑' : secondaryName(u))
  if(u.fall)return u.k===4?u.wind?'步行拉弓':'步行 · 骑弓':u.wind?'步行刺击':'步行 · 持枪'
  if (u.k === 2) return u.wind ? '拉弓' : '强弓'
  if (u.k === 4)
    return u.wind ? '骑射' : u.cmd?.mode === 'kite' ? '控距绕行' : u.straight >= 7 ? '疾驰' : '骑行'
  if (u.level >= 10) return u.run >= 8 ? '持平 · 已蓄速' : '持平'
  if (u.level > 0) return u.level < u.prevLevel ? '收起' : u.level > u.prevLevel ? '放平中' : '持枪'
  return u.wind ? '近身攻击' : '持枪'
}
export function ridingHud() {
  const hud = document.querySelector('#ridehud')
  if (!hud) return () => {}
  const number = hud.querySelector('b'),
    label = hud.querySelector('span'),
    bar = hud.querySelector('i'),life=hud.querySelector('em')
  let last = ''
  return (u,b) => {
    const hidden = !u || !u.hp || !(u.fast || u.mount!=null || (u.secondary && u.k === 2))
    if (hud.hidden !== hidden) hud.hidden = hidden
    if (hidden) return
    const speed = Math.hypot(u.vx, u.vz)
    const n = speed.toFixed(2),
      l = u.fall&&!u.up&&b?'起身 '+((u.stand-b.tick)/hz).toFixed(2)+' s':rideLabel(u)
    const m=b?.mounts?.[u.mount]
    const extra=m?'#'+u.id+'　人 '+u.hp+' / '+u.capacity+'　'+(m.dead?'坐骑倒地':'马 '+m.hp+' / '+m.capacity):''
    if (last === n + l+extra) return
    last = n + l+extra
    if(life){
      life.hidden=!extra
      life.textContent=extra
    }
    number.textContent = n
    label.textContent = l
    bar.style.setProperty('--pace', Math.min(1, speed / maxPace(u, stats[u.k][1])))
  }
}
