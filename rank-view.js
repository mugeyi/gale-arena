import { Vector3 } from 'three'
import { world } from './world.js'
import { ground, hz, report } from './sim.js'
import { seekView, stepView } from './view-motion.js'
import { trial, line, end, tracked, dist } from './rank-trial.js'

const $ = (s) => document.querySelector(s)
const jumps = [...document.querySelectorAll('[data-t]')]
const buttons = [...document.querySelectorAll('[data-id]')]
const colors = { 7: '#75e3ff', 10: '#ffce70', 11: '#e1aeff' }
let time = 100,
  playing = false,
  team = 0,
  focus = 'all',
  manual = false,
  pending = false,
  prior
const panels = ['改前 · 名册分排', '改后 · 空间分排'].map((title) => {
  const root = $('template').content.firstElementChild.cloneNode(true)
  $('section').append(root)
  root.querySelector('h2').textContent = title
  const view = world(root.querySelector('canvas'))
  view.quality(false)
  view.free()
  view.controls.enableDamping = false
  const overlay = root.querySelector('.overlay')
  for (const i of tracked) {
    const label = document.createElement('span')
    label.innerHTML = i + ' 号　<b></b>'
    label.style.color = colors[i]
    root.querySelector('.distances').append(label)
  }
  return { root, view, overlay, labels: [...root.querySelectorAll('.distances b')] }
})
for (const p of panels) {
  const { controls, camera } = p.view
  controls.addEventListener('start', () => (manual = true))
  controls.addEventListener('change', () => {
    if (!manual) return
    const other = panels.find((q) => q !== p).view
    other.camera.position.copy(camera.position)
    other.controls.target.copy(controls.target)
    requestDraw()
  })
  new ResizeObserver(requestDraw).observe(p.overlay)
}
function marks({ overlay, view, b, units }) {
  const w = (overlay.width = overlay.clientWidth),
    h = (overlay.height = overlay.clientHeight)
  if (!$('#marks').checked || !b.tick) return
  const ctx = overlay.getContext('2d')
  const project = (x, z, dy) => {
    const v = new Vector3(x, ground(x, z) + dy, z).project(view.camera)
    return [((1 + v.x) * w) / 2, ((1 - v.y) * h) / 2]
  }
  const current = (u, dy) =>
    project(u.x + (u.px - u.x) * (b.tick - time), u.z + (u.pz - u.z) * (b.tick - time), dy)
  function circle(pt, r, color, fill = false) {
    ctx.beginPath()
    ctx.arc(...pt, r, 0, 2 * Math.PI)
    ctx.strokeStyle = color
    if (fill) {
      ctx.fillStyle = '#101d23'
      ctx.fill()
    }
    ctx.stroke()
  }
  ctx.shadowColor = '#101714'
  ctx.shadowBlur = 3
  const highlight = focus === 'all' ? tracked : [Number(focus)]
  for (const u of units) {
    const bold = highlight.includes(u.idx)
    const color = bold ? colors[u.idx] : '#fff4d280'
    if ((bold || focus === 'all') && dist(u) >= 1.2) {
      const target = project(u.cmd.x, u.cmd.z, 0.1)
      ctx.lineWidth = bold ? 2 : 1
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.setLineDash([5, 4])
      ctx.moveTo(...current(u, 0.9))
      ctx.lineTo(...target)
      ctx.stroke()
      ctx.setLineDash([])
      circle(target, bold ? 5 : 3, color)
    }
    if (u.jam) {
      ctx.lineWidth = 2.5
      circle(current(u, 1), 13, '#ff892e')
    }
  }
  ctx.font = 'bold 13px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const labels = []
  for (const i of highlight) {
    const [x, y] = current(units[i], 1.9)
    let top = y - 14
    while (labels.some(([a, b]) => Math.abs(x - a) < 26 && Math.abs(top - b) < 26)) top -= 26
    labels.push([x, top])
    ctx.strokeStyle = colors[i]
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(x, y + 4)
    ctx.lineTo(x, top)
    ctx.stroke()
    circle([x, top], 12, colors[i], true)
    ctx.fillStyle = colors[i]
    ctx.fillText(i, x, top + 1)
  }
}
function draw() {
  const tick = Math.ceil(time)
  for (const p of panels) {
    if (!p.b || tick < p.b.tick || tick - p.b.tick > 32) p.b = seekView(p.run.tape, tick)
    while (p.b.tick < tick) stepView(p.b)
    p.units = line(p.b, team)
  }
  const sign = team ? -1 : 1
  const points = panels.flatMap((p) =>
    p.units
      .filter((u) => focus === 'all' || u.idx === Number(focus))
      .flatMap((u) => (u.cmd ? [u, u.cmd] : [u])),
  )
  const xs = points.map((u) => u.x),
    zs = points.map((u) => u.z)
  const mid = (vs) => (Math.max(...vs) + Math.min(...vs)) / 2
  const x = mid(xs),
    z = mid(zs)
  for (const p of panels) {
    const { view, units, b, run, root, overlay } = p
    if (!manual) {
      const aspect = overlay.clientWidth / overlay.clientHeight
      const radius = Math.max(
        focus === 'all' ? 13 : 7,
        ((Math.max(...xs) - Math.min(...xs) + 4) * 1.58) / aspect,
        (Math.max(...zs) - Math.min(...zs) + 4) * 1.6,
      )
      view.controls.target.set(x, ground(x, z) + 0.8, z)
      view.camera.position
        .copy(view.controls.target)
        .add(new Vector3(0, 0.86, 0.51 * sign).multiplyScalar(radius))
    }
    view.draw(b, time)
    marks(p)
    const n = units.filter((u) => u.cmd && dist(u) < 1.2).length
    const group = b.groups[team]?.[0]
    root.querySelector('.now').textContent = tick
      ? '阵位内 ' + n + ' / 14　' + (group.arrived ? '编组已到位' : '编组未到位')
      : '初始单排'
    const stage = run.data.stages[tick <= 100 ? 0 : 1]
    root.querySelector('.arrival').textContent =
      stage.stable && tick >= stage.stable
        ? '第 ' + stage.stable + ' 步'
        : tick === end
          ? '未到齐'
          : '尚未到齐'
    root.querySelector('.total').textContent = run.totals[tick] + ' 人步'
    tracked.forEach(
      (id, i) => (p.labels[i].textContent = tick ? dist(units[id]).toFixed(3) + ' m' : '—'),
    )
  }
  for (const btn of jumps) btn.setAttribute('aria-pressed', Number(btn.dataset.t) === tick)
  $('#context').textContent =
    tick <= 100
      ? '第一段　·　两窗分排相同，第 65 步起全员到位。'
      : tick < 127
        ? '第二段　·　同一组目标阵位，左右两窗分配给了不同的人。'
        : tick < 211
          ? '交叉换位　·　改前 11、12 号在第 127 步首次挤到一起。'
          : tick < 235
            ? '全员归位　·　改后从第 211 步起持续 14 人到齐。'
            : tick < 241
              ? '交叉受阻　·　第 235 步，改前 7、8 号相遇，8 号受阻。'
              : '编组反馈已达标　·　比较两窗的实际归位人数，切换 7、10、11 号查看距离。'
  $('#clock').textContent = tick + ' / ' + end + ' 步　' + (time / hz).toFixed(2) + ' s'
  $('#time').value = tick
  $('#play').textContent = playing ? '暂停' : time === end ? '从头播放' : '播放'
}
function requestDraw() {
  if (pending) return
  pending = true
  requestAnimationFrame((now) => {
    pending = false
    if (playing) {
      time = Math.min(
        end,
        time + (Math.max(0, now - prior) * hz * Number($('#speed').value)) / 1000,
      )
      prior = now
      if (time === end) playing = false
    }
    draw()
    if (playing) requestDraw()
  })
}
function seek(t) {
  playing = false
  time = Math.min(end, Math.max(0, t))
  draw()
}
function select() {
  team = $('#team').selectedIndex
  manual = false
  for (const [i, p] of panels.entries()) {
    p.run = trial('return-30', team, i === 0, null, true)
    p.b = null
  }
  seek(Math.ceil(time))
}
for (const btn of jumps)
  btn.onclick = () => {
    manual = false
    seek(Number(btn.dataset.t))
  }
for (const btn of buttons)
  btn.onclick = () => {
    focus = btn.dataset.id
    manual = false
    for (const other of buttons) other.setAttribute('aria-pressed', other === btn)
    requestDraw()
  }
$('#play').onclick = () => {
  if (playing) return seek(Math.ceil(time))
  if (time === end) time = 0
  playing = true
  prior = performance.now()
  requestDraw()
}
$('#back').onclick = () => seek(Math.ceil(time) - 1)
$('#next').onclick = () => seek(Math.ceil(time) + 1)
$('#marks').onchange = requestDraw
$('#reset').onclick = () => {
  manual = false
  requestDraw()
}
$('#time').oninput = (e) => seek(Number(e.target.value))
$('#team').onchange = select
select()
$('#play').disabled = false
window.rankSnapshot = () => panels.map((p) => report(p.b))
