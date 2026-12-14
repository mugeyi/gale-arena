import { returns as riderReturns } from './returns.js'
import { labels } from './orders.js'
import { mountSummary } from './mount-summary.js'
import { stats, hz } from './sim.js'
import { archer, lanceRules } from './cavalry.js'
const newKit = () => ({
  draw: 0,
  sword: 0,
  bow: 0,
  lost: 0,
  hits: 0,
  damage: 0,
  resumed: 0,
  blocks: 0,
  open: 0,
  stowed: 0,
  changing: 0,
  first: null,
  firstCut: null,
  firstReturn: null,
  firstShot: null,
})
const bowKey = (u) => (u.k === 2 ? 'bow' : 'rider')

export function summary(b) {
  const alive = [0, 0],
    hp = b.units.map((u) => u.capacity ?? stats[u.k][0])
  const sides = [0, 1].map((team) => {
    const all = b.units.filter((u) => u.team === team)
    alive[team] = all.length
    return {
      alive: all.filter((u) => u.hp > 0).length,
      total: all.length,
      damage: 0,
      blocked: 0,
      ...(b.ruleset
        ? { kits: { blocks: 0, open: 0, sword: 0, lance: 0, lost: 0, hits: 0, damage: 0, first: null } }
        : {}),
      ...(b.mounts ? { mounts: mountSummary(b, team) } : {}),
      ...(b.ruleset > lanceRules ? { bows: { bow: newKit(), rider: newKit() } } : {}),
      tight: 0,
      ordinary: 0,
      ranged: [2, 4].map((k) => ({
        k,
        fired: 0,
        damage: 0,
        hits: 0,
        pending: b.arrows.filter((a) => b.units[a.id].team === team && b.units[a.id].k === k).length,
        first: null,
      })),
      lord: all.find((u) => u.k === 5).hp,
      sources: Array(6).fill(0),
      byRole: Array(6).fill(0),
    }
  })
  // Historical reports retain their original shape. A rider may be holding
  // something entirely different at full time, so replay equipment events.
  const current = b.ruleset > lanceRules
  const changing = new Set(),
    wielding = new Set(),
    returned = new Set()
  const moments = []
  const mark = (tick, text, unit) => moments.push({ tick, text, unit })
  let first = true,
    lead = 0,
    change = false
  for (const [tick, list] of Map.groupBy(b.events, (e) => e[0])) {
    for (const [, type, id, victim, amount, detail, penalty, horse] of list) {
      if (type === 'death') {
        alive[b.units[id].team]--
        continue
      }
      const actor = b.units[id]
      const useBow = current && type !== 'end' && archer(actor)
      const log = useBow ? sides[actor.team].bows[bowKey(actor)] : null
      if (log) {
        if (type === 'draw-sword' || type === 'draw-bow') {
          changing.add(id)
          wielding.delete(id)
          returned.delete(id)
          if (type === 'draw-sword') log.draw++
        } else if (type === 'sword-ready') {
          log.sword++
          log.first ??= { tick, id }
          changing.delete(id)
          wielding.add(id)
        } else if (type === 'bow-ready') {
          log.bow++
          log.firstReturn ??= { tick, id }
          changing.delete(id)
          returned.add(id)
        } else if (type === 'on-foot') {
          if (detail) wielding.add(id)
          else wielding.delete(id)
        } else if (type === 'kit-cancel') {
          log.lost++
          changing.delete(id)
        } else if (type === 'fire' && returned.delete(id)) {
          log.resumed++
          log.firstShot ??= { tick, id }
        }
      }
      if (type === 'fire') {
        const unit = b.units[id],
          volley = sides[unit.team].ranged.find((x) => x.k === unit.k)
        if (volley) {
          volley.fired++
          volley.first ??= { tick, id }
        }
        continue
      }
      if (b.ruleset && !useBow && ['sword-ready', 'lance-ready', 'kit-cancel'].includes(type)) {
        const kit = sides[b.units[id].team].kits
        kit[type === 'sword-ready' ? 'sword' : type === 'lance-ready' ? 'lance' : 'lost']++
        if (type === 'sword-ready') kit.first ??= { tick, id }
      }
      if (horse) {
        const s = sides[actor.team]
        if (type.startsWith('arrow')) {
          const volley = s.ranged.find((r) => r.k === actor.k)
          if (volley) volley.hits++
        }
        if (type.startsWith('cut')) {
          const entry = log ?? s.kits
          entry.hits++
          if (log) log.firstCut ??= { tick, id }
        }
        if (first) {
          mark(tick, '首次命中坐骑', victim)
          first = false
        }
        continue
      }
      if (!amount) continue
      const source = b.units[id],
        v = b.units[victim],
        s = sides[source.team],
        d = sides[v.team]
      const lost = Math.min(amount, hp[victim])
      hp[victim] -= lost
      const shieldSide = type.endsWith('-block') ? 'blocks' : 'open'
      const exposed = v.fall && tick > v.fall && (!v.up || tick < v.up)
      if (current && v.k === 4)
        d.bows.rider[
          exposed
            ? 'stowed'
            : changing.has(victim)
              ? 'changing'
              : wielding.has(victim)
                ? shieldSide
                : 'stowed'
        ]++
      else if (!exposed && (v.buckler || (b.mounts && v.k === 3))) d.kits[shieldSide]++
      if (type.startsWith('cut')) {
        const entry = log ?? s.kits
        entry.hits++
        entry.damage += lost
        if (log) log.firstCut ??= { tick, id }
      }
      if (source.k === 3 && type.startsWith('strike')) {
        s.ordinary++
        if (penalty) s.tight++
      }
      if (type.startsWith('arrow')) {
        const volley = s.ranged.find((x) => x.k === source.k)
        if (volley) {
          volley.hits++
          volley.damage += lost
        }
      }
      s.damage += lost
      s.byRole[source.k] += lost
      if (type.endsWith('-block')) d.blocked++
      if (first) {
        mark(tick, '首次命中', victim)
        first = false
      }
      if (v.k === 5) {
        if (!d.first) {
          mark(tick, (v.team ? '蓝' : '红') + '帅首次受击', victim)
          d.first = tick
        }
        d.sources[source.k] += lost
      }
    }
    const sign = Math.sign(alive[0] - alive[1])
    if (sign && lead && lead !== sign && !change) {
      mark(tick, (sign > 0 ? '赤旌' : '苍羽') + '反超存活人数', list.find((e) => e[1] === 'death')[2])
      change = true
    }
    if (sign) lead = sign
  }
  return { sides, moments }
}
export function debrief(el, b, jump, close, again) {
  const { sides, moments } = summary(b)
  const w = b.result.winner
  const title = ['两军战平', '赤旌获胜', '苍羽获胜'][w + 1]
  const reason = {
    both: '同一步双帅阵亡',
    timeout: '达到两分钟时限，双方主帅存活',
    commander: (w ? '赤旌' : '苍羽') + '主帅阵亡',
  }[b.result.reason]
  const last = new Set(
    b.events
      .filter((e) => e[0] === b.tick && e[4] && b.units[e[3]].k === 5)
      .map((e) => (b.units[e[2]].team ? '蓝' : '红') + labels[b.units[e[2]].k]),
  )
  const best = (arr) =>
    Math.max(...arr) ? labels[arr.indexOf(Math.max(...arr))] + ' ' + Math.max(...arr) : '—'
  const shieldTotal = (s) => s.kits.blocks + (s.bows?.rider.blocks ?? 0)
  const row = (title, fn) =>
    '<div class="comparison"><span>' +
    fn(sides[0]) +
    '</span><em>' +
    title +
    '</em><span>' +
    fn(sides[1]) +
    '</span></div>'
  el.hidden = false
  el.innerHTML =
    '<small>GALE PASS　 /　 战后统计</small><h2>' +
    title +
    '</h2><p>' +
    reason +
    '　·　' +
    (b.tick / hz).toFixed(2) +
    ' 秒' +
    (last.size ? '<br>末步命中主帅 · ' + [...last].join('、') : '') +
    '</p>' +
    '<div class="comparison names"><strong></strong><em>双方策略</em><strong></strong></div>' +
    row('存活人数', (s) => s.alive + ' / ' + s.total) +
    row('主帅生命', (s) => s.lord) +
    row(b.mounts ? '对人有效伤害' : '有效伤害', (s) => s.damage) +
    row('伤害最高', (s) => best(s.byRole)) +
    (b.tight && sides.some((s) => s.ordinary)
      ? row('枪骑受限 / 普通命中', (s) => s.tight + ' / ' + s.ordinary)
      : '') +
    row(b.ruleset ? '大盾 / 小盾格挡' : '盾牌格挡', (s) =>
      b.ruleset ? s.blocked - shieldTotal(s) + ' / ' + shieldTotal(s) : s.blocked + ' 次',
    ) +
    row('主帅主要受伤来源', (s) => best(s.sources)) +
    '<div class="turns"><small>关键时刻　 /　 点击回看</small></div><div class="endButtons"><button id="stay">查看战场</button><button id="replay">复盘</button><button class="primary">再战一局</button></div>'
  if (b.mounts) {
    const panel = document.createElement('details')
    panel.className = 'returns mountDebrief'
    const line = (label, fn) => row(label, (s) => fn(s.mounts))
    const when = (x) =>
      x
        ? '<button type="button" data-id="' +
          x.id +
          '" data-time="' +
          x.tick +
          '">' +
          (x.tick / hz).toFixed(2) +
          ' s</button>'
        : '—'
    panel.innerHTML =
      '<summary><span>' +
      sides[0].mounts.fallen +
      '</span>失马生还 · 转入步战 ▾<span>' +
      sides[1].mounts.fallen +
      '</span></summary>' +
      line('仍骑乘 / 最初', (m) => m.riding + ' / ' + m.total) +
      line('马倒地 / 无主离场', (m) => m.lost + ' / ' + m.loose) +
      line('人马同一步阵亡', (m) => m.joint) +
      line('对马有效伤害', (m) => m.horseDamage) +
      line('已起身 / 仍在起身', (m) => m.recovered + ' / ' + m.stillDown) +
      line('起身前阵亡', (m) => m.interrupted) +
      line('起身后参战 / 仍生还', (m) => m.fought + ' / ' + m.footAlive) +
      line('步战命中 / 步射次数', (m) => m.footActions - m.footFire + ' / ' + m.footFire) +
      line('步战换装完成', (m) => m.footSwaps) +
      line('首次失马生还', (m) => when(m.firstFall)) +
      line('首次起身', (m) => when(m.firstRise)) +
      line('首次步战命中或放箭', (m) => when(m.firstAction)) +
      line('主帅失马生还', (m) => when(m.captain)) +
      line('首次无主马退场', (m) => when(m.firstLoose)) +
      '<p>点击时间跟拍当事人。失马生还按失马当步统计。参战统计起身后近战命中或放箭的人数。人马伤害各按实际损失结算。</p>'
    for (const btn of panel.querySelectorAll('button'))
      btn.onclick = () => jump(+btn.dataset.time, +btn.dataset.id)
    el.querySelector('.turns').before(panel)
  }
  if (sides.some((s) => s.ranged.some((r) => r.fired))) {
    const panel = document.createElement('details')
    panel.className = 'volleys'
    panel.innerHTML =
      '<summary><span>' +
      sides[0].ranged.reduce((s, r) => s + r.damage, 0) +
      '</span>远射有效伤害 ▾<span>' +
      sides[1].ranged.reduce((s, r) => s + r.damage, 0) +
      '</span></summary><div class="rideRow"><span>兵种</span><span>首发</span><span>发射</span><span>命中</span><span>伤害</span></div>'
    for (const [team, s] of sides.entries())
      for (const r of s.ranged) {
        const row = document.createElement('div')
        row.className = 'rideRow'
        row.innerHTML =
          '<span class="team' +
          team +
          '">' +
          (team ? '蓝' : '红') +
          labels[r.k] +
          '</span>' +
          (r.first
            ? '<button type="button">' + (r.first.tick / hz).toFixed(2) + 's</button>'
            : '<span>—</span>') +
          '<span>' +
          r.fired +
          '</span><span>' +
          r.hits +
          '</span><span>' +
          r.damage +
          '</span>'
        if (r.first) row.querySelector('button').onclick = () => jump(r.first.tick, r.first.id)
        panel.append(row)
      }
    const note = document.createElement('p')
    note.textContent =
      (b.mounts ? '命中含坐骑，伤害只计人员。' : '') +
      '点击首发时间回看 · 终局仍在飞行 ' +
      sides.flatMap((s) => s.ranged).reduce((n, r) => n + r.pending, 0) +
      ' 箭'
    panel.append(note)
    el.querySelector('.turns').before(panel)
  }
  if (sides.some((s) => s.bows && (s.bows.bow.draw || s.bows.rider.draw))) {
    const detail = document.createElement('details')
    detail.className = 'returns bowDebrief'
    const total = (s) => s.bows.bow.damage + s.bows.rider.damage
    const when = (x) =>
      x
        ? '<button type="button" data-time="' +
          x.tick +
          '" data-id="' +
          x.id +
          '">' +
          (x.tick / hz).toFixed(2) +
          ' s</button>'
        : '—'
    detail.innerHTML =
      '<summary><span>' +
      total(sides[0]) +
      '</span>两类弓兵近战伤害 ▾<span>' +
      total(sides[1]) +
      '</span></summary>' +
      ['bow', 'rider']
        .map((key) => {
          const title = key === 'bow' ? '弓手 · 双手大剑' : '弓骑 · 剑盾'
          const pair = (label, fn) => row(label, (s) => fn(s.bows[key]))
          return (
            '<h4>' +
            title +
            '</h4>' +
            pair('换剑就绪 / 发起', (k) => k.sword + ' / ' + k.draw) +
            pair('近战命中 / 有效伤害', (k) => k.hits + ' / ' + k.damage) +
            pair('回弓 / 恢复射击', (k) => k.bow + ' / ' + k.resumed) +
            pair('换装中断', (k) => k.lost) +
            pair('首次换剑就绪', (k) => when(k.first)) +
            pair('首次近战命中', (k) => when(k.firstCut)) +
            pair('首次回弓后放箭', (k) => when(k.firstShot))
          )
        })
        .join('') +
      row('弓骑格挡 / 未覆盖', (s) => s.bows.rider.blocks + ' / ' + s.bows.rider.open) +
      row('收盾 / 交接时受击', (s) => s.bows.rider.stowed + ' / ' + s.bows.rider.changing) +
      '<p>点击时间跟拍。每次回弓后首次放箭计一次恢复。弓骑持弓或换装时小盾无效。</p>'
    for (const btn of detail.querySelectorAll('button'))
      btn.onclick = () => jump(+btn.dataset.time, +btn.dataset.id)
    el.querySelector('.turns').before(detail)
  }
  if (sides.some((s) => s.kits?.sword || s.kits?.lost)) {
    const detail = document.createElement('details')
    detail.className = 'returns loadouts'
    detail.innerHTML =
      '<summary><span>' +
      sides[0].kits.sword +
      '</span>枪骑换剑次数 ▾<span>' +
      sides[1].kits.sword +
      '</span></summary>' +
      row('回枪 / 换装中断', (s) => s.kits.lance + ' / ' + s.kits.lost) +
      row('挥剑命中 / 有效伤害', (s) => s.kits.hits + ' / ' + s.kits.damage) +
      row('小盾未覆盖', (s) => s.kits.open + ' 次') +
      row('首次换剑就绪', (s) =>
        s.kits.first
          ? '<button type="button" data-person="' +
            s.kits.first.id +
            '">' +
            (s.kits.first.tick / hz).toFixed(2) +
            ' s</button>'
          : '—',
      ) +
      '<p>小盾只覆盖持盾者正前方。点击时间回看，战术回放中可查看受阻、换剑与回枪原因。</p>'
    for (const btn of detail.querySelectorAll('button')) {
      const entry = sides[b.units[+btn.dataset.person].team].kits.first
      btn.onclick = () => jump(entry.tick, entry.id)
    }
    el.querySelector('.turns').before(detail)
  }
  const rides = riderReturns(b)
  if (rides.length) {
    const detail = document.createElement('details')
    detail.className = 'returns'
    const side = (team) => {
      const own = rides.filter((r) => r.team === team)
      return own.filter((r) => r.first).length + ' / ' + own.length
    }
    detail.innerHTML =
      '<summary><span>' +
      side(0) +
      '</span>枪骑回援命中 / 撤出 ▾<span>' +
      side(1) +
      '</span></summary>' +
      '<p>撤出后 15 秒内，重新接敌后的有效伤害。点击时间回看。</p>' +
      '<div class="rideRow"><span>枪骑</span><span>撤出</span><span>首击</span><span>冲击</span><span>伤害</span></div>'
    for (const r of rides) {
      const row = document.createElement('div')
      row.className = 'rideRow'
      const link = (t) => '<button type="button">' + (t / hz).toFixed(2) + 's</button>'
      const missing =
        b.units[r.id].dead && b.units[r.id].dead <= r.end
          ? '阵亡'
          : r.end < r.start + 15 * hz - 1
            ? '中止'
            : '未命中'
      row.innerHTML =
        '<span class="team' +
        r.team +
        '">' +
        (r.team ? '蓝' : '红') +
        ' #' +
        r.id +
        '</span>' +
        link(r.start) +
        (r.first ? link(r.first) : '<span>' + missing + '</span>') +
        '<span>' +
        r.charges +
        '</span><span>' +
        r.damage +
        '</span>'
      row
        .querySelectorAll('button')
        .forEach((btn, i) => (btn.onclick = () => jump(i ? r.first : r.start, r.id)))
      detail.append(row)
    }
    el.querySelector('.turns').before(detail)
  }
  el.scrollTop = 0
  el.querySelectorAll('strong').forEach((s, i) => (s.textContent = b.plans[i].name))
  for (const m of moments) {
    const btn = document.createElement('button')
    btn.textContent = '▷　' + (m.tick / hz).toFixed(2) + 's　' + m.text
    btn.onclick = () => jump(Math.max(0, m.tick - 30), m.unit)
    el.querySelector('.turns').append(btn)
  }
  el.querySelector('#replay').onclick = () => jump(Math.max(0, b.tick - 100))
  el.querySelector('#stay').onclick = close
  el.querySelector('.primary').onclick = again
}
