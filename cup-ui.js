import { builtin, format, api, rules, names, parsePlan, inspectPlan, standings } from './arena.js'
import { labels } from './orders.js'
const $ = (id) => document.getElementById(id)
function el(tag, text) {
  const e = document.createElement(tag)
  if (text != null) e.textContent = text
  return e
}
function table(id, heads) {
  const t = el('table'),
    h = t.createTHead().insertRow(),
    body = t.createTBody()
  heads.forEach((x) => h.append(el('th', x)))
  $(id).replaceChildren(t)
  return (cells) => {
    const row = body.insertRow()
    for (const v of cells) row.insertCell().textContent = v
    return row
  }
}
function choice(id, text, v, on) {
  const label = el('label'),
    input = el('input')
  input.type = 'checkbox'
  input.checked = on
  input.value = v
  label.append(input, document.createTextNode(text))
  $(id).append(label)
  return label
}
const checked = (id) => Array.from($(id).querySelectorAll(':checked'), (x) => x.value)
const entries = [...builtin]
function setup() {
  const seeds = $('seeds')
    .value.trim()
    .split(/[,，\s]+/)
    .map((s) => (/^\d+$/.test(s) ? Number(s) : NaN))
  return {
    format,
    api,
    rules,
    entries: checked('entrants').map((i) => entries[i]),
    fields: checked('fields'),
    slopes: $('slopeCup').checked,
    seeds,
  }
}
function estimate() {
  const spec = setup(),
    n = spec.entries.length
  $('estimate').textContent = n + ' 队 · ' + n * (n - 1) * spec.fields.length * spec.seeds.length + ' 场'
}
function message(text, error = false) {
  $('notice').textContent = text
  $('notice').dataset.error = String(error)
}
function add(p, info, on) {
  const index = entries.indexOf(p)
  const label = choice('entrants', p.name, index, on)
  label.title = '指令 ' + info.cost + ' / ' + info.budget + ' · ' + info.id.slice(0, 12)
}
let worker, cup
export function competition(pause, review) {
  const modal = $('cup')
  $('arena').onclick = () => {
    pause()
    modal.showModal()
  }
  $('exitCup').onclick = () => modal.close()
  for (const [i, p] of builtin.entries()) {
    const label = choice('entrants', p.name, i, i < 2)
    inspectPlan(p).then(
      (info) => (label.title = '指令 ' + info.cost + ' / ' + info.budget + ' · ' + info.id.slice(0, 12)),
    )
  }
  for (const [k, v] of Object.entries(names)) choice('fields', v, k, k === 'standard')
  $('setup').oninput = estimate
  estimate()
  $('addPlans').onclick = () => $('planFiles').click()
  $('loadCup').onclick = () => $('cupFile').click()
  $('planFiles').onchange = async (e) => {
    const files = Array.from(e.target.files)
    e.target.value = ''
    if (!files.length) return
    $('setup').disabled = true
    try {
      const imported = []
      for (const f of files) {
        try {
          if (f.size > 32768) throw Error('超过 32 KB')
          const p = parsePlan(await f.arrayBuffer()),
            info = await inspectPlan(p)
          imported.push({ p, info })
        } catch (err) {
          throw Error(f.name + ' · ' + err.message)
        }
      }
      for (const { p, info } of imported) {
        const id = entries.findIndex((x) => JSON.stringify(x) === JSON.stringify(p))
        if (id >= 0) $('entrants').querySelectorAll('input')[id].checked = true
        else {
          entries.push(p)
          add(p, info, true)
        }
      }
      estimate()
      message(imported.map(({ info: i }) => i.name + ' · ' + i.cost + '/' + i.budget).join('　'))
    } catch (err) {
      message(err.message, true)
    } finally {
      $('setup').disabled = false
    }
  }
  function stop() {
    worker?.terminate()
    worker = null
    $('setup').disabled = false
    $('progress').hidden = $('stopCup').hidden = true
    $('matches').inert = false
  }
  $('stopCup').onclick = () => {
    stop()
    message('已停止，本次未计分')
  }
  function start(request) {
    if (worker) return
    $('setup').disabled = true
    $('matches').inert = true
    $('progress').hidden = $('stopCup').hidden = false
    $('progress').removeAttribute('value')
    message(request.input ? '正在校验赛事并计算双方对局…' : '正在复算战报…')
    const w = (worker = new Worker('./cup-worker.js', { type: 'module' }))
    w.onerror = (e) => {
      if (worker === w) {
        stop()
        message(e.message, true)
      }
    }
    w.onmessage = ({ data }) => {
      if (worker !== w) return
      if (data.n) {
        $('progress').max = data.total
        $('progress').value = data.n
        message('换边核对通过　' + data.n + ' / ' + data.total + ' 组')
        return
      }
      stop()
      if (data.error) return message(data.error, true)
      if (data.archive) {
        try {
          review(data.archive, request.jump, request.rider)
          modal.close()
          message('已载入第 ' + (request.index + 1) + ' 组战报')
        } catch (err) {
          message(err.message, true)
        }
        return
      }
      cup = data.cup
      $('saveCup').disabled = false
      $('emptyCup').hidden = true
      $('scores').hidden = false
      message('全部换边核对通过 · 每组胜 3 分，平 1 分，负 0 分，同分并列')
      const { spec, rows } = cup
      if (request.input.spec) {
        const all = [
          ...spec.entries,
          ...entries.filter((p) => !spec.entries.some((v) => JSON.stringify(v) === JSON.stringify(p))),
        ]
        entries.splice(0, entries.length, ...all)
        $('entrants').replaceChildren()
        entries.forEach((p, i) => {
          if (i < cup.players.length) add(p, cup.players[i], true)
          else {
            const label = choice('entrants', p.name, i, false)
            inspectPlan(p).then(
              (v) => (label.title = '指令 ' + v.cost + ' / ' + v.budget + ' · ' + v.id.slice(0, 12)),
            )
          }
        })
        for (const el of $('fields').querySelectorAll('input'))
          el.checked = spec.fields.includes(el.value)
        $('slopeCup').checked = spec.slopes
        $('seeds').value = spec.seeds.join(',')
        estimate()
      }
      $('context').textContent =
        (spec.rules === rules
          ? 'M4.3 · 当前规则　'
          : spec.rules === 'gale-m4/2'
            ? 'M4.2 · 历史规则　'
            : spec.rules === 'gale-m4/1'
              ? 'M4.1 · 历史规则　'
              : 'M1 · 历史规则　') +
        rows.length * 2 +
        ' 场 / ' +
        rows.length +
        ' 组 · ' +
        (spec.slopes ? '坡地' : '标准') +
        ' · 种子 ' +
        spec.seeds.join('、')
      $('fieldFilter').replaceChildren(
        new Option('所有编制', ''),
        ...spec.fields.map((f) => new Option(names[f], f)),
      )
      $('who').replaceChildren(...cup.players.map((p, i) => new Option(p.name, i)))
      $('who').value = cup.table[0].i
      $('outcome').value = 'all'
      opponents()
    }
    w.postMessage(request)
  }
  $('startCup').onclick = () => start({ input: setup() })
  $('cupFile').onchange = async (e) => {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    $('setup').disabled = true
    try {
      if (f.size > 16777216) throw Error('赛事文件超过 16 MB')
      const input = JSON.parse(await f.text())
      if (!input?.spec) throw Error('请选择完整赛事成绩文件')
      start({ input })
    } catch (err) {
      $('setup').disabled = false
      message(err.message, true)
    }
  }
  $('saveCup').onclick = () => {
    const a = el('a')
    a.download = 'gale-cup-' + Date.now() + '.json'
    a.href = URL.createObjectURL(new Blob([JSON.stringify(cup)], { type: 'application/json' }))
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 3000)
  }
  function opponents() {
    $('against').replaceChildren(
      new Option('全部对手', ''),
      ...cup.players.flatMap((p, i) => (i === +$('who').value ? [] : [new Option(p.name, i)])),
    )
    draw()
  }
  $('who').onchange = opponents
  for (const id of ['against', 'fieldFilter', 'outcome']) $(id).onchange = draw
  function draw() {
    const { players, rows } = cup
    const field = $('fieldFilter').value,
      who = +$('who').value,
      against = $('against').value,
      outcome = $('outcome').value
    const pool = rows.filter((r) => !field || r.field === field)
    const rank = table('ranks', ['名次', '策略', '积分', '胜 / 平 / 负', '指令预算占用', '策略指纹'])
    for (const p of standings(players, pool)) {
      const row = rank([
        p.rank,
        p.name,
        p.points,
        [p.win, p.draw, p.loss].join(' / '),
        p.cost + ' / ' + p.budget,
        p.id.slice(0, 10),
      ])
      row.title = p.id
      row.classList.toggle('active', p.i === who)
      row.onclick = () => {
        $('who').value = p.i
        opponents()
      }
    }
    const matrix = table('matrix', ['行对列', ...players.map((p) => p.name)])
    const totals = new Map()
    for (const r of pool) {
      const key = r.i + '-' + r.j
      if (!totals.has(key)) totals.set(key, [0, 0, 0])
      totals.get(key)[r.winner + 1]++
    }
    players.forEach((p, i) => {
      const row = matrix([p.name])
      players.forEach((v, j) => {
        const cell = row.insertCell()
        if (i === j) {
          cell.textContent = '—'
          return
        }
        const [d, a, b] = totals.get(Math.min(i, j) + '-' + Math.max(i, j))
        const [w, l] = i < j ? [a, b] : [b, a]
        const btn = el('button', [w, d, l].join('/'))
        btn.title = p.name + ' 对 ' + v.name + ' · 胜 / 平 / 负'
        btn.className = w > l ? 'positive' : w < l ? 'negative' : ''
        btn.onclick = () => {
          $('who').value = i
          $('outcome').value = 'all'
          opponents()
          $('against').value = j
          draw()
          $('metrics').scrollIntoView({ block: 'nearest' })
        }
        cell.append(btn)
      })
    })
    const result = (r) => (r.winner < 0 ? 'draw' : [r.i, r.j][r.winner] === who ? 'win' : 'loss')
    const matches = pool.filter(
      (r) =>
        [r.i, r.j].includes(who) &&
        (!against || [r.i, r.j].includes(+against)) &&
        (outcome === 'all' || result(r) === outcome),
    )
    const s = standings(players, matches).find((p) => p.i === who)
    const metrics = $('metrics')
    metrics.replaceChildren(el('b', s.name + '　' + s.win + ' 胜 ' + s.draw + ' 平 ' + s.loss + ' 负'))
    if (!matches.length) {
      $('matches').textContent = '无符合条件的对局'
      return
    }
    const peak = Math.max(...s.sources)
    metrics.append(
      document.createTextNode(
        '　场均冲击 ' +
          (s.charges / matches.length).toFixed(1) +
          '　箭命中 / 发射 ' +
          s.hits +
          ' / ' +
          s.shots,
      ),
    )
    if (s.mounts) {
      const m = s.mounts
      const line = el(
        'section',
        '失马生还 ' +
          m.fallen +
          ' 人次　起身 ' +
          m.recovered +
          '　再参战 ' +
          m.fought +
          '　起身前阵亡 ' +
          m.interrupted +
          '　对马有效伤害 ' +
          m.horseDamage +
          '　',
      )
      line.id = 'cupHorses'
      for (const [key, text] of [
        ['firstFall', '失马'],
        ['firstAction', '步战'],
        ['captain', '主帅失马'],
      ]) {
        const sample = matches.find((r) => r.sides[+(r.i !== who)].mounts[key])
        if (!sample) continue
        const index = rows.indexOf(sample),
          swap = sample.i !== who
        const e = sample.sides[+swap].mounts[key]
        const btn = el('button', '回看' + text)
        btn.dataset.event = key
        btn.title = '第 ' + (index + 1) + ' 组，所选方执赤旌，跟随 #' + (e.id % 50)
        btn.onclick = () => start({ action: 'play', index, swap, cup, jump: e.tick, rider: e.id % 50 })
        line.append(btn)
      }
      metrics.append(line)
    }
    if (s.kits) {
      const k = s.kits
      const kit = el(
        'section',
        '枪骑换剑 ' +
          k.sword +
          ' 次　回枪 ' +
          k.lance +
          ' 次　换装中断 ' +
          k.lost +
          ' 次　挥剑伤害 ' +
          k.damage +
          '　小盾格挡 ' +
          k.blocks +
          ' 次　',
      )
      const sample = matches.find((r) => r.sides[r.i === who ? 0 : 1].kits.first)
      if (sample) {
        const index = rows.indexOf(sample)
        const swap = sample.i !== who
        const first = sample.sides[+swap].kits.first
        const btn = el('button', '回看第 ' + (index + 1) + ' 组换剑')
        btn.id = 'cupRide'
        btn.onclick = () =>
          start({ action: 'play', index, swap, cup, jump: first.tick, rider: first.id % 50 })
        kit.append(btn)
      }
      metrics.append(kit)
    }
    if (s.bows) {
      for (const [key, role] of [
        ['bow', '弓手'],
        ['rider', '弓骑'],
      ]) {
        const stats = s.bows[key]
        const line = el(
          'section',
          role +
            '换剑 ' +
            stats.sword +
            ' / ' +
            stats.draw +
            '　近战命中 ' +
            stats.hits +
            '　有效伤害 ' +
            stats.damage +
            '　回弓 ' +
            stats.bow +
            '　恢复射击 ' +
            stats.resumed +
            (key === 'rider' ? '　小盾格挡 ' + stats.blocks : '') +
            '　',
        )
        const sample = matches.find((r) => r.sides[r.i === who ? 0 : 1].bows[key].firstCut)
        if (sample) {
          const swap = sample.i !== who,
            index = rows.indexOf(sample)
          const first = sample.sides[+swap].bows[key].firstCut
          const btn = el('button', '回看' + role + '首击')
          btn.id = key === 'bow' ? 'cupBow' : 'cupRider'
          btn.onclick = () =>
            start({ action: 'play', index, swap, cup, jump: first.tick, rider: first.id % 50 })
          line.append(btn)
        }
        metrics.append(line)
      }
    }
    metrics.append(
      el(
        'section',
        '主帅受伤最多来自 ' +
          (peak ? labels.filter((_, i) => s.sources[i] === peak).join('、') + ' · ' + peak : '无') +
          '　各兵种场均有效伤害 ↓',
      ),
    )
    const bars = el('article')
    s.byRole.forEach((v, i) => {
      const col = el('section', labels[i] + ' ' + Math.round(v / matches.length)),
        m = el('meter')
      m.max = Math.max(1, ...s.byRole)
      m.value = v
      col.append(m)
      bars.append(col)
    })
    metrics.append(bars)
    const match = table('matches', ['组', '对手', '编制 / 种子', '结果', '原因', '时长', '回放 · 所选方'])
    for (const r of matches) {
      const id = rows.indexOf(r),
        enemy = r.i === who ? r.j : r.i
      const line = match([
        id + 1,
        players[enemy].name,
        names[r.field] + ' / ' + r.seed,
        { win: '胜', draw: '平', loss: '负' }[result(r)],
        { both: '双帅阵亡', timeout: '超时', commander: result(r) === 'win' ? '敌帅阵亡' : '己帅阵亡' }[
          r.reason
        ],
        (r.tick / 20).toFixed(2) + ' s',
      ])
      const cell = line.insertCell()
      for (const red of [true, false]) {
        const btn = el('button', red ? '赤旌' : '苍羽')
        btn.onclick = () => start({ action: 'play', index: id, swap: red !== (who === r.i), cup })
        cell.append(btn)
      }
      const selected = r.sides[+(who !== r.i)]
      const horse = selected.mounts?.firstFall
      if (horse) {
        const btn = el('button', '失马 ' + (horse.tick / 20).toFixed(2) + ' s')
        btn.title = '所选方执赤旌，首次失马生还 #' + (horse.id % 50)
        btn.onclick = () =>
          start({
            action: 'play',
            index: id,
            swap: who !== r.i,
            cup,
            jump: horse.tick,
            rider: horse.id % 50,
          })
        cell.append(btn)
      }
      const first = selected.first
      if (first !== null) {
        const btn = el('button', '帅受击 ' + (first / 20).toFixed(2) + ' s')
        btn.title = '所选策略执赤旌，定位主帅首次受击'
        btn.onclick = () => start({ action: 'play', index: id, swap: who !== r.i, cup, jump: first })
        cell.append(btn)
      }
    }
  }
}
