import { competition } from './cup-ui.js'
import { debrief } from './debrief.js'
import { soundscape } from './audio.js'
import { recording, archive, restore } from './replay.js'
import { analysis } from './analysis.js'
import { world } from './world.js'
import { stepView as step, seekView } from './view-motion.js'
import { init, stats, hz, report } from './sim.js'
import { plans, labels, roster, validate, presets as formations } from './orders.js'
const $ = (s) => document.querySelector(s)
const icons = {
  play: 'M6 3 21 12 6 21Z',
  pause: 'M5 3H10V21H5ZM14 3H19V21H14Z',
  home: 'M1 18 8 6 12 12 16 4 24 19H0ZM8 10 5 15 9 13 11 15Z',
  reset: 'M3 3V11H11L8 8A7 7 0 1 1 5 14H2A10 10 0 1 0 6 6Z',
  help: 'M12 1a11 11 0 1 0 .01 0M12 3a9 9 0 1 1-.01 0M8 9A4 4 0 1 1 13 13V15H11V12Q16 9 12 7Q10 7 10 9ZM11 17H13V19H11Z',
  full: 'M3 3H10V5H5V10H3ZM14 3H21V10H19V5H14ZM3 14H5V19H10V21H3ZM19 14H21V21H14V19H19Z',
  settings:
    'M2 5H6V3H9V5H22V7H9V9H6V7H2ZM2 11H15V9H18V11H22V13H18V15H15V13H2ZM2 17H8V15H11V17H22V19H11V21H8V19H2Z',
  quality: 'M12 2 23 8 12 14 1 8ZM2 11 12 16 22 11 23 13 12 19 1 13ZM2 16 12 21 22 16 23 18 12 24 1 18Z',
  red: 'M1 2 9 6 12 1 15 6 23 2 20 15 12 23 4 15ZM6 8 9 15 12 18 15 15 18 8 12 12Z',
  blue: 'M0 3 10 7 12 1 14 7 24 3 21 9 15 11 21 11 17 16 14 15 12 23 10 15 7 16 3 11 9 11 3 9Z',
  5: 'M2 5 8 10 12 3 16 10 22 5 19 17H5ZM5 18H19V21H5Z',
  0: 'M3 5 12 2 21 5 19 16 12 23 5 16ZM6 7 8 15 12 19V5Z',
  1: 'M2 21 14 9 13 6 23 1 18 11 16 10 4 23ZM10 11 5 10 12 7Z',
  2: 'M3 20Q1 1 21 3L20 5Q5 3 5 20ZM5 21 21 5 20 3 3 20ZM8 8 22 19 18 14 16 20 22 19 9 7Z',
  3: 'M3 22 6 14 3 17 5 9 10 5 10 1 15 5 19 6 22 15 19 17 14 13 12 15 17 22ZM13 8 16 10 16 8Z',
  4: 'M1 21 3 12 8 7 8 4 16 11 18 17 15 18 10 15 12 21ZM10 2Q23 3 23 17L21 16Q21 5 11 4Z',
}
function icon(k) {
  return (
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="' + icons[k] + '"/></svg>'
  )
}
const view = world(),
  panel = $('#panel'),
  sides = [...document.querySelectorAll('aside')]
let b,
  running = false,
  speed = 1,
  slopes = false,
  seed = 17,
  counts = [[...roster], [...roster]],
  acc = 0,
  high = true
const audio = soundscape($('#sound'), view.camera)
$('#director').onclick = view.direct
let poseTime = 0
let tape
function seek(t) {
  running = false
  acc = 0
  settle = 0
  b = seekView(tape, t)
  poseTime = b.tick
  $('#result').hidden = true
  refresh()
}
const review = analysis(view.camera, seek, (id) => view.focus(b.units[id], b.units))
function inspect(open) {
  $('#review').hidden = !open
  document.body.classList.toggle('reviewing', open)
  $('#inspect').textContent = open ? '返回观战' : '战术回放'
  review.reset()
  refresh()
}
$('#inspect').onclick = () => inspect($('#review').hidden)
$('#back').onclick = () => seek(b.tick - 1)
$('#next').onclick = () => {
  if (b.tick < tape.last) seek(b.tick + 1)
  else if (!b.result) {
    running = false
    acc = 0
    step(b)
    poseTime = b.tick
    tape.save(b)
    if (b.result) end()
    else refresh()
  }
}
$('#latest').onclick = () => seek(tape.last)
$('#save').onclick = () => {
  let a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(archive(tape.seek(tape.last)))], { type: 'application/json' }),
  )
  a.download = 'gale-' + seed + '-' + tape.last + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 3000)
}
const clock = () =>
  [Math.floor(b.tick / 1200), Math.floor(b.tick / 20) % 60].map((n) => ('0' + n).slice(-2)).join(':')
