import { previewMatches, riderRow } from './mount-ui.js'
import { capHP, down } from './mounts.js'
import { matchPanel, registerPlan } from './match-panel.js'
import { ridingHud, kitPlan } from './riding-display.js'
import { changing } from './cavalry.js'
import { competition } from './cup-ui.js'
import { debrief } from './debrief.js'
import { soundscape } from './audio.js'
import { recording, archive, restore } from './replay.js'
import { analysis } from './analysis.js'
import { world } from './world.js'
import { stepView as step, seekView } from './view-motion.js'
import { matchRunner } from './match-runner.js'
import { startBattle, stats, hz, report, step as advanceMatch } from './sim.js'
import { plans, labels, roster } from './orders.js'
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
const view = world(null, $('aside.red')),
  showRide = ridingHud(),
  panel = $('#panel'),
  sides = [...document.querySelectorAll('aside')]
let b,
  running = false,
  speed = 1,
  slopes = false,
  kitPolicies = [{}, {}],
  seed = 17,
  counts = [[...roster], [...roster]],
  acc = 0,
  high = true
const audio = soundscape($('#sound'), view.camera)
$('#director').onclick = view.direct
let poseTime = 0
let tape
const runner = matchRunner()
function seek(t) {
  runner.stop()
  running = false
  acc = 0
  settle = 0
  b = seekView(tape, t)
  poseTime = b.tick
  $('#result').hidden = true
  refresh()
}
const review = analysis(view.camera, seek, (id) => view.focus(b.units[id], b.units))
function showArmies(open) {
  $('#armies').setAttribute('aria-expanded', String(open))
  document.body.classList.toggle('showArmies', open)
}
$('#armies').onclick = () => showArmies(!document.body.classList.contains('showArmies'))
function inspect(open) {
  $('#result').hidden = true
  showArmies(false)
  $('#armies').textContent = open ? '编组' : '兵力'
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
    step(b, runner.advance)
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
    if (k >= 3) btn.insertAdjacentHTML('beforeend', '<small class="mountLine" hidden></small>')
    btn.title = '跟随' + labels[k]
    btn.className = k === 5 ? 'chief' : ''
    btn.onclick = () => {
      const live = b.units.filter((u) => u.team === i && u.k === k && u.hp)
      const next = live.findIndex((u) => u.id === view.following) + 1
      let u = live[next % live.length]
      if (u) {
        showArmies(false)
        view.focus(u, b.units)
        if (!$('#review').hidden) {
          review.selectMember(u)
          review.refresh(b, tape)
        }
      }
    }
    s.append(btn)
  }
  // Choosing a different strategy clears the local preference for this side.
  s.querySelector('select').onchange = () => {
    kitPolicies[i] = {}
    restart()
  }
})
let selects = sides.map((s) => s.querySelector('select'))
function options() {
  for (let s of selects) {
    while (s.length < plans.length) {
      const i = s.length
      const name = plans[i].name
      const suffix = plans.slice(0, i).some((p) => p.name === name) ? ' · #' + i : ''
      s.add(new Option(name + suffix, i))
    }
  }
}
options()
selects[1].value = 1
const showSummary = document.createElement('button')
showSummary.id = 'showSummary'
showSummary.textContent = '战后统计'
showSummary.onclick = end
// Deployment-only presentation. No mount state or clock is written to the battle.
const saddleDemo = document.createElement('button')
saddleDemo.textContent = '上下马演示'
saddleDemo.style.marginLeft = '10px'
let demoTime = null
saddleDemo.onclick = () => {
  demoTime = demoTime === null ? 0 : null
  saddleDemo.textContent = demoTime === null ? '上下马演示' : '结束演示'
}
// Leave stable counters and SVG buttons in the DOM across live ticks.
const hudMarkup = new WeakMap()
function updateMarkup(element, html) {
  if (hudMarkup.get(element) === html) return
  element.innerHTML = html
  hudMarkup.set(element, html)
}
function refresh() {
  review.refresh(b, tape)
  sides.forEach((s, i) => {
    let alive = b.units.filter((u) => u.team === i && u.hp)
    const total = $(i ? '#b' : '#r')
    if (total.textContent !== String(alive.length)) total.textContent = alive.length
    s.querySelectorAll('button').forEach((btn, j) => {
      let a = alive.filter((u) => u.k === (j ? j - 1 : 5)),
        hp = a[0]?.hp || 0,
        maximum = j ? 1 : capHP(a[0] ?? b.units.find((u) => u.team === i && u.k === 5), stats)
      updateMarkup(btn.querySelector('b'), j
        ? a.length + '<i> / ' + counts[i][j - 1] + '</i>'
        : hp + ' / ' + maximum)
      btn.style.setProperty('--hp', (100 * hp) / maximum + '%')
      btn.style.opacity = a.length ? 1 : 0.48
      if (j >= 3) {
        const ready = a.filter((u) => u.secondary && u.kit && !changing(u) && !down(u)).length
        const busy = a.filter(changing).length
        btn.title =
          '跟随' +
          labels[j - 1] +
          (a[0]?.secondary
            ? ' · 主装 ' +
              (a.length - ready - busy - a.filter(down).length) +
              ' · 换装 ' +
              busy +
              ' · ' +
              (j === 3 ? '大剑 ' : '剑盾 ') +
              ready
            : '')
        const word = btn.querySelector('span')
        const drawn = ready ? '剑' + ready : ''
        if (word.dataset.drawn !== drawn) word.dataset.drawn = drawn
        word.classList.toggle('drawn', ready > 0)
      }
      riderRow(btn, b, a, i, j ? j - 1 : 5)
    })
  })
  $('#clock').textContent = clock()
  let gap = Infinity
  if (!b.events.length)
    for (let u of b.units)
      if (!u.team)
        for (let v of b.units) if (v.team) gap = Math.min(gap, Math.hypot(u.x - v.x, u.z - v.z))
  const distance = Number.isFinite(gap) ? ' · ' + Math.round(gap) + ' m' : ''
  let phase = b.result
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
  if (b.slopes) phase += ' · 坡地行军'
  phase += ' · 战斗 V' + b.combatVersion
  const status = $('#phase')
  if (status.childElementCount || status.textContent !== phase) status.textContent = phase
  if (b.result) $('#phase').append(showSummary)
  if (!running && !b.tick && !tape.last &&
      b.units.some(u => u.mounted && (u.k === 3 || u.k === 4))) {
    $('#phase').append(saddleDemo)
  } else demoTime = null
  updateMarkup($('#play'),
    icon(running ? 'pause' : 'play') +
    (running
      ? '暂停'
      : b.result
        ? $('#review').hidden
          ? '再战一局'
          : '重播'
        : b.tick
          ? '继续交锋'
          : '开始交锋'))
  for (let s of selects) s.disabled = running || (!!b.tick && !b.result)
}
function restart() {
  runner.stop()
  demoTime = null
  saddleDemo.textContent = '上下马演示'
  poseTime = 0
  running = false
  acc = 0
  b = startBattle(
    seed,
    ...selects.map((s, i) => kitPlan(plans[s.value], kitPolicies[i])),
    ...counts,
    slopes,
  )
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
  if (running) runner.start(b)
  refresh()
}
function end() {
  running = false
  if (!$('#review').hidden) inspect(false)
  showArmies(false)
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
  el.querySelector('small').textContent =
    '战后统计 · ' + (b.slopes ? '坡地行军' : '标准行军') + ' · 种子 ' + b.seed
  // The detail sections can expand to several screens. Keep the outcome,
  // actions and playback controls reachable at the same time.
  const body = document.createElement('section')
  body.className = 'result-table'
  body.tabIndex = 0
  body.setAttribute('aria-label', '战后明细与关键时刻')
  let row = el.querySelector('.comparison.names').nextElementSibling
  const commands = el.querySelector('.endButtons')
  while (row && row !== commands) {
    const next = row.nextElementSibling
    body.append(row)
    row = next
  }
  el.insertBefore(body, commands)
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
    `<section class="fieldGuide" aria-label="观战指南">
      <section class="guideTop">
        <h2>将弈 · 观战指南</h2>
        <a href="wheel.html" target="_blank" rel="noopener">骑兵指令对照 ↗</a>
        <button class="primary" autofocus>返回战场</button>
      </section>
      <p><b>AI 战术竞技场</b>　以兵为子，以智决胜。<br />地图 · 长风隘（Gale Pass）。在两侧选择策略，双方每半秒下令一次。军旗标出主帅。人与马分别受伤，失马仍可指挥。主帅阵亡立即判负。同一步双帅阵亡，或 120 秒后双方主帅都在，判平局。</p>
      <section class="guideBows guideMounts" aria-label="失马后的实战回放">
        <section><b>枪骑 #39 · 离鞍步战</b><span>冲锋后失马，起身持剑还击</span><a href="./#unseat" target="_blank" rel="noopener">跟拍实战 ↗</a><a href="moves.html#unseat" target="_blank" rel="noopener">逐帧近看 ↗</a></section>
        <section><b>弓骑 #43 · 起身步射</b><span>用原来的骑弓继续作战</span><a href="./#shortbow" target="_blank" rel="noopener">跟拍实战 ↗</a><a href="moves.html#groundbow" target="_blank" rel="noopener">逐帧近看 ↗</a></section>
      </section>
      <section class="guideRides" aria-label="其他人马战例">
        <a href="./#captain" target="_blank" rel="noopener"><b>主帅 #99 ↗</b><span>失马后仍在战斗</span></a>
        <a href="./#interrupt" target="_blank" rel="noopener"><b>弓骑 #95 ↗</b><span>失马中断换剑，起身后再拔剑</span></a>
        <a href="moves.html#loose" target="_blank" rel="noopener"><b>无主马 ↗</b><span>骑手阵亡后离场</span></a>
      </section>
      <h3>观战与回放</h3>
      <dl class="guideKeys">
        <dt>鼠标</dt><dd>左键旋转，右键平移，滚轮缩放。点主帅或兵种跟拍，再点切换成员。</dd>
        <dt><kbd>空格</kbd></dt><dd>暂停或继续。在下方选择 0.25× 慢放，最高可加至 4×。</dd>
        <dt><kbd>V</kbd> <kbd>C</kbd> <kbd>F</kbd></dt><dd>切换随行、追拍或俯拍　·　开关自动镜头　·　返回全景</dd>
        <dt><kbd>H</kbd> <kbd>M</kbd></dt><dd>隐藏或显示界面　·　开关声音。喇叭旁的箭头可分别调节配乐、兵器、人声和环境音量。</dd>
        <dt><kbd>T</kbd></dt><dd>战术回放。选编组看轨迹，拖时间轴或逐帧查看。选骑兵、弓手或主帅后，在「关键事件」里跳转到个人记录。跟拍时拉远可恢复编组线。</dd>
      </dl>
      <details>
        <summary>如何看速度、换装和阵型</summary>
        <p>每次命中只伤人或马其中一方。失马后需要 1.50 至 1.90 秒起身，此时能受伤，不能攻击或格挡。伤势、装备和冷却保留。起身后仍按原兵种受令，可单编步行队。侧栏“步行”只算已起身的活人。</p>
        <p>跟拍骑兵看碰撞后的实速。枪骑跑稳后逐渐放平，累积 8 米有效助跑才有冲击机会，效果仍取决于接触时的速度和方向。同伴挡路会尝试绕行，贴身受阻可换剑，空间恢复后可回枪。左臂小盾只保护正面。</p>
        <p>弓手可换双手大剑，弓骑可换剑盾。持续贴身才考虑拔剑，控距时优先拉开。交接期间不能攻击，弓骑的小盾只在剑盾就绪时生效。兵种名旁的「剑」表示已换好副装的人数。</p>
        <p>在「对战配置」中分别设置换装偏好。选择「听从策略」时，未指定偏好的队伍按自动处理。换用新策略会清除该方手选偏好。</p>
        <p>三名低速同向并排的枪兵可形成枪阵。刀盾兵转身后仍有护甲。弓骑控距会绕行，移动中射击精度下降，飞箭可以躲开。回放中选弓手或弓骑可看射程，选枪兵可看成阵情况。首击前上方显示最近敌距，坡地行军会降低上坡速度。</p>
      </details>
      <details class="pastClips">
      <summary>战斗 V2　·　弓兵换装与长枪冲锋</summary>
      <section class="guideBows" aria-label="弓兵换装实战与近看">
        <section><b>弓手 · 双手大剑</b><span>守阵还击，拉开后再射</span><a href="./#bow" target="_blank" rel="noopener">跟拍 #26 ↗</a><a href="moves.html#bow-cut" target="_blank" rel="noopener">逐帧近看 ↗</a></section>
        <section><b>弓骑兵 · 剑盾</b><span>收弓取盾，拉开后回弓</span><a href="./#rider" target="_blank" rel="noopener">跟拍 #43 ↗</a><a href="moves.html#rider-cut" target="_blank" rel="noopener">逐帧近看 ↗</a></section>
      </section>
      <section class="guideRides" aria-label="骑兵近看与实战回放">
        <a href="moves.html#charge" target="_blank" rel="noopener"><b>42 米起跑 ↗</b><span>拉近看长枪放平</span></a>
        <a href="./#ride" target="_blank" rel="noopener"><b>蓝方 #91 ↗</b><span>冲锋后换剑接敌</span></a>
        <a href="./#again" target="_blank" rel="noopener"><b>红方 #39 ↗</b><span>回枪后再次冲锋</span></a>
      </section>
      </details>
      <section class="guideMore">
        <a href="moves.html" target="_blank" rel="noopener">全部动作与逐帧慢放 ↗</a>
        <a href="m3-compare.html" target="_blank" rel="noopener">M3 同帧画面对照 ↗</a>
      </section>
    </section>`,
  )
  panel.querySelector('button').onclick = () => panel.close()
}
function loadArchive(data, jump = 0, member) {
  showRecording(restore(data), data, jump, member)
}
function showRecording(restored, data, jump, member) {
  b = restored.b
  tape = restored.tape
  counts = data.counts
  seed = data.seed
  slopes = b.slopes
  kitPolicies = [{}, {}]
  for (let i = 0; i < 2; i++) {
    const id = registerPlan(plans, data.plans[i])
    options()
    selects[i].value = id
  }
  if (panel.open) panel.close()
  view.reset()
  inspect(true)
  seek(jump)
  if (jump) {
    const selected = b.units[member] ?? b.units.find((u) => u.team === 0 && u.k === 5)
    review.selectMember(selected)
    review.refresh(b, tape)
    view.focus(selected, b.units)
  }
}
// An optional, local viewer preset. Recreate the full match with the same
// kernel, then seek by the recorded event time, without scripting any action.
async function watchMember(hash) {
  const [left, right, rider, trigger, lead, occurrence = 0] = previewMatches[hash]
  const sample = startBattle(17, plans[left], plans[right])
  const saved = recording(sample)
  const title =
    (sample.units[rider].team ? '蓝方' : '红方') + labels[sample.units[rider].k] + ' #' + rider
  dialog(
    '<h2>跟拍' +
      title +
      '</h2><p>本机正在复算种子 17 的百人战报。选择「关键事件」可查看这名士兵的个人记录。</p><p id="preparing"></p><button class="primary">取消</button>',
  )
  const cancel = panel.querySelector('button')
  cancel.onclick = () => panel.close()
  while (!sample.result) {
    await new Promise((resolve) => requestAnimationFrame(resolve))
    if (!panel.open || !cancel.isConnected) return
    const start = performance.now()
    do {
      advanceMatch(sample)
      saved.save(sample)
    } while (!sample.result && performance.now() - start < 80)
    $('#preparing').textContent = '已复算 ' + (sample.tick / hz).toFixed(1) + ' 秒'
  }
  const event = sample.events.filter((e) => e[2] === rider && e[1].startsWith(trigger))[occurrence]
  if (!event) {
    $('#preparing').textContent = '本局未找到对应事件，请关闭后重选战例。'
    return
  }
  showRecording(
    { b: sample, tape: saved },
    { seed: sample.seed, plans: sample.plans, counts: [[...roster], [...roster]] },
    Math.max(1, event[0] - lead),
    rider,
  )
}
competition(() => {
  running = false
  refresh()
}, loadArchive)
$('#settings').onclick = () => {
  if (running) toggle()
  matchPanel(
    panel,
    { seed, counts, slopes, indices: selects.map((s) => +s.value), prefs: kitPolicies },
    (draft) => {
      const ids = draft.entries.map((plan) => registerPlan(plans, plan))
      options()
      ids.forEach((id, i) => (selects[i].value = id))
      kitPolicies = draft.prefs
      slopes = draft.slopes
      counts = draft.counts
      seed = draft.seed
      panel.close()
      restart()
    },
    loadArchive,
  )
}
document.addEventListener('keydown', (e) => {
  if ($('#cup').open || panel.open || e.repeat || e.target.tagName === 'SELECT') return
  if (e.code === 'Space' && e.target.closest('#mix, #mixToggle')) return
  if (e.code === 'Space' && e.target !== showSummary && e.target !== saddleDemo) {
    e.preventDefault()
    toggle()
  }
  if (e.code === 'KeyV') $('#lens').click()
  if (e.code === 'KeyF') view.reset()
  if (e.code === 'KeyH') {
    $('#mix').hidePopover()
    document.body.classList.toggle('clean')
  }
  if (e.code === 'KeyC') view.direct()
  if (e.code === 'KeyM') $('#sound').click()
  if (e.code === 'KeyT') inspect($('#review').hidden)
})
quality(true)
if (location.hash.startsWith('#duo-')) {
  const { cases, deployment } = await import('./wheel-cases.js')
  const example =
    location.hash === '#duo-compare'
      ? await (await import('./compare-setup.js')).fromTab()
      : cases.find((item) => '#duo-' + item.slug === location.hash)
  if (example) {
    const setup = deployment(example)
    const id = registerPlan(plans, setup.red)
    const blueId = example.custom ? registerPlan(plans, setup.blue) : example.j
    options()
    selects[0].value = id
    selects[1].value = blueId
    counts = [[...setup.roster], [...setup.roster]]
    seed = setup.seed
    slopes = setup.slopes
  } else if (location.hash === '#duo-compare') {
    // A new tab without the local setup cannot silently claim this is B.
    const notice = panel
    const message = document.createElement('p')
    message.className = 'missingCase'
    message.textContent = '本标签页没有可用的自选配置。当前显示默认对战，可返回指令对照重新选择。'
    const link = document.createElement('a')
    link.href = './wheel.html#compare'
    link.textContent = '打开指令对照'
    const ok = document.createElement('button')
    ok.textContent = '使用默认开局'
    ok.onclick = () => notice.close()
    ok.className = 'primary'
    notice.replaceChildren(message, link, ok)
    notice.showModal()
  }
}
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
      step(b, runner.advance)
      audio.collect(b)
      tape.save(b)
      acc--
    }
    if (b.result) end()
    else if (Math.floor(prev / 4) !== Math.floor(b.tick / 4)) refresh()
  }
  settle = b.result ? Math.min(15, settle + dt * 0.02) : 0
  if (b.result) poseTime = b.tick
  else if (running) poseTime = Math.max(poseTime, b.tick + acc - 1)
  if (demoTime !== null && !running && !b.tick) {
    const duration = 50 / 24
    const up = demoTime >= duration
    const transfer = { n: up ? 29 : 30, p: (demoTime - (up ? duration : 0)) / duration }
    view.draw({ ...b, transfer }, poseTime, settle)
    demoTime += Math.min(dt, 100) / 1000
    if (demoTime >= duration * 2) {
      demoTime = null
      saddleDemo.textContent = '上下马演示'
    }
  } else view.draw(b, poseTime, settle)
  showRide(b.units[view.following], b)
  audio.update(b, running, poseTime, view.following, !tape.last && $('#review').hidden)
  review.draw(b, poseTime, view.following)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
if (Object.hasOwn(previewMatches, location.hash)) watchMember(location.hash)
window.game = {
  audio,
  view,
  get battle() {
    return b
  },
  report: () => report(b),
}
