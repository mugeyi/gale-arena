import { limits, sizeError } from './plan-limits.js'
// UI owned by the viewer. Use the cup validator, not a second policy language.
import { names, inspectPlan, parsePlan, builtin } from './arena.js'
import { peel } from './wheel-plan.js'
import { kitPlan, captions } from './riding-display.js'
import { subjects, prepareComparison, camps, samples, sampleInput } from './compare-setup.js'

const sideNames = (camp) => [camps[camp] + ' A', camps[camp] + ' B', camps[1 - camp] + ' · 固定对手']
const roles = { lance: '枪骑', bow: '弓手', rider: '弓骑' }
const element = (tag, text = '') => {
  const el = document.createElement(tag)
  el.textContent = text
  return el
}
const sample = (e) => ({
  seed: e.seed,
  field: e.field,
  slopes: e.slopes,
  entries: [builtin[1], builtin[1], builtin[e.j ?? 4]],
  prefs: [{}, { lance: 'preferPrimary' }],
})
export function comparisonPanel(panel, launch) {
  const form = panel.querySelector('form')
  const note = form.querySelector('#status')
  const submit = form.querySelector('[type=submit]')
  const { seed, roster, slopes } = form.elements
  for (const key of Object.keys(names)) roster.add(new Option(names[key], key))
  const library = [...builtin, peel('slant')]
  let titles = sideNames(0),
    camp = 0
  let revision = 0,
    busy = false,
    defaultSetup,
    serial = 0
  function setBusy(value) {
    busy = value
    for (const el of form.elements) if (el !== submit) el.disabled = value
    submit.disabled = value
  }
  function show(message, warning = false) {
    note.dataset.error = String(warning)
    note.textContent = message
  }
  const slots = [...form.querySelectorAll('[data-side]')].map((box, index) => {
    const title = element('h3')
    const row = element('div')
    row.className = 'pick'
    const select = element('select')
    select.name = 'side' + index
    for (const plan of library) select.add(new Option(plan.name, select.length))
    const file = element('input')
    file.type = 'file'
    file.accept = '.json,application/json'
    file.hidden = true
    file.id = 'planFile' + index
    const read = element('button', '导入')
    read.type = 'button'
    read.onclick = () => file.click()
    file.onchange = async () => {
      const f = file.files[0]
      if (!f || busy) return
      revision++
      setBusy(true)
      file.value = ''
      try {
        if (f.size > limits.bytes) throw Error(sizeError)
        let plan
        try {
          plan = parsePlan(await f.arrayBuffer())
        } catch (error) {
          if(error.message===sizeError)throw error
          throw Error('无法读取 UTF-8 JSON 文件')
        }
        await inspectPlan(plan)
        select.value = String(register(plan))
        select.removeAttribute('aria-invalid')
        // On file import the supplied plan is always used as-is.
        for (const s of Object.values(prefs)) s.value = ''
        await preview()
      } catch (e) {
        submit.disabled = true
        revision++
        select.selectedIndex = -1
        select.setAttribute('aria-invalid', 'true')
        cost.textContent = '等待选择'
        cost.title = ''
        show(titles[index] + ' · ' + e.message + '。请重选或重新导入。', true)
      } finally {
        const cancel = submit.disabled
        setBusy(false)
        submit.disabled = cancel
      }
    }
    row.append(select, read, file)
    const cost = element('small')
    cost.className = 'cost'
    box.append(title, row)
    const prefs = {}
    if (index < 2)
      for (const role of subjects) {
        const label = element('label', roles[role])
        const select = element('select')
        select.name = role + index
        select.add(new Option('听从策略', ''))
        for (const [key, value] of Object.entries(captions[role])) select.add(new Option(value, key))
        prefs[role] = select
        label.append(select)
        box.append(label)
      }
    select.onchange = () => {
      select.removeAttribute('aria-invalid')
      for (const s of Object.values(prefs)) s.value = ''
    }
    box.append(cost)
    function rename() {
      const titleText = titles[index]
      title.textContent = titleText
      select.setAttribute('aria-label', titleText + '策略')
      file.setAttribute('aria-label', '导入' + titleText)
      read.setAttribute('aria-label', '导入' + titleText + '策略')
      for (const [role, sel] of Object.entries(prefs))
        sel.setAttribute('aria-label', titleText + roles[role] + '换装偏好')
    }
    return { select, cost, prefs, rename }
  })
  function register(plan) {
    const match = library.findIndex((p) => JSON.stringify(p) === JSON.stringify(plan))
    if (match !== -1) return match
    const id = library.push(plan) - 1
    serial++
    for (const s of slots) s.select.add(new Option(plan.name + ' · 文件 ' + serial, id))
    return id
  }
  function input() {
    for (const [i, slot] of slots.entries())
      if (slot.select.selectedIndex < 0) throw Error('请为' + titles[i] + '重新选择策略')
    return {
      camp,
      seed: seed.valueAsNumber,
      field: roster.value,
      slopes: slopes.value === '1',
      entries: slots.map(({ select }) => library[Number(select.value)]),
      prefs: slots
        .slice(0, 2)
        .map((s) =>
          Object.fromEntries(subjects.filter((k) => s.prefs[k].value).map((k) => [k, s.prefs[k].value])),
        ),
    }
  }
  function populate(d) {
    camp = d.camp ?? 0
    titles = sideNames(camp)
    for (const s of slots) s.rename()
    form.dataset.camp = camp
    seed.value = d.seed
    roster.value = d.field
    slopes.value = String(+d.slopes)
    for (const [i, box] of slots.entries()) {
      box.select.value = String(register(d.entries[i]))
      box.select.removeAttribute('aria-invalid')
      if (i < 2) for (const role of subjects) box.prefs[role].value = d.prefs[i][role] ?? ''
    }
    preview()
  }
  async function preview() {
    const turn = ++revision
    submit.disabled = true
    try {
      const d = input()
      const infos = await Promise.all(d.entries.map((p, i) => inspectPlan(kitPlan(p, d.prefs[i]))))
      if (revision !== turn) return
      for (const [i, info] of infos.entries()) {
        slots[i].cost.textContent =
          '成本 ' + info.cost + ' / ' + info.budget + '　·　' + info.id.slice(0, 8)
        slots[i].cost.title = '实际策略　' + info.name + '　' + info.id
      }
      const same = infos[0].id === infos[1].id
      show(
        same
          ? 'A 与 B 的有效规则相同，可核对重复开局。'
          : d.entries[0] === d.entries[1]
            ? 'A 和 B 使用同一份策略，只调整换装偏好。'
            : '两个版本独立复算。一次比较只解释这个开局。' +
              (infos[0].name === infos[1].name ? '同名策略请按编号区分。' : ''),
      )
      submit.disabled = false
    } catch (e) {
      if (revision === turn) show(e.message, true)
    }
  }
  form.addEventListener('change', (e) => {
    if (!busy && e.target.tagName === 'SELECT') preview()
  })
  form.querySelector('#copy').onclick = () => {
    slots[1].select.value = slots[0].select.value
    if (slots[0].select.selectedIndex >= 0) slots[1].select.removeAttribute('aria-invalid')
    for (const role of subjects) slots[1].prefs[role].value = slots[0].prefs[role].value
    preview()
  }
  const starter = form.querySelector('#resetSetup')
  for (const item of samples) starter.add(new Option(item.name, item.slug))
  starter.onchange = (e) => {
    e.stopPropagation()
    const input = sampleInput(starter.value) ?? defaultSetup
    starter.value = ''
    populate(input)
  }
  form.querySelector('.close').onclick = () => panel.close()
  panel.oncancel = (e) => {
    if (busy) e.preventDefault()
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (busy || submit.disabled) return
    const values = input()
    setBusy(true)
    try {
      const spec = await prepareComparison(values)
      panel.close()
      await launch(spec)
    } catch (e) {
      show(e.message, true)
    } finally {
      setBusy(false)
    }
  }
  return (current) => {
    if (busy || panel.open) return
    setBusy(false)
    defaultSetup = sample(
      current.custom ? { seed: 173, field: 'standard', slopes: false, j: 4 } : current,
    )
    populate(current.custom ? current.input : defaultSetup)
    panel.showModal()
    panel.scrollTop = 0
  }
}