sides.forEach((s, i) => {
  s.innerHTML = '<label>' + icon(i ? 'blue' : 'red') + '<select title="选择指挥策略"></select></label>'
  for (let k of [5, 0, 1, 2, 3, 4]) {
    let btn = document.createElement('button')
    btn.innerHTML = icon(k) + '<span>' + labels[k] + '</span><b></b>'
    btn.title = '跟随' + labels[k]
    btn.className = k === 5 ? 'chief' : ''
    btn.onclick = () => {
      let u = b.units.find((u) => u.team === i && u.k === k && u.hp)
      if (u) view.focus(u, b.units)
    }
    s.append(btn)
  }
  s.querySelector('select').onchange = () => restart()
})
let selects = sides.map((s) => s.querySelector('select'))
function options() {
  for (let s of selects) while (s.length < plans.length) s.add(new Option(plans[s.length].name, s.length))
}
options()
selects[1].value = 1
function refresh() {
  review.refresh(b, tape)
  let totals = []
  sides.forEach((s, i) => {
    let alive = b.units.filter((u) => u.team === i && u.hp)
    totals.push(alive.length)
    $(i ? '#b' : '#r').textContent = alive.length
    s.querySelectorAll('button').forEach((btn, j) => {
      let a = alive.filter((u) => u.k === (j ? j - 1 : 5)),
        hp = a[0]?.hp || 0
      btn.querySelector('b').innerHTML = j
        ? a.length + '<i> / ' + counts[i][j - 1] + '</i>'
        : hp + ' / ' + stats[5][0]
      btn.style.setProperty('--hp', (100 * hp) / stats[5][0] + '%')
      btn.style.opacity = a.length ? 1 : 0.48
    })
  })
  $('#clock').textContent = clock()
  let gap = Infinity
  if (!b.events.length)
    for (let u of b.units)
      if (!u.team) for (let v of b.units) if (v.team) gap = Math.min(gap, Math.hypot(u.x - v.x, u.z - v.z))
  const distance = Number.isFinite(gap) ? ' · ' + Math.round(gap) + ' m' : ''
  $('#phase').textContent = b.result
    ? '战局已定'
    : running
      ? distance
        ? '接近中' + distance
        : '交战中'
      : b.tick < tape.last
        ? '回放中'
        : b.tick
          ? '已暂停'
          : '布阵中' + distance
  if (b.slopes) $('#phase').textContent += ' · 坡地行军'
  $('#play').innerHTML =
    icon(running ? 'pause' : 'play') +
    (running
      ? '暂停'
      : b.result
        ? $('#review').hidden
          ? '再战一局'
          : '重播'
        : b.tick
          ? '继续交锋'
          : '开始交锋')
  for (let s of selects) s.disabled = running || (!!b.tick && !b.result)
}
function restart() {
  poseTime = 0
  running = false
  acc = 0
  b = init(seed, ...selects.map((s) => plans[s.value]), ...counts, false, false, true, true, slopes)
  tape = recording(b)
  review.reset()
  view.reset()
  $('#result').hidden = true
  refresh()
}
function toggle() {
  if (b.result) {
    if (!$('#review').hidden) seek(0)
    else restart()
  }
  running = !running
  refresh()
}
function end() {
  running = false
  const el = $('#result')
  debrief(
    el,
    b,
    (tick, id) => {
      inspect(true)
      seek(tick)
      if (id !== undefined) {
        review.selectMember(b.units[id])
        review.refresh(b, tape)
        view.focus(b.units[id], b.units)
      }
    },
    () => (el.hidden = true),
    () => {
      restart()
      toggle()
    },
  )
  refresh()
}
for (let id of ['reset', 'home', 'settings', 'help', 'full'])
  $('#' + id).insertAdjacentHTML('afterbegin', icon(id))
