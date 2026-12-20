import { profile, sizeError } from './plan-limits.js'
import { diagnose } from './strategy/diagnose.js'
import { checkReportVersion } from './replay.js'
// All edits, including imported files, stay in a draft until the player applies
// them. No changes to the selected armies on a failed import, Escape or cancel.
import { labels, plans, presets } from './orders.js'
import { names, inspectPlan } from './arena.js'
import { kitPlan, captions } from './riding-display.js'

const teams = ['赤旌', '苍羽']
const gear = { lance: '枪骑', bow: '弓手', rider: '弓骑' }
const teamKeys = [0, 1]
const getKit = (role, i) => '#kit' + (role === 'lance' ? '' : role) + i
const note = (text) => {
  const el = document.createElement('span')
  el.textContent = text
  return el
}
function displayBill(panel, team, info) {
  const titles = {
    score: '选敌',
    claims: '目标分配',
    member: '编组筛选',
    assign: '编组写入',
    targetLimit: '目标人数',
    cols: '列数',
    gap: '间距',
    range: '距离',
    leash: '离位',
    ignore: '忽略',
    priority: '优先级',
    quota: '名额',
    if: '条件',
    face: '朝向',
    'at[0]': '横坐标',
    'at[1]': '纵坐标',
  }
  const label = (path) =>
    path
      .replace(/^rules\[(\d+)\]/, (_, n) => '规则 ' + (+n + 1))
      .replace(
        /^planner\.(team|unit)\[(\d+)\]/,
        (_, k, n) => (k === 'team' ? '全军程序 ' : '单兵程序 ') + (+n + 1),
      )
      .replace(/^unitProgram\[(\d+)\]\[1\]/, (_, n) => '单兵赋值 ' + (+n + 1))
      .replace(/^program\[(\d+)\]\[1\]/, (_, n) => '赋值 ' + (+n + 1))
      .replace(/\.(.+)$/, (_, key) => ' · ' + (titles[key] ?? key))
  const meter = document.createElement('meter')
  meter.setAttribute('aria-label', teams[team] + '计算预算')
  meter.max = info.budget
  meter.value = info.cost
  const fmt = (n) => n.toLocaleString('zh-CN')
  panel.replaceChildren(
    note(teams[team] + ' · ' + info.name + '　' + fmt(info.cost) + ' / ' + fmt(info.budget)),
    meter,
    note(
      info.planner
        ? info.rules + ' 条规则 · ' + info.memory.written.length + ' 格全军记忆'
        : info.rules +
            ' 条规则 · ' +
            info.assignments +
            ' 次赋值 · ' +
            info.memory.written.length +
            ' 格记忆',
    ),
  )
  if (info.tactical) {
    const n = info.unitMemory.written.length
    panel.append(
      note(
        info.planner
          ? '单兵 · ' + n + ' 格记忆 · ' + info.planner.unit.length + ' 个局部变量'
          : '单兵 · ' + info.unitAssignments + ' 次赋值 · ' + n + ' 格记忆',
      ),
    )
  }
  if (info.planner)
    panel.append(
      note(
        (info.planner.capacity ? '扩容算法 · ' : '算法 · ') +
          info.planner.cells +
          ' 格数组 · ' +
          (info.planner.dispatch ? '自主选令' : '顺序选令') +
          (info.planner.coordination
            ? ' · 协同表 ' + info.planner.coordination.length + ' 张'
            : ''),
      ),
    )
  const ranked = [
    ...info.items,
    { path: '盾列查询', cost: info.shared.wall },
    { path: '局部查询', cost: info.shared.survey },
    { path: '编组快照', cost: info.shared.signals },
  ]
    .filter((row) => row.cost)
    .sort((a, b) => b.cost - a.cost)
  for (const row of ranked.slice(0, 3)) panel.append(note(label(row.path) + '　' + fmt(row.cost)))
  for (const text of [
    info.shadowed.length ? '已被前序规则覆盖　' + info.shadowed.map(label).join('、') : '',
    info.unitMemory?.unwritten.length ? '单兵未赋值　' + info.unitMemory.unwritten.join('、') : '',
    info.memory.unwritten.length ? '未赋值　' + info.memory.unwritten.join('、') : '',
  ])
    if (text) {
      const warning = note(text)
      warning.className = 'warning'
      panel.append(warning)
    }
}

export function registerPlan(list, plan) {
  const text = JSON.stringify(plan)
  const existing = list.findIndex((other) => text === JSON.stringify(other))
  return existing < 0 ? list.push(plan) - 1 : existing
}

