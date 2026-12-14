import { world } from './world.js'
import { Vector3 } from 'three'
import { cases, playExample } from './wheel-cases.js'
import { createTrack, findMoments } from './wheel-tape.js'
import { speedPlot } from './wheel-chart.js'
import { screenRecording } from './wheel-frames.js'
import { stepView, seekView } from './view-motion.js'
import { archive } from './replay.js'
import { report, hz, stats } from './sim.js'
import { names } from './arena.js'
import { down } from './mounts.js'
import { changing } from './cavalry.js'
import { labels } from './orders.js'
import { comparisonPanel } from './compare-panel.js'
import { keepInTab, fromTab, camps, sampleInput, prepareComparison } from './compare-setup.js'
import {
  commandTag,
  compareTrack,
  verifySwap,
  diffMoments,
  firstDifference,
  gearTag,
  personTag,
} from './compare-track.js'

const $ = (q) => document.querySelector(q)
const text = (node, v) => {
  if (node.textContent !== v) node.textContent = v
}
const delay = () => new Promise((resolve) => requestAnimationFrame(resolve))
const seconds = (t) => (t / hz).toFixed(2)
const seek = $('#seek'),
  example = $('#example'),
  person = $('#person'),
  events = $('#events')
const plot = speedPlot($('#chart'), seek, $('#tip'))
const panel = $('#info')
const setup = $('#setup')
let customCase = null
const shots = []
let active,
  pair,
  moments,
  id,
  now = 0,
  playing = false,
  high = false,
  loading = true,
  mode = 'follow',
  dirty = true,
  previousTime
