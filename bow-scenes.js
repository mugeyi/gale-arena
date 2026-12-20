// One continuous encounter for each loadout. Position the two figures,
// then let ordinary formation, pressure, retreat and return orders run.
import { init, step } from './sim.js'
import { currentRules } from './cavalry.js'
export function bowDrill(k, policy = 'auto', rules = currentRules, mode = 'hold') {
  const group = k === 2 ? 'bow' : 'rider'
  const here = [k === 4 ? -6.5 : -4.8, 0]
  const guard = {
    name: '守隘',
    rules: [{ group, mode, ...(mode === 'hold' ? { at: here, leash: 1 } : {}), kitPolicy: policy }],
  }
  const withdraw = {
    name: '接触后撤',
    rules: [
      { group: 'guard', mode: 'attack', until: 5.5 },
      { group: 'guard', mode: 'move', at: [-14, 0] },
    ],
  }
  const b = init(
    53,
    guard,
    withdraw,
    [0, 0, +(k === 2), 0, +(k === 4)],
    [1, 0, 0, 0, 0],
    false,
    false,
    true,
    true,
    false,
    rules,
  )
  Object.assign(b.units[0], { x: here[0], z: here[1] })
  Object.assign(b.units[2], { x: 0, z: 0 })
  return b
}
export function timeline(k) {
  const b = bowDrill(k)
  while (b.tick < 260 && !b.result) step(b)
  const events = b.events.filter((e) => e[2] === 0)
  const find = (kind, after = 0) => {
    const row = events.find((e) => e[0] > after && e[1].startsWith(kind))
    if (!row) throw Error('动作缺失 · ' + k + ' ' + kind)
    return row[0]
  }
  const shoot = find('fire'),
    draw = find('draw-sword'),
    armed = find('sword-ready'),
    cut = find('cut'),
    second = find('cut', cut)
  const stow = find('draw-bow'),
    bow = find('bow-ready'),
    again = find('fire', bow)
  return { shoot, draw, armed, cut, second, stow, bow, again }
}
export function bowChapters() {
  return [2, 4].flatMap((k) => {
    const keys = timeline(k)
    const { shoot, draw, armed, cut, second, stow, bow, again } = keys
    const role = k === 2 ? '弓手' : '弓骑兵'
    const id = k === 2 ? 'bow' : 'rider'
    function scene(suffix, label, from, cueTick, cueLabel, tick, tag, after) {
      return {
        name: id + suffix,
        k,
        title: role + ' · ' + label,
        from,
        cueTick,
        cueLabel,
        tick,
        tag,
        after,
        keys,
        cueFrame: (cueTick - from) * 6,
        before: (tick - from) * 6,
        length: (tick - from + after) * 6,
      }
    }
    return [
      scene('', '收弓换剑', 0, shoot, '首发', draw, '换剑', armed - draw + 5),
      scene(
        '-cut',
        k === 2 ? '双手还击' : '剑盾还击',
        draw - 5,
        armed,
        k === 2 ? '握剑' : '举盾',
        cut,
        '接触',
        second - cut + 13,
      ),
      scene('-back', '回弓再射', stow - 12, stow, '收剑', again, '放箭', 17),
    ]
  })
}