export function matchPanel(panel, start, apply, replay) {
  panel.replaceChildren(document.querySelector('#matchForm').content.cloneNode(true))
  const el = (s) => panel.querySelector(s)
  const form = el('.match')
  const draft = el('#draft')
  const seed = el('#seed'),
    preset = el('#preset'),
    slopes = el('#slopes')
  const submit = el('.primary'),
    err = el('#err')
  const file = el('#file'),
    fileTeam = el('#fileTeam'),
    caption = el('#pickedFile')
  const empty = caption.textContent
  const catalog = plans.slice()
  const picked = teamKeys.map((i) => el('#picked' + i))
  const inputs = [[], []]
  let saved,
    busy = false,
    rejected = false,
    revision = 0
  const active = () => form.isConnected && panel.open
  const say = (text, warning = false) => {
    err.textContent = text
    err.dataset.warning = String(warning)
    if (text)
      requestAnimationFrame(() => {
        if (active() && err.textContent === text) err.scrollIntoView({ block: 'nearest' })
      })
  }
  function controls() {
    draft.disabled = busy || !!saved
    fileTeam.disabled = el('#swapTeams').disabled = draft.disabled
    file.disabled = el('#browse').disabled = busy
    el('#discard').hidden = busy || (!rejected && !saved)
    submit.disabled = busy || rejected
    submit.textContent = busy ? '校验中…' : saved ? '复算战报' : '应用配置'
    el('.match-actions span').textContent = saved
      ? '按战报的编制和种子还原'
      : '应用后从第 0 步重新布阵'
  }
  function populate() {
    for (const s of picked) {
      while (s.length < catalog.length) {
        const i = s.length
        const plan = catalog[i]
        const label = catalog.slice(0, i).some((other) => other.name === plan.name)
          ? plan.name + ' · #' + i
          : plan.name
        s.add(new Option(label, i))
      }
    }
  }
  for (const [key, name] of Object.entries(names)) preset.add(new Option(name, key))
  slopes.value = String(+start.slopes)
  slopes.title = '坡地行军会使上坡速度最多降低 18%'
  seed.value = start.seed
  populate()
  for (const i of teamKeys) picked[i].value = String(start.indices[i])

  for (const [k] of presets.standard.entries()) {
    el('#forces').append(note(labels[k]))
    for (const i of teamKeys) {
      const input = document.createElement('input')
      Object.assign(input, { type: 'number', min: '0', max: '49', required: true, id: 'u' + i + k })
      input.setAttribute('aria-label', teams[i] + labels[k] + '人数')
      el('#forces').append(input)
      inputs[i].push(input)
    }
  }
  const panelGear = el('.kitPrefs')
  for (const [key, name] of Object.entries(gear)) {
    panelGear.append(note(name + '换装'))
    for (const i of teamKeys) {
      const s = document.createElement('select')
      s.id = getKit(key, i).slice(1)
      s.dataset.team = i
      s.setAttribute('aria-label', teams[i] + name + '换装')
      for (const [value, label] of Object.entries({ '': '听从策略', ...captions[key] }))
        s.add(new Option((i ? '蓝 · ' : '红 · ') + label, value))
      panelGear.append(s)
    }
  }
  const prefs = (i) => Object.fromEntries(Object.keys(gear).map((k) => [k, el(getKit(k, i)).value]))
  function setGear(i, overrides = {}) {
    for (const k of Object.keys(gear)) el(getKit(k, i)).value = overrides[k] ?? ''
  }
  function quantities() {
    return inputs.map((row) => row.map((n) => n.valueAsNumber))
  }
  function total() {
    const counts = quantities()
    const sizes = counts.map((ns) => ns.reduce((a, x) => a + x, 1))
    el('#sum').textContent =
      '含帅 ' + sizes.map((n) => (Number.isFinite(n) ? n : '—')).join(' / ') + ' 人'
    const ok = sizes.every((n) => Number.isInteger(n) && n <= 50)
    el('#sum').classList.toggle('excess', !ok)
    preset.value =
      Object.keys(presets).find((key) =>
        counts.every((ns) => ns.every((n, k) => presets[key][k] === n)),
      ) ?? ''
    return ok
  }
  const setNumbers = (i, ns) => inputs[i].forEach((n, k) => (n.value = ns[k]))
  const current = (i) => catalog[Number(picked[i].value)]
  const effective = (i) => kitPlan(current(i), prefs(i))
  async function identities() {
    const n = ++revision
    for (const i of teamKeys) {
      const out = el('#identity' + i)
      try {
        const info = await diagnose(effective(i))
        if (!info.accepted) throw Error(info.error)
        if (n !== revision || !active()) return
        displayBill(el('#bill' + i), i, info)
        out.textContent = info.id.slice(0, 8)
        out.title = info.name + '　成本 ' + info.cost + ' / ' + info.budget + '　' + info.id
      } catch (e) {
        if (n !== revision || !active()) return
        el('#bill' + i).textContent = e.message
        out.textContent = '检查策略'
        out.title = e.message
      }
    }
  }
  for (const i of teamKeys) {
    setNumbers(i, start.counts[i])
    setGear(i, start.prefs[i])
    picked[i].onchange = () => setGear(i)
  }
  function editing() {
    if (!rejected && !saved) say('')
  }
  form.oninput = (e) => {
    if (draft.contains(e.target)) editing()
    if (e.target.id.startsWith('u')) total()
  }
  draft.onchange = (e) => {
    if (e.target.tagName === 'SELECT') identities()
  }
  preset.onchange = () => {
    const roster = presets[preset.value]
    if (roster) for (const i of teamKeys) setNumbers(i, roster)
    total()
  }
  el('#copy').onclick = () => {
    setNumbers(
      1,
      inputs[0].map((input) => input.value),
    )
    total()
    editing()
  }
  el('#swapTeams').onclick = () => {
    const ns = inputs.map((row) => row.map((input) => input.value))
    const kit = teamKeys.map(prefs)
    const ids = picked.map((s) => s.value)
    for (const i of teamKeys) {
      setNumbers(i, ns[1 - i])
      setGear(i, kit[1 - i])
      picked[i].value = ids[1 - i]
    }
    total()
    identities()
    editing()
  }
  el('#cancel').onclick = () => panel.close()
  el('#browse').onclick = () => file.click()
  el('#discard').onclick = () => {
    rejected = false
    saved = null
    caption.textContent = empty
    caption.title = ''
    say('')
    controls()
  }
  function decline(message) {
    rejected = true
    saved = null
    say(message.replace(/。$/, '') + '。请重选文件或取消本次导入。', true)
  }
  file.onchange = async () => {
    const f = file.files[0]
    if (!f || busy) return
    const side = +fileTeam.value
    file.value = ''
    saved = null
    rejected = false
    busy = true
    controls()
    caption.textContent = f.name
    caption.title = f.name
    say('正在检查本地文件…')
    try {
      if (f.size > 16777216) throw Error('文件超过 16 MiB')
      const bytes = await f.arrayBuffer()
      if (!active()) return
      let data
      try {
        data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      } catch {
        throw Error('无法读取 UTF-8 JSON 文件')
      }
      if (data && Object.hasOwn(data, 'version') && Array.isArray(data.plans)) {
        checkReportVersion(data)
        saved = data
        say('已选 v' + data.version + ' 战报。复算时会核对模拟状态与事件。')
      } else {
        if (f.size > profile(data).bytes) throw Error(sizeError)
        const info = await inspectPlan(data)
        if (!active()) return
        const id = registerPlan(catalog, data)
        populate()
        picked[side].value = id
        setGear(side)
        identities()
        say(
          teams[side] +
            ' 已选「' +
            info.name +
            '」　成本 ' +
            info.cost +
            ' / ' +
            info.budget +
            '。可继续导入另一方。',
        )
      }
    } catch (e) {
      if (active()) decline(e.message)
    } finally {
      if (active()) {
        busy = false
        controls()
      }
    }
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (busy || rejected) return
    if (!saved && !total()) {
      say('每方含主帅最多 50 人。请减少常规兵力。', true)
      return
    }
    busy = true
    controls()
    try {
      if (saved) {
        say('正在复算战报…')
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        if (active()) replay(saved)
        return
      }
      const entries = teamKeys.map(current)
      const policies = teamKeys.map(prefs)
      for (const i of teamKeys) await inspectPlan(effective(i))
      if (active())
        apply({
          entries,
          prefs: policies,
          seed: seed.valueAsNumber,
          slopes: slopes.value === '1',
          counts: quantities(),
        })
    } catch (e) {
      if (!active()) return
      if (saved) decline(e.message)
      else say(e.message, true)
    } finally {
      if (active()) {
        busy = false
        controls()
      }
    }
  }
  total()
  controls()
  panel.showModal()
  panel.scrollTop = 0
  identities()
}