const redraw = () => {
  dirty = true
}
function save(name, obj) {
  const a = document.createElement('a')
  a.download = '长风隘-' + name + '.json'
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: 'application/json' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
function buildShot(node, i) {
  node.append($('#side').content.cloneNode(true))
  const get = (q) => node.querySelector(q)
  const view = world(get('canvas'))
  view.quality(high)
  const side = i ? 'B' : 'A'
  text(get('strong'), side)
  text(get('h2'), i ? '双翼·斜退' : '双翼奔袭')
  get('.save').onclick = () => save(side + '-' + active.seed + '-' + active.slug, archive(pair[i].b))
  view.controls.addEventListener('change', redraw)
  view.controls.addEventListener('start', () => {
    shots[i].manual = true
    shotButtons()
    redraw()
  })
  new ResizeObserver(redraw).observe(get('canvas'))
  return {
    view,
    canvas: get('canvas'),
    tag: get('.tag'),
    pin: { node: get('.pin'), point: new Vector3() },
    count: get('.count'),
    arm: get('.arm'),
    event: get('.event'),
    end: get('.end'),
    state: get('.state'),
    speed: get('.velocity b'),
  }
}
function shotButtons() {
  for (const name of ['follow', 'above', 'wide'])
    $('#' + name).setAttribute('aria-pressed', String(name === mode && !shots.some((s) => s.manual)))
}
function angle(shot, restart) {
  if (shot.manual) return
  const u = shot.b.units[id]
  const wide = mode === 'wide' || (!!u.dead && shot.b.tick - u.dead > 55)
  if (!restart && wide === shot.wide) return
  shot.wide = wide
  if (wide) shot.view.reset()
  else {
    shot.view.focus(u, shot.b.units)
    if (mode === 'above') shot.view.lens(2)
  }
}
function reframe(name) {
  mode = name
  for (const s of shots) {
    s.manual = false
    angle(s, true)
  }
  shotButtons()
  redraw()
}
function show(shot, index) {
  const b = shot.b
  const u = b.units[id],
    m = b.mounts[u.mount],
    r = pair[index].people.get(id)
  const t = b.tick
  const speed = r.pace[t]
  const activeOrder = (moments.areas ?? r.orders).some((w) => w.from <= t && t < w.to)
  const state = !u.hp ? '阵亡' : down(u) ? '起身中' : u.mounted ? '骑乘' : '步行'
  const cmd = !u.hp
    ? ''
    : down(u)
      ? ''
      : activeOrder
        ? ' · 斜退'
        : u.cmd?.mode === 'move'
          ? ' · 行军'
          : u.cmd?.mode === 'attack'
            ? ' · 接敌'
            : ' · 待命'
  text(
    shot.tag,
    active.custom ? personTag(u, true) + '　' + commandTag(u) : '枪骑 #' + id + '　' + state + cmd,
  )
  shot.tag.dataset.moving = String(activeOrder)
  const count = [0, 0]
  for (const v of b.units) if (v.hp) count[v.team]++
  text(shot.count, '赤旌 ' + count[0] + '　苍羽 ' + count[1])
  text(shot.speed, speed == null ? '—' : speed.toFixed(2))
  const arm = active.custom
    ? gearTag(u, t)
    : !u.hp
      ? '已阵亡'
      : down(u)
        ? '起身还需 ' + seconds(u.stand - t) + ' 秒'
        : changing(u)
          ? u.change.to
            ? '换剑中'
            : '回枪中'
          : u.kit
            ? '剑盾'
            : u.level === 11
              ? '持平'
              : '持枪'
  text(
    shot.arm,
    active.custom ? arm : arm + ' · 冲击 ' + r.charges.filter((tick) => tick <= t).length + ' 次',
  )
  const last = r.events.findLast((e) => e.at <= t)
  const life = '人 ' + u.hp + ' / ' + (u.capacity ?? stats[u.k][0])
  const horse = m ? '　　 马 ' + (m.loose ? '离场' : m.hp ? m.hp + ' / ' + m.capacity : '失马') : ''
  text(shot.state, life + horse)
  text(shot.event, last ? seconds(last.at) + ' s · ' + last.text : '尚无个人事件')
  shot.event.title = shot.event.textContent
  shot.end.hidden = !b.result
  if (b.result) {
    const { winner, reason } = b.result
    const outcome =
      winner < 0
        ? reason === 'both'
          ? '平局 · 双帅同亡'
          : '平局 · 超时'
        : winner
          ? '苍羽胜 · 赤帅阵亡'
          : '赤旌胜 · 苍帅阵亡'
    text(shot.end, outcome + '\n' + seconds(t) + ' 秒　终局')
  }
}
function render(restart = false) {
  dirty = false
  const target = Math.ceil(now - 1e-7)
  for (const [i, s] of shots.entries()) {
    const end = pair[i].b.tick,
      t = Math.min(end, target)
    const jump = !s.b || t < s.b.tick || t - s.b.tick > 12
    if (jump) s.b = seekView(pair[i].tape, t)
    else while (s.b.tick < t && !s.b.result) stepView(s.b, pair[i].tape.advanceFrame)
    angle(s, jump || restart)
    const pin = s.pin
    pin.id = id
    s.view.draw(s.b, Math.min(end, now), Math.max(0, Math.min(15, now - end)), pin)
    if (pin.drawn) {
      const p = pin.point.project(s.view.camera)
      pin.node.hidden = Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > 1
      pin.node.style.left = ((p.x + 1) * 50).toFixed(3) + '%'
      pin.node.style.top = ((1 - p.y) * 50).toFixed(3) + '%'
    } else pin.node.hidden = true
    if (s.infoTick !== t || restart) {
      show(s, i)
      s.infoTick = t
    }
  }
  seek.value = String(Math.min(target, moments.cutoff))
  seek.setAttribute('aria-valuetext', seconds(now) + ' 秒')
  text($('#clock'), seconds(now) + ' s')
  $('#prev').disabled = now <= 0
  $('#next').disabled = now >= moments.cutoff
  plot.draw(now)
}
function pause() {
  playing = false
  text($('#play'), now >= moments?.cutoff ? '重播' : '播放')
}
function go(t) {
  if (loading) return
  now = Math.max(0, Math.min(moments.cutoff, t))
  pause()
  render(true)
}
function toggle() {
  if (loading) return
  if (playing) {
    pause()
    return
  }
  if (now >= moments.cutoff) go(moments.beginning)
  previousTime = 0
  playing = true
  text($('#play'), '暂停')
}
function present(timestamp) {
  if (!loading) {
    if (playing) {
      const dt = previousTime ? Math.min(0.2, (timestamp - previousTime) / 1000) : 0
      now = Math.min(moments.cutoff, now + dt * hz * Number($('#speed').value))
      if (now >= moments.cutoff) pause()
      render()
    } else if (dirty) render()
  }
  previousTime = timestamp
  requestAnimationFrame(present)
}
function selectUnit(unit, reset) {
  id = unit
  person.value = String(id)
  moments = active.custom ? diffMoments(pair, id) : findMoments(pair, id)
  text(
    $('.legend .band'),
    active.custom ? (moments.areas.length ? '模式或换装不同' : '模式与换装相同') : '斜退指令生效',
  )
  events.replaceChildren(new Option('个人事件 · ' + moments.list.length, ''))
  for (const e of moments.list)
    events.add(new Option(seconds(e.at) + ' s　' + e.label + ' · ' + e.text, String(e.at)))
  const momentsBar = $('#moments')
  momentsBar.replaceChildren()
  for (const [caption, tick] of moments.entries) {
    const button = document.createElement('button')
    button.textContent = caption
    button.title = seconds(tick) + ' 秒'
    button.dataset.tick = tick
    button.onclick = () => go(tick)
    momentsBar.append(button)
  }
  for (const s of shots) {
    s.manual = false
    s.infoTick = -1
    s.b = null
  }
  plot.set(
    pair.map((q) => q.people.get(id)),
    moments.cutoff,
    moments.areas,
  )
  mode = 'follow'
  shotButtons()
  go(reset ? moments.beginning : Math.round(now))
}
function configurePresentation(entry) {
  const custom = !!entry.custom
  document.body.classList.toggle('custom', custom)
  text($('#edit'), custom ? '修改配置' : '自选对照')
  text($('h1'), custom ? '自选指令对照' : '骑兵指令对照')
  document.title = '长风隘 · ' + $('h1').textContent
  $('#customHelp').hidden = !custom
  $('#exampleHelp').hidden = custom
  $('#exampleNote').hidden = custom
  $('#exportA').hidden = !custom
  const flip = $('#flip')
  flip.hidden = !custom
  if (custom) {
    text(flip, camps[entry.camp] + ' ⇄ 换边')
    flip.dataset.camp = entry.camp
  }
  text($('#export'), custom ? '下载 B' : '下载策略')
  text($('#hint'), (custom ? '◆ 命中' : '◆ 冲击') + '　·　拖动曲线定位，左右键逐步')
  $('#telemetry').setAttribute('aria-label', custom ? '两场对局的成员实速' : '两场对局的骑手实速')
  const link = $('#try')
  link.hidden = custom && !keepInTab(entry)
  link.href = './#duo-' + entry.slug
  link.target = custom ? '_self' : '_blank'
  text(link, custom ? '试用 B' : '开局试用 ↗')
  for (const [i, name] of ['A', 'B'].entries()) {
    const sameName =
      custom &&
      entry.details[0].name === entry.details[1].name &&
      entry.details[0].id !== entry.details[1].id
    const title =
      pair[i].b.plans[entry.camp ?? 0].name + (sameName ? ' · ' + entry.details[i].id.slice(0, 8) : '')
    const key = $(i ? '.legend .right' : '.legend .left')
    const caption = shots[i].canvas.closest('article').querySelector('h2')
    text(caption, title)
    caption.title = title
    key.title = title
    text(key, name + '　' + title)
  }
  person.replaceChildren()
  person.setAttribute('aria-label', custom ? '选择' + camps[entry.camp] + '成员' : '选择赤旌枪骑兵')
  if (custom) {
    const best = firstDifference(pair)
    const team = pair[0].b.units.filter((u) => u.team === entry.camp)
    const groups = Map.groupBy(team, (u) => u.k)
    for (const [role, people] of groups) {
      const group = document.createElement('optgroup')
      group.label = labels[role] + '　' + people.length + ' 人'
      for (const u of people)
        group.append(new Option(personTag(u, true) + (u.id === best ? ' · 推荐' : ''), String(u.id)))
      person.append(group)
    }
    return best
  }
  for (const pid of pair[0].people.keys())
    person.add(new Option('枪骑 #' + pid + (pid === entry.id ? ' · 推荐' : ''), String(pid)))
  return entry.id
}
async function loadCase(entry, reverse = null) {
  loading = true
  $('main').inert = $('header').inert = true
  pause()
  const status = $('#loading')
  status.hidden = false
  active = entry
  if (entry.custom) {
    customCase = entry
    if (!example.querySelector('option[value=compare]')) example.add(new Option('自选对照', entry.slug))
  }
  example.value = entry.slug
  history.replaceState(null, '', '#' + entry.slug)
  const progress = $('progress')
  const announce = (msg) => text($('#loading p'), msg)
  try {
    progress.value = 0
    announce(reverse ? '正在换边复算两场对战' : '正在准备两场百人对战')
    await delay()
    await delay()
    if (!shots.length) {
      for (const [i, node] of [...document.querySelectorAll('article')].entries()) {
        shots.push(buildShot(node, i))
        progress.value = (i + 1) * 10
        await delay()
      }
    }
    // Generate reports from plain commands. Yield for progress paint but
    // advance exactly one 20 Hz step per call, independent of render rate.
    pair = [false, true].map((alternative) =>
      entry.custom
        ? compareTrack(playExample(entry, alternative), screenRecording, alternative, entry.camp)
        : createTrack(entry, alternative, screenRecording),
    )
    const roster = pair[0].b
    while (pair.some((track) => !track.b.result)) {
      const start = performance.now()
      do {
        for (const r of pair) r.advance()
      } while (performance.now() - start < 27 && pair.some((r) => !r.b.result))
      const latest = Math.max(...pair.map((r) => r.b.tick))
      progress.value = 20 + (70 * latest) / 2400
      announce('复算中　A ' + seconds(pair[0].b.tick) + ' s　·　B ' + seconds(pair[1].b.tick) + ' s')
      await delay()
    }
    const suggested = configurePresentation(entry)
    const feedback = $('#swapStatus')
    let result = ''
    if (reverse) {
      try {
        verifySwap(reverse.tracks, pair)
        result = '两场对称'
        text(feedback, '两场换边核对均通过。每场比较了两方终局和事件，以及待测方 50 名成员的逐步轨迹。')
      } catch (e) {
        result = '换边不符'
        text(feedback, '换边核对未通过。' + e.message + '。可分别导出战报检查。')
      }
    }
    feedback.hidden = !reverse
    $('#field').dataset.mirror = result
    text(
      $('#field'),
      (result ? result + '　·　' : '') +
        '对手 ' +
        roster.plans[1 - (entry.camp ?? 0)].name +
        '　·　' +
        names[entry.field] +
        (entry.slopes ? '　·　坡地' : '') +
        '　·　种子 ' +
        entry.seed,
    )
    $('#field').title = $('#field').textContent
    if (entry.custom) {
      text(
        $('#context'),
        camps[entry.camp] +
          '　A ' +
          entry.entries[0].name +
          '　B ' +
          entry.entries[1].name +
          '　·　' +
          $('#field').textContent +
          ($('#try').hidden ? '。存储不可用，当前配置仅保留到刷新，仍可下载策略和战报。' : ''),
      )
    }
    progress.value = 95
    announce('正在布置双侧镜头')
    loading = false
    $('main').inert = $('header').inert = false
    if (reverse) {
      const other = [...pair[0].people.keys()][reverse.position]
      selectUnit(other, false)
      if (reverse.mode !== 'follow') reframe(reverse.mode)
      $('#flip').focus({ preventScroll: true })
    } else selectUnit(suggested, true)
    status.hidden = true
    redraw()
  } catch (err) {
    loading = true
    console.error(err)
    progress.hidden = true
    announce('对照页启动失败。请确认浏览器已开启 WebGL 2 硬件加速。')
    const back = document.createElement('a')
    back.href = './'
    back.textContent = '返回战场'
    $('#loading div').append(back)
  }
}
for (const [index, entry] of cases.entries())
  example.add(new Option(String(index + 1).padStart(2, '0') + '　' + entry.name, entry.slug))
example.onchange = () => {
  if (!loading)
    loadCase(example.value === 'compare' ? customCase : cases.find((e) => e.slug === example.value))
}
person.onchange = () => selectUnit(Number(person.value), false)
events.onchange = () => {
  if (events.value !== '') go(Number(events.value))
  events.value = ''
}
$('#play').onclick = toggle
$('#prev').onclick = () => go(Math.ceil(now - 1e-6) - 1)
$('#next').onclick = () => go(Math.floor(now + 1e-6) + 1)
seek.oninput = () => go(+seek.value)
for (const name of ['follow', 'above', 'wide']) $('#' + name).onclick = () => reframe(name)
$('#quality').onclick = (e) => {
  high = !high
  for (const s of shots) s.view.quality(high)
  text(e.currentTarget, high ? '画质 · 精细' : '画质 · 流畅')
  e.currentTarget.setAttribute('aria-pressed', String(high))
  redraw()
}
$('#flip').onclick = () => {
  if (loading || !active.custom) return
  const camp = 1 - active.camp
  const position = [...pair[0].people.keys()].indexOf(id)
  // Only keep what the mirror check needs. The histories can be released.
  const tracks = pair.map(({ b, people }) => ({ b, people }))
  loadCase({ ...active, camp, input: { ...active.input, camp } }, { position, tracks, mode })
}
$('#exportA').onclick = () => save('策略-A-' + active.seed, pair[0].b.plans[active.camp])
$('#export').onclick = () =>
  save(active.custom ? '策略-B-' + active.seed : '双翼斜退', pair[1].b.plans[active.camp ?? 0])
const openSetup = comparisonPanel(setup, loadCase)
$('#edit').onclick = () => {
  if (loading) return
  pause()
  openSetup(active)
}
$('#help').onclick = () => {
  pause()
  panel.showModal()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
document.addEventListener('keydown', (e) => {
  if (
    loading ||
    setup.open ||
    panel.open ||
    e.target.tagName === 'SELECT' ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey
  )
    return
  if (e.code === 'Space' && e.repeat) {
    e.preventDefault()
    return
  }
  const dir = e.code === 'ArrowLeft' ? -1 : e.code === 'ArrowRight' ? 1 : 0
  if (dir) {
    e.preventDefault()
    go(Math.round(now) + dir * (e.shiftKey ? hz : 1))
  }
  if (e.repeat) return
  if (e.code === 'Space') {
    e.preventDefault()
    toggle()
  }
  if (e.code === 'KeyV') reframe('follow')
  if (e.code === 'KeyF') reframe('wide')
})
window.duo = {
  get ready() {
    return !loading
  },
  get id() {
    return id
  },
  get tick() {
    return now
  },
  get slug() {
    return active?.slug
  },
  get camp() {
    return active?.camp ?? 0
  },
  get playing() {
    return playing
  },
  get cameras() {
    return shots.map((s) => [s.view.following, s.canvas.width, s.canvas.height])
  },
  reports: () => shots.map((s) => report(s.b)),
  final: () => pair.map((q) => report(q.b)),
}
requestAnimationFrame(present)
const wantsCustom = location.hash === '#compare'
const presetInput = sampleInput(location.hash.slice(1))
const restored = wantsCustom ? await fromTab() : presetInput ? await prepareComparison(presetInput) : null
await loadCase(restored ?? cases.find((e) => e.slug === location.hash.slice(1)) ?? cases[0])
if (wantsCustom && !restored && !loading) openSetup(active)
