import { changing, maxPace } from './cavalry.js'
import { stats, hz } from './sim.js'
export const policyName = { auto: '自动', preferPrimary: '长枪优先', preferSidearm: '剑盾优先' }
export const kitReason = { pressure: '持续受阻', prepare: '提前准备', moving: '转场', clear: '空间恢复' }
// Resolve local match preferences into ordinary JSON commands for the archive.
export function kitPlan(plan, policy) {
  if (!policy) return plan
  if (!Object.hasOwn(policyName, policy)) throw Error('未知换装偏好')
  const includesLance = (r) =>
    r.group === '*' || r.group === 'lance' || (Array.isArray(r.group) && r.group.includes('lance'))
  if (!plan.rules.some((r) => includesLance(r) && (r.kitPolicy ?? 'auto') !== policy)) return plan
  const suffix = { auto: '·自动', preferPrimary: '·主装', preferSidearm: '·副装' }[policy]
  const name =
    plan.name
      .replace(/·(自动|主装|副装)$/, '')
      .slice(0, 14 - suffix.length)
      .replace(/[\uD800-\uDBFF]$/, '') + suffix
  const result = {
    ...plan,
    name,
    rules: plan.rules.map((r) => (includesLance(r) ? { ...r, kitPolicy: policy } : r)),
  }
  if (new TextEncoder().encode(JSON.stringify(result)).length > 32768)
    throw Error('附加偏好后策略超过 32 KB，请选“听从策略”')
  return result
}
export function rideLabel(u) {
  if (u.dead) return '已阵亡'
  if (u.k === 4)
    return u.wind ? '骑射' : u.cmd?.mode === 'kite' ? '控距绕行' : u.straight >= 7 ? '疾驰' : '骑行'
  if (changing(u)) return (u.change.to ? '换剑' : '回枪') + ' ' + (u.pending / hz).toFixed(2) + ' s'
  if (u.kit) return u.wind ? '挥剑' : '剑盾'
  if (u.level >= 10) return u.run >= 8 ? '持平 · 已蓄速' : '持平'
  if (u.level > 0) return u.level < u.prevLevel ? '收起' : u.level > u.prevLevel ? '放平中' : '持枪'
  return u.wind ? '近身攻击' : '持枪'
}
export function ridingHud() {
  const hud = document.querySelector('#ridehud')
  if (!hud) return () => {}
  const number = hud.querySelector('b'),
    label = hud.querySelector('span'),
    bar = hud.querySelector('i')
  let last = ''
  return (u) => {
    const hidden = !u || !u.hp || !(u.k === 3 || u.k === 4) || !u.fast
    if (hud.hidden !== hidden) hud.hidden = hidden
    if (hidden) return
    const speed = Math.hypot(u.vx, u.vz)
    const n = speed.toFixed(2),
      l = rideLabel(u)
    if (last === n + l) return
    last = n + l
    number.textContent = n
    label.textContent = l
    bar.style.setProperty('--pace', Math.min(1, speed / maxPace(u, stats[u.k][1])))
  }
}