$('#reset').onclick = restart
$('#play').onclick = toggle
$('#home').onclick = view.reset
$('#full').onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
function quality(q) {
  high = q
  view.quality(q)
  $('#quality').innerHTML = icon('quality') + (q ? '精细' : '流畅')
}
$('#quality').onclick = () => quality(!high)
for (let v of [0.5, 1, 2, 4, 0.25]) {
  let btn = document.createElement('button')
  btn.textContent = v + '×'
  btn.onclick = () => {
    speed = v
    for (let el of $('#rates').children) el.classList.toggle('on', btn === el)
  }
  $('#rates').append(btn)
  if (v === 1) btn.click()
}
function dialog(html) {
  if (running) toggle()
  panel.innerHTML = html
  panel.showModal()
}
$('#help').onclick = () => {
  dialog(
    '<h2>观战指南</h2><p>两军各有一位骑白马、背军旗的主帅。主帅倒下立即败北。同一步双帅阵亡或 120 秒后双帅仍在，判为平局。</p><p>布阵时在两侧选择策略。点击主帅或兵种跟随单位。左键旋转，右键平移，滚轮缩放。选择 0.25× 慢放，空格暂停或继续，V 切换随行、追拍和俯拍，C 开关自动镜头，M 开关音效，F 返回全景，H 隐藏或显示界面。T 打开战术回放，点击编组查看轨迹和成员，拖动时间轴或按帧前后查看。</p><p>双方每半秒下令一次。圆盾保护正面，枪骑连续高速推进 8 米后，冲击仍取决于命中时速度和角度。三名低速同向并排的枪兵可形成枪阵。刀盾侧背仍有护甲，弓骑控距时会绕行，移动中射击精度下降，阶段栏显示首次出手前两军最近距离，回放选中弓手或弓骑兵可查看射程，选中枪兵可看成阵状态，飞箭能被走位躲开。坡地行军模式会降低上坡速度。</p><p><a href="moves.html" target="_blank" rel="noopener" style="color:var(--gold)">交锋近看 · 切换动作与逐帧慢放 ↗</a></p><p><a href="m3-compare.html" target="_blank" rel="noopener" style="color:var(--gold)">查看 M3 同帧画面对照 ↗</a></p><button class="primary">返回战场</button>',
  )
  panel.querySelector('button').onclick = () => panel.close()
}
function loadArchive(data, jump = 0) {
  const restored = restore(data)
  b = restored.b
  tape = restored.tape
  counts = data.counts
  seed = data.seed
  slopes = b.slopes
  for (let i = 0; i < 2; i++) {
    let id = plans.findIndex((p) => JSON.stringify(p) === JSON.stringify(data.plans[i]))
    if (id < 0) {
      id = plans.push(data.plans[i]) - 1
      options()
    }
    selects[i].value = id
  }
  if (panel.open) panel.close()
  view.reset()
  inspect(true)
  seek(jump)
  if (jump) {
    const lord = b.units.find((u) => u.team === 0 && u.k === 5)
    review.selectMember(lord)
    review.refresh(b, tape)
    view.focus(lord, b.units)
  }
}
competition(() => {
  running = false
  refresh()
}, loadArchive)
$('#settings').onclick = () => {
  dialog(
    '<h2>对战配置</h2><form><label>随机种子<input id="seed" type="number" min="0" max="4294967295" required value="' +
      seed +
      '"></label><label>行军规则<select id="slopes"><option value="0">标准</option><option value="1">坡地 · 上坡减速至多 18%</option></select></label><label>双方同编制<select id="preset"><option value="">自定义</option><option value="standard">均衡</option><option value="infantry">步兵偏重</option><option value="mounted">骑兵偏重</option><option value="bows">弓手偏重</option><option value="line">厚阵长弓 · 18 弓</option><option value="mixed">步弓协同 · 14 弓</option></select></label><div>兵种（另含主帅）<span>赤旌　　　　苍羽</span></div>' +
      roster
        .map(
          (_, k) =>
            '<label>' +
            labels[k] +
            '<span>' +
            counts
              .map(
                (ns, i) =>
                  '<input type="number" min="0" max="49" required id="u' +
                  i +
                  k +
                  '" value="' +
                  ns[k] +
                  '">',
              )
              .join('　') +
            '</span></label>',
        )
        .join('') +
      '<div><span id="sum"></span><button type="button" id="copy">复制赤旌编制 →</button></div><label>策略 / 战报<input type="file" accept=".json" id="file"></label><p id="err">支持导入策略或 v2 至 v7 战报。战报按原编制和种子重新演算。</p><div><button type="button" id="cancel">取消</button><button class="primary">应用配置</button></div></form>',
  )
  $('#slopes').value = String(+slopes)
  let get = () => counts.map((ns, i) => ns.map((_, k) => +$('#u' + i + k).value))
  const sum = () =>
    ($('#sum').textContent =
      '含帅 ' +
      get()
        .map((ns) => ns.reduce((a, x) => a + x, 1))
        .join(' / ') +
      ' 人')
  const syncPreset = () => {
    const teams = get()
    $('#preset').value =
      Object.keys(formations).find((key) =>
        teams.every((ns) => ns.every((n, k) => n === formations[key][k])),
      ) ?? ''
    sum()
  }
  syncPreset()
  $('#preset').onchange = (e) => {
    const preset = formations[e.target.value]
    if (!preset) return
    for (const i of [0, 1]) preset.forEach((n, k) => ($('#u' + i + k).value = n))
    sum()
  }
  panel.querySelector('form').oninput = (e) => {
    if (e.target.id.startsWith('u')) syncPreset()
  }
  $('#cancel').onclick = () => panel.close()
  $('#copy').onclick = () => {
    roster.forEach((_, k) => ($('#u1' + k).value = $('#u0' + k).value))
    syncPreset()
  }
  panel.querySelector('form').onsubmit = async (e) => {
    e.preventDefault()
    try {
      let v = get(),
        file = $('#file').files[0]
      if (v.some((ns) => ns.reduce((a, x) => a + x) > 49)) throw Error('每方含主帅最多 50 人')
      if (file) {
        if (file.size > 8388608) throw Error('文件超过 8 MB')
        const data = JSON.parse(await file.text())
        if ([2, 3, 4, 5, 6, 7].includes(data.version) && data.plans) {
          loadArchive(data)
          return
        }
        if (file.size > 32768) throw Error('策略文件不能超过 32 KB')
        plans.push(validate(data))
        options()
        selects[0].value = plans.length - 1
      }
      slopes = $('#slopes').value === '1'
      counts = v
      seed = +$('#seed').value
      panel.close()
      restart()
    } catch (ex) {
      $('#err').textContent = ex.message
    }
  }
}
document.addEventListener('keydown', (e) => {
  if ($('#cup').open || panel.open || e.repeat || e.target.tagName === 'SELECT') return
  if (e.code === 'Space') {
    e.preventDefault()
    toggle()
  }
  if (e.code === 'KeyV') $('#lens').click()
  if (e.code === 'KeyF') view.reset()
  if (e.code === 'KeyH') document.body.classList.toggle('clean')
  if (e.code === 'KeyC') view.direct()
  if (e.code === 'KeyM') $('#sound').click()
  if (e.code === 'KeyT') inspect($('#review').hidden)
})
quality(true)
restart()
let settle = 0,
  last = 0
function frame(now) {
  let dt = last ? now - last : 0
  last = now
  if (running) {
    acc += Math.min(0.25, dt / 1000) * hz * speed
    let prev = b.tick
    while (acc >= 1 && !b.result) {
      step(b)
      tape.save(b)
      acc--
    }
    if (b.result) end()
    else if (Math.floor(prev / 4) !== Math.floor(b.tick / 4)) refresh()
  }
  settle = b.result ? Math.min(15, settle + dt * 0.02) : 0
  if (b.result) poseTime = b.tick
  else if (running) poseTime = Math.max(poseTime, b.tick + acc - 1)
  view.draw(b, poseTime, settle)
  audio.update(b, running, poseTime)
  review.draw(b)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
window.game = {
  audio,
  view,
  get battle() {
    return b
  },
  report: () => report(b),
}
