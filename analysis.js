import { departure } from './dismount-motion.js'
import { column, canTrack, formationLabel, memberLabel, riderPrefix, mountJumps } from './mount-ui.js'
import { down, recoveryLeft } from './mounts.js'
import { maxPace, changing, archer, bowInHand, profile, lanceRules } from './cavalry.js'
import {
  rideLabel,
  policyName,
  kitReason,
  captions,
  kitRole,
  bowStatus,
  primaryName,
  secondaryName,
} from './riding-display.js'
import { uphill } from './terrain.js'
import { shieldLine, neighbourhood, radius, travelTime } from './local.js'
import { wingChanges, rideCycles } from './replay.js'
import { Vector3 } from 'three'
import { renderFraction } from './view-motion.js'
import { ground, stats } from './sim.js'
import { labels, plans } from './orders.js'
const $ = (s) => document.querySelector(s)
export const mode = { hold: '守阵', move: '移动', attack: '接敌', kite: '控距' }
const status = { engaged: '交战', blocked: '受阻', arrived: '到位', moving: '行进' }
const color = ['#ff8361', '#71bfff']
// The personal index only observes the recorded events. In particular, a
// rejected approach is shown separately from an actual high-speed hit.
function personalIndex(tape, u) {
  const menu = $('#jumps')
  const previous = menu.querySelector('optgroup')
  if (previous && previous.dataset.member === String(u?.id)) return
  previous?.remove()
  menu.options[0].text = '关键事件'
  if (!u) return
  const index = document.createElement('optgroup')
  index.dataset.member = String(u.id)
  const title = u.k === 3 ? '枪骑' : labels[u.k]
  index.label = (u.team ? '蓝方' : '红方') + title + ' #' + u.id + ' · 个人记录'
  let firstShot = true,
    firstBlock = true
  let firstHorse = true,
    foot = false,
    footShot = false,
    footHit = false
  let firstCut = true
  let returned = false
  const add = (t, label) => {
    const option = new Option((t / 20).toFixed(2) + 's #' + u.id + ' · ' + label, t)
    option.dataset.rider = u.id
    index.append(option)
  }
  for (const [tick, kind, id, victim, n, , , horse] of tape.events) {
    if (firstHorse && horse && victim === u.id) {
      firstHorse = false
      add(tick, '坐骑首次受击')
    }
    if (u.k === 4 && victim === u.id && firstBlock && kind.endsWith('-block')) {
      firstBlock = false
      add(tick, '首次小盾格挡')
    }
    if (id !== u.id) continue
    if (foot && !footShot && kind === 'fire') {
      footShot = true
      add(tick, '失马后首次步射')
    }
    if (foot && !footHit && (n || horse) && !kind.startsWith('arrow')) {
      footHit = true
      add(tick, '步战首击 · ' + (kind.startsWith('cut') ? '剑盾' : u.k === 5 ? '主帅' : '长枪'))
    }
    switch (kind) {
      case 'mount-down':
        add(Math.max(1, tick - 20), '马倒地前 1 秒')
        add(tick, '坐骑倒地')
        break
      case 'mount-loose':
        add(tick, '无主马离场')
        break
      case 'unseated':
        add(tick, '失马生还')
        break
      case 'on-foot': {
        foot = true
        add(tick, '起身 · 步战')
        const d = tape.decisions.find((d) => d.tick >= tick && d.groups.some((g) => g.ids.includes(id)))
        if (d) {
          const g = d.groups.find((g) => g.ids.includes(id))
          add(d.tick + 1, '步行接令 · ' + formationLabel(g) + ' 组' + mode[g.mode])
        }
        break
      }
      case 'fire':
        if (firstShot || returned) add(tick, returned ? '回弓后首发' : '首次放箭')
        returned = false
        firstShot = false
        break
      case 'draw-bow':
        add(tick, '收剑回弓')
        break
      case 'bow-ready':
        returned = true
        add(tick, '回弓完成')
        break
      case 'charge':
      case 'charge-block':
      case 'charge-mount':
        add(Math.max(1, tick - 20), '接触前 1 秒')
        add(tick, returned ? '回枪后冲锋' : '冲锋接敌')
        returned = false
        break
      case 'checked':
      case 'checked-block':
        add(tick, '被枪阵拦下')
        break
      case 'draw-sword':
        if (archer(u)) {
          add(Math.max(1, tick - 20), '换剑前 1 秒')
          add(tick, '收弓换剑')
          returned = false
        } else add(tick, '收枪换剑')
        break
      case 'sword-ready':
        firstCut = true
        add(tick, archer(u) ? secondaryName(u) + '就绪' : '换剑完成')
        break
      case 'cut':
      case 'cut-block':
      case 'cut-mount':
        if (firstCut) add(tick, '换剑后首击')
        firstCut = false
        break
      case 'draw-lance':
        add(tick, '收剑回枪')
        break
      case 'lance-ready':
        returned = true
        add(tick, '回枪完成')
        break
      case 'kit-cancel':
        add(tick, '交接中断')
        break
      case 'death':
        add(tick, '阵亡')
        break
    }
  }
  if (!index.childElementCount) return
  // Lead-in bookmarks may precede the last recorded hit or order.
  index.replaceChildren(...[...index.children].sort((a, b) => Number(a.value) - Number(b.value)))
  menu.options[0].text = title + ' #' + u.id + ' · 关键事件'
  menu.options[0].after(index)
}
export function analysis(camera, seek, focus) {
  let tracked = null,
    picked = null,
    selected = null,
    cached = -1
  const range = $('#scrub')
  range.oninput = () => seek(+range.value)
  function chart(b, tape) {
    const max = tape.last
    range.max = max
    range.value = b.tick
    $('#stamp').textContent = (b.tick / 20).toFixed(2) + ' / ' + (max / 20).toFixed(2) + ' s'
    if (cached === max) return
    cached = max
    let paths = '',
      marks = '',
      jumps = wingChanges(b.units, tape.decisions)
    const cycles = rideCycles(b.units, tape.decisions, tape.events)
    for (let team of [0, 1]) {
      if ([10, 11].some((i) => JSON.stringify(b.plans[team]) === JSON.stringify(plans[i]))) {
        const d = tape.decisions.find((x) => x.groups.some((g) => g.team === team && g.id === 2))
        if (d) {
          const key = team + '-2',
            label = (team ? '蓝' : '红') + '方' + b.plans[team].name
          jumps.push([d.tick + 1, label + ' · 接令', key])
          const hit = tape.events.find(
            (e) =>
              e[4] &&
              e[0] > d.tick &&
              e[0] <= 760 &&
              b.units[e[3]].k === 0 &&
              b.units[e[3]].team === team,
          )
          if (hit) jumps.push([hit[0], label + ' · 盾线受击', key])
        }
      }
      if (JSON.stringify(b.plans[team]) === JSON.stringify(plans[9])) {
        const split = tape.decisions.find((d) =>
          [6, 7].every((id) => d.groups.some((g) => g.team === team && g.id === id)),
        )
        if (split)
          for (const id of [6, 7]) {
            const group = split.groups.find((g) => g.team === team && g.id === id)
            jumps.push([
              split.tick + 1,
              (team ? '蓝' : '红') + '方弓手 · 控距 ' + (id === 6 ? 8 : 14) + ' m',
              team + '-' + id,
              group.ids[0],
            ])
          }
      }
      const compressed = tape.events.find(
        (e) =>
          e[6] > 0 && b.units[e[2]].team === team && (!b.units[e[2]].dead || b.units[e[2]].dead > e[0]),
      )
      if (compressed) {
        const [tick, , id] = compressed
        const group = tape.decisions
          .findLast((d) => d.tick < tick)
          ?.groups.find((g) => g.ids.includes(id))
        if (group)
          jumps.push([
            tick,
            (team ? '蓝' : '红') + '方枪骑 #' + id + ' · 贴身受限',
            team + '-' + group.id,
            id,
          ])
      }
      const limited = (g) => g.team === team && g.candidates > g.quota
      const split = tape.decisions.find((d) => d.groups.some(limited))
      if (split) {
        const g = split.groups.find(limited)
        const label = (team ? '蓝' : '红') + '方限额 · ' + g.candidates + ' 选 ' + g.size
        jumps.push([split.tick + 1, label, team + '-' + g.id, g.ids[0]])
      }
      const ride = cycles.find((r) => r.team === team)
      if (ride)
        ride.steps.forEach(([tick, group], i) =>
          jumps.push([
            tick,
            (team ? '蓝' : '红') +
              '方枪骑 #' +
              ride.id +
              ' · ' +
              ['前次命中', '撤出', '再出动', '回冲命中'][i],
            team + '-' + group,
            ride.id,
          ]),
        )
      if ([5, 6, 7, 8].some((i) => JSON.stringify(b.plans[team]) === JSON.stringify(plans[i]))) {
        for (const [id, label] of [
          [5, '枪兵补位'],
          [6, '弓骑支援'],
          [7, '弓手后撤'],
        ]) {
          const d = tape.decisions.find((d) => d.groups.some((g) => g.team === team && g.id === id))
          if (d) jumps.push([d.tick + 1, (team ? '蓝' : '红') + '方' + label, team + '-' + id])
        }
      }
      if (b.ruleset) {
        for (const [type, text] of [
          ['draw-sword', '开始换剑'],
          ['sword-ready', '剑盾就绪'],
          ['cut', '首次挥剑命中'],
          ['draw-lance', '开始回枪'],
          ['lance-ready', '回枪就绪'],
          ['kit-cancel', '换装中断'],
        ]) {
          const first = tape.events.find(
            (e) =>
              (e[1] === type || (type === 'cut' && e[1] === 'cut-block')) &&
              b.units[e[2]].team === team &&
              b.units[e[2]].k === 3,
          )
          if (!first) continue
          const [t, , id] = first
          const group = tape.decisions.findLast((d) => d.tick < t)?.groups.find((g) => g.ids.includes(id))
          const reason = kitReason[first[5]]
          jumps.push([
            t,
            (team ? '蓝' : '红') + '方枪骑 #' + id + ' · ' + text + (reason ? ' · ' + reason : ''),
            group ? team + '-' + group.id : undefined,
            id,
          ])
        }
      }
      if (b.ruleset > lanceRules) {
        for (const k of [2, 4]) {
          const found = new Set()
          const back = new Set()
          for (const [t, kind, id] of tape.events) {
            if (kind === 'end' || b.units[id].k !== k || b.units[id].team !== team) continue
            if (kind === 'bow-ready') back.add(id)
            if (kind === 'draw-sword') back.delete(id)
            const category = kind.startsWith('cut') ? 'cut' : kind
            const text =
              category === 'fire'
                ? back.has(id)
                  ? '回弓后首发'
                  : ''
                : {
                    'draw-sword': '收弓换剑',
                    'sword-ready': secondaryName(b.units[id]) + '就绪',
                    cut: '近战首击',
                    'draw-bow': '收剑回弓',
                    'kit-cancel': '换装中断',
                  }[category]
            if (!text || found.has(category)) continue
            found.add(category)
            const g = tape.decisions.findLast((d) => d.tick < t)?.groups.find((g) => g.ids.includes(id))
            jumps.push([
              t,
              (team ? '蓝' : '红') + '方' + labels[k] + ' #' + id + ' · ' + text,
              g ? team + '-' + g.id : undefined,
              id,
            ])
          }
        }
      }
      const charge = tape.events.find((e) => e[1].startsWith('charge') && b.units[e[2]].team === team)
      if (charge) {
        const [tick, , id] = charge
        const label = (team ? '蓝' : '红') + '方首次冲锋'
        if (b.ruleset) {
          for (const [t, title] of [
            [Math.max(1, tick - 20), '前 1 秒'],
            [tick, '命中'],
          ]) {
            const group = tape.decisions
              .findLast((d) => d.tick < t)
              ?.groups.find((g) => g.ids.includes(id))
            jumps.push([t, label + title + ' · #' + id, group ? team + '-' + group.id : undefined, id])
          }
        } else jumps.push([tick, label + '命中'])
      }
      const charged = new Set()
      for (const e of tape.events) {
        if (!e[1].startsWith('charge') || b.units[e[2]].team !== team) continue
        if (charged.has(e[2])) {
          jumps.push([e[0], (team ? '蓝' : '红') + '方枪骑 #' + e[2] + ' 再次冲锋命中'])
          break
        }
        charged.add(e[2])
      }
      mountJumps(b, tape, team, jumps)
      let n = b.units.filter((u) => u.team === team).length
      let line = 'M0 ' + (52 - n)
      for (let [t, k, id, target, damage] of tape.events) {
        let u = b.units[id],
          x = (t / Math.max(1, max)) * 1000
        if (k === 'death' && u.team === team) line += 'H' + x + 'V' + (52 - --n)
        if (damage && b.units[target]?.k === 5 && b.units[target].team === team) {
          marks += '<path stroke="' + color[team] + '" stroke-width="2" d="M' + x + ' 55v8"/>'
          jumps.push([t, (team ? '蓝' : '红') + '帅受击'])
        }
      }
      paths += '<path fill="none" stroke="' + color[team] + '" stroke-width="2.6" d="' + line + 'H1000"/>'
    }
    $('#curve').innerHTML = paths + marks
    let first = tape.events.find((e) => e[4] || e[7])
    if (first) jumps.push([first[0], '首次命中'])
    let death = tape.events.find((e) => e[1] === 'death')
    if (death) jumps.push([death[0], '首次阵亡'])
    $('#jumps').replaceChildren(
      new Option('关键事件', ''),
      ...jumps
        .sort((a, b) => a[0] - b[0])
        .map(([t, s, key, id]) => {
          const option = new Option((t / 20).toFixed(2) + 's ' + s, t)
          if (id !== undefined) option.dataset.rider = id
          if (key) option.dataset.group = key
          return option
        }),
    )
  }
  $('#jumps').onchange = (e) => {
    const key = e.target.selectedOptions[0]?.dataset.group
    if (key) selected = key
    const rider = e.target.selectedOptions[0]?.dataset.rider
    tracked = rider ?? null
    picked = tracked
    if (e.target.value) seek(+e.target.value)
    if (rider !== undefined) focus(+rider)
    e.target.blur()
  }
  function refresh(b, tape) {
    if ($('#review').hidden) return
    chart(b, tape)
    const rider = tracked === null ? null : b.units[tracked]
    if (rider?.cmd && canTrack(rider) && b.ruleset) {
      selected = rider.team + '-' + column(rider)
      picked = String(rider.id)
    }
    for (let team of [0, 1]) {
      const list = $('#groups' + team)
      list.replaceChildren()
      for (let g of b.groups[team]) {
        const btn = document.createElement('button')
        const key = team + '-' + g.id
        btn.classList.toggle('picked', selected === key)
        btn.innerHTML =
          '<b>' +
          formationLabel(g) +
          '</b> ' +
          mode[g.mode] +
          ' · ' +
          status[g.status] +
          '<span>' +
          g.size +
          '人　' +
          Math.round(g.cohesion * 100) +
          '%</span>'
        btn.onclick = () => {
          tracked = null
          selected = selected === key ? null : key
          refresh(b, tape)
        }
        btn.title = (g.detached ? '同令步行分列 · ' : '') + '阵宽 ' + g.width.toFixed(1) + ' m · 点击筛选'
        list.append(btn)
      }
    }
    const members = b.units.filter(
      (u) =>
        (u.hp || (u.dead && u.dead === b.tick) || rider === u) &&
        u.cmd &&
        selected === u.team + '-' + column(u),
    )
    const box = $('#member'),
      ids = members.map(memberLabel).join(',')
    if (box.dataset.ids !== ids) {
      box.dataset.ids = ids
      box.hidden = !members.length
      box.replaceChildren(...members.map((u) => new Option(memberLabel(u), u.id)))
    }
    if (picked !== null) {
      box.value = picked
      picked = null
    }
    box.onchange = () => {
      tracked = b.ruleset && canTrack(b.units[box.value]) ? box.value : null
      refresh(b, tape)
      if (tracked !== null) focus(+tracked)
      box.blur()
    }
    const u = members.find((u) => String(u.id) === box.value)
    const indexed = canTrack(rider) ? rider : u
    personalIndex(tape, b.ruleset && canTrack(indexed) ? indexed : null)
    const impact =
      u?.k === 3 &&
      b.events.findLast((e) => e[0] === b.tick && e[2] === u.id && e[1].startsWith('charge'))
    const cramped = u?.k === 3 && b.events.findLast((e) => e[0] === b.tick && e[2] === u.id && e[6] > 0)
    const line = u && b.units.filter((a) => a.team === u.team && a.hp && a.k === 0)
    const lead = line?.length ? u.sign * (u.x - line.reduce((v, a) => v + a.x, 0) / line.length) : null
    const offset =
      lead === null
        ? ''
        : ' · ' + (lead >= 0 ? '领先盾线 ' : '落后盾线 ') + Math.abs(lead).toFixed(1) + ' m'
    const info =
      u &&
      neighbourhood(
        u,
        b.units.filter((a) => a.hp && a.team === u.team),
        b.units.filter((a) => a.hp && a.team !== u.team),
      )
    let eta = ''
    if (
      u &&
      [5, 6].includes(u.cmd.group) &&
      [5, 6, 7, 8].some((i) => JSON.stringify(plans[i]) === JSON.stringify(b.plans[u.team]))
    ) {
      const g = b.groups[u.team].find((g) => g.id === column(u)) ?? u.cmd
      const seconds = travelTime(
        {
          ...u,
          role: u.k,
          face: (u.a * 180) / Math.PI + 180 * u.team,
          top: maxPace(u, stats[u.k][1]),
          recover: recoveryLeft(u, b.tick),
        },
        g.x,
        g.z,
        3,
      )
      eta = seconds === 0 ? ' · 已进支援区' : ' · 预计到位 ' + seconds.toFixed(1) + ' s'
    }
    const ranged = u && u.hp && !down(u) && bowInHand(u)
    const released =
      ranged && b.events.findLast((e) => e[0] === b.tick && e[1] === 'fire' && e[2] === u.id)
    const target = ranged && b.units[released ? released[3] : u.wind ? u.aim : u.cmd.target]
    const d = target?.hp ? Math.hypot(u.x - target.x, u.z - target.z) : null
    const action = !ranged
      ? ''
      : released
        ? '已放箭'
        : u.wind
          ? '拉弓'
          : u.cmd.mode === 'move' || u.cmd.transit
            ? '转场'
            : d === null
              ? '待换目标'
              : u.k === 2 && u.cmd.mode === 'kite' && d < u.cmd.range - 1
                ? '控距后撤'
                : d > stats[u.k][2]
                  ? '射程外'
                  : u.ready > b.tick
                    ? '恢复中'
                    : '待射'
    let formation = ''
    if (u && u.k <= 1) {
      const enemies = b.units
        .filter((v) => v.hp && v.team !== u.team)
        .map((v) => ({ role: v.k, x: v.x * u.sign, z: v.z * u.sign }))
      const wall = shieldLine(enemies)
      const pikes = b.units.filter((v) => v.hp && v.team === u.team && v.k === 1)
      const supported = line.filter((g) =>
        pikes.some((v) => Math.hypot(v.x - g.x, v.z - g.z) <= 2.5),
      ).length
      formation =
        ' · 敌盾列 ' +
        wall.size +
        ' 人 / 宽 ' +
        wall.width.toFixed(1) +
        ' m · 前出骑兵 ' +
        wall.ahead +
        ' · 近枪盾兵 ' +
        supported +
        '/' +
        line.length
      if (JSON.stringify(b.plans[u.team]) === JSON.stringify(plans[11])) {
        const m = b.memory[u.team]
        formation +=
          ' · ' +
          (b.tick > 760
            ? '已结束'
            : m[6]
              ? '已撤令'
              : m[0]
                ? '已合阵'
                : b.tick > 240
                  ? '保持原阵'
                  : '确认 ' + m[4] + '/3')
      }
    }
    const e = b.events.findLast((e) => e[4] || e[7])
    let kit = ''
    if (u?.secondary && archer(u)) {
      const pref = captions[kitRole(u)][u.cmd?.kitPolicy ?? 'auto']
      const hit = b.events.findLast((e) => e[0] === b.tick && e[3] === u.id && e[4])
      const cut = b.events.findLast((e) => e[0] === b.tick && e[2] === u.id && e[1].startsWith('cut'))
      const shield =
        u.k === 2
          ? ''
          : u.buckler
            ? hit
              ? hit[1].endsWith('-block')
                ? '小盾格挡'
                : '小盾未覆盖'
              : '小盾就位'
            : changing(u)
              ? '交接无盾'
              : '小盾收挂'
      const hand = changing(u) ? rideLabel(u) : u.kit ? secondaryName(u) : primaryName(u)
      const state =
        u.change?.cancel && !u.up
          ? '交接中断'
          : cut
            ? (cut[7] ? '击中坐骑 ' : cut[1].endsWith('-block') ? '对方格挡 −' : '近战命中 −') +
              (cut[7] || cut[4])
            : released
              ? '已放箭'
              : bowStatus(u, b.tick)
      const distance = changing(u)
        ? '交接中'
        : u.kit
          ? '近战 ' + profile(u, stats[u.k])[2] + ' m'
          : '射程 ' + stats[u.k][2] + ' m'
      kit = [
        pref,
        hand,
        state,
        shield,
        distance,
        '净距 ' + u.proximity.toFixed(2) + ' m',
        u.cmd.mode === 'kite' ? '控距 ' + u.cmd.range + ' m' : '',
        ranged && d !== null ? '目标 ' + d.toFixed(1) + ' m' : '',
        ranged && !released && !u.wind && action && !u.pressure ? action : '',
      ]
        .filter(Boolean)
        .join(' · ')
    } else if (u?.secondary) {
      const policy = policyName[u.cmd?.kitPolicy ?? 'auto']
      const why =
        u.change && (changing(u) || b.tick - u.change.end < 20) ? ' · ' + kitReason[u.change.reason] : ''
      const status =
        u.change?.cancel && !u.up
          ? ' · 交接中断'
          : changing(u)
            ? ''
            : u.kit
              ? u.free
                ? ' · 已拉开 ' + (u.free / 20).toFixed(2) + ' s'
                : ' · 等待净空'
              : u.pressure
                ? ' · 受压 ' + (u.pressure / 20).toFixed(2) + ' s'
                : ''
      const shield = b.events.findLast((e) => e[0] === b.tick && e[3] === u.id && e[4])
      kit =
        policy +
        ' · ' +
        rideLabel(u) +
        why +
        status +
        (shield ? (shield[1].endsWith('-block') ? ' · 小盾格挡' : ' · 小盾未覆盖') : '') +
        ' · '
    }
    $('#note').textContent = u
      ? riderPrefix(u, b) +
        ' · 速度 ' +
        Math.hypot(u.vx, u.vz).toFixed(1) +
        ' m/s · ' +
        (b.slopes
          ? '高 ' +
            ground(u.x, u.z).toFixed(1) +
            ' m · 朝向坡速 ' +
            Math.round(uphill(u.x, u.z, u.sign * Math.cos(u.a), u.sign * Math.sin(u.a)) * 100) +
            '% · '
          : '') +
        (!u.hp
          ? '已停止受令'
          : down(u)
            ? '暂停攻击和格挡 · 保留' +
              (u.k === 5 ? '主帅装备' : u.kit ? secondaryName(u) : primaryName(u))
            : archer(u)
              ? u.secondary
                ? kit
                : action +
                  (u.cmd.mode === 'kite'
                    ? ' · 控距 ' + u.cmd.range + ' m'
                    : ' · 射程 ' + stats[u.k][2] + ' m') +
                  (d === null ? '' : ' · 目标 ' + d.toFixed(1) + ' m')
              : u.k === 3 && !b.legacy
                ? u.fall
                  ? kit + '步战距离 ' + profile(u, stats[u.k])[2] + ' m'
                  : kit +
                    (impact ? '本击助跑 ' : '助跑 ') +
                    (impact?.[5] ?? (u.wind && u.charge ? u.approach : u.run)).toFixed(1) +
                    ' m'
                : u.k === 1 && !b.classic
                  ? u.braced
                    ? '枪阵成形'
                    : '未成阵'
                  : '目标 #' + u.cmd.target) +
        (u.cmd.transit ? ' · 转场中 ' + Math.hypot(u.cmd.x - u.x, u.cmd.z - u.z).toFixed(1) + ' m' : '') +
        (u.k === 3
          ? ' · 最近敌军 ' +
            Math.min(
              ...b.units
                .filter((v) => v.hp && v.team !== u.team)
                .map((v) => Math.hypot(v.x - u.x, v.z - u.z)),
            ).toFixed(1) +
            ' m'
          : '') +
        (cramped
          ? ' · 贴身受限 基础 −' +
            cramped[6] +
            (cramped[7] ? ' · 命中坐骑 ' : ' · 结算 ') +
            (cramped[7] || cramped[4])
          : u.cmd.quota
            ? ' · 候选 ' + u.cmd.candidates + ' / 名额 ' + u.cmd.quota + ' · 步兵支援 ' + info.foot
            : formation || eta || offset) +
        ' · 7 m 内友 ' +
        info.friends +
        ' / 敌 ' +
        info.hostiles +
        ' · 最近步兵 ' +
        (info.support === 200 ? '无' : info.support.toFixed(1) + ' m')
      : e
        ? (e[0] / 20).toFixed(2) +
          's　' +
          (b.units[e[2]].team ? '蓝' : '红') +
          labels[b.units[e[2]].k] +
          ' → ' +
          labels[b.units[e[3]].k] +
          ' #' +
          e[3] +
          (e[7] ? ' 的坐骑　−' : '　−') +
          (e[7] || e[4])
        : '实线为近 4 秒轨迹，虚线指向命令目标'
  }
  function draw(b, t = b.tick, follow = -1) {
    if ($('#review').hidden || document.body.classList.contains('clean')) return
    const ctx = $('#routes').getContext('2d')
    if (ctx.canvas.width !== innerWidth || ctx.canvas.height !== innerHeight) {
      ctx.canvas.width = innerWidth
      ctx.canvas.height = innerHeight
    }
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    // At a tight tracking distance the ground overlays project across bodies.
    // Use one small identifier instead. The full manoeuvre diagram returns as
    // soon as the camera pulls back, or the viewer switches to a free camera.
    const rider = b.units[follow]
    if (canTrack(rider) && String(follow) === tracked) {
      const f = renderFraction(rider, b, t)
      const x = rider.x + (1 - f) * ((rider.px ?? rider.x) - rider.x)
      const z = rider.z + (1 - f) * ((rider.pz ?? rider.z) - rider.z)
      const pos = new Vector3(x, ground(x, z) + 1.5, z)
      if (camera.position.distanceTo(pos) < 12) {
        if (!rider.hp) return
        const air = departure(b, rider, t, 0)
        if (air) {
          const c = rider.sign * Math.cos(rider.a),
            s = rider.sign * Math.sin(rider.a)
          pos.x += c * air.tx - s * air.tz
          pos.z += s * air.tx + c * air.tz
          pos.y = ground(x, z) + air.y + 1.24
        } else pos.y += rider.k === 2 || rider.fall ? 0.64 : 1.36
        pos.project(camera)
        if (pos.z <= 0 || pos.z >= 1) return
        const px = Math.round(((pos.x + 1) * innerWidth) / 2)
        const py = Math.round(((1 - pos.y) * innerHeight) / 2)
        if (py < (innerHeight < 620 ? 86 : 136)) return
        ctx.save()
        ctx.translate(px, py)
        ctx.globalAlpha = 0.95
        ctx.setLineDash([])
        ctx.lineWidth = 1
        ctx.fillStyle = '#0c171cf2'
        ctx.strokeStyle = '#efd194'
        ctx.beginPath()
        ctx.roundRect(-20, -27, 40, 20, 3)
        ctx.fill()
        ctx.stroke()
        ctx.textAlign = 'center'
        ctx.font = 'bold 12px Arial'
        ctx.fillStyle = '#ffe1a6'
        ctx.fillText('#' + follow, 0, -13)
        ctx.beginPath()
        ctx.moveTo(-5, -7)
        ctx.lineTo(0, 0)
        ctx.lineTo(5, -7)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
        return
      }
    }
    function project(x, z) {
      let p = new Vector3(x, ground(x, z) + 0.28, z).project(camera)
      return p.z < 1 && p.z > 0 ? [((p.x + 1) * innerWidth) / 2, ((1 - p.y) * innerHeight) / 2] : null
    }
    const archer = b.units[$('#member').value]
    if (archer?.hp && !down(archer) && selected === archer.team + '-' + column(archer)) {
      for (const r of [radius, ...([2, 4].includes(archer.k) ? [stats[archer.k][2]] : [])]) {
        ctx.save()
        ctx.strokeStyle = r === radius ? '#ffdb83' : color[archer.team]
        ctx.lineWidth = 2
        ctx.globalAlpha = 0.9
        ctx.setLineDash(r === radius ? [] : [8, 4])
        ctx.beginPath()
        let pen = false
        for (let i = 0; i <= 128; i++) {
          const angle = (i * Math.PI) / 64,
            p = project(archer.x + r * Math.cos(angle), archer.z + r * Math.sin(angle))
          if (p) pen ? ctx.lineTo(...p) : ctx.moveTo(...p)
          pen = !!p
        }
        ctx.stroke()
        ctx.restore()
      }
    }
    for (let g of b.groups.flat()) {
      if (
        selected &&
        b.groups.flat().some((h) => selected === h.team + '-' + h.id) &&
        selected !== g.team + '-' + g.id
      )
        continue
      let a = project(g.cx, g.cz),
        end = project(g.x, g.z)
      if (!a) continue
      ctx.strokeStyle = ctx.fillStyle = color[g.team]
      ctx.lineWidth = 2
      ctx.globalAlpha = 0.85
      ctx.setLineDash([])
      ctx.beginPath()
      for (let d of b.decisions.slice(-9)) {
        let old = d.groups.find((h) => h.team === g.team && h.id === g.id)
        if (!old) {
          ctx.beginPath()
          continue
        }
        let p = project(old.cx, old.cz)
        if (p) ctx.lineTo(...p)
      }
      ctx.stroke()
      if (end) {
        ctx.beginPath()
        ctx.setLineDash([5, 5])
        ctx.moveTo(...a)
        ctx.lineTo(...end)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(...end, 3, 0, 7)
        ctx.fill()
      }
      ctx.setLineDash([])
      ctx.beginPath()
      ctx.arc(...a, 11, 0, 7)
      ctx.fill()
      ctx.fillStyle = '#10151a'
      ctx.font = 'bold 13px Arial'
      ctx.textAlign = 'center'
      ctx.fillText(formationLabel(g), a[0], a[1] + 4, 20)
      if (selected)
        for (let id of g.ids) {
          let u = b.units[id],
            p = project(u.x, u.z)
          if (p && u.hp) {
            ctx.beginPath()
            ctx.arc(...p, 6, 0, 7)
            ctx.stroke()
            if (id === +$('#member').value) {
              ctx.fillStyle = '#ffe1a6'
              ctx.fill()
            }
          }
        }
    }
  }
  return {
    refresh,
    draw,
    selectMember(u) {
      if (!u?.cmd || (!u.hp && !u.dead)) return
      selected = u.team + '-' + column(u)
      picked = String(u.id)
      tracked = canTrack(u) ? picked : null
    },
    reset() {
      tracked = null
      picked = null
      cached = -1
      selected = null
    },
  }
}
