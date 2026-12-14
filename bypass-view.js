import { Vector3 } from 'three'
import { world } from './world.js'
import { report, ground, hz } from './sim.js'
import { stepView, seekView } from './view-motion.js'
import { run, squad, end, distance } from './bypass-trial.js'
const $ = (s) => document.querySelector(s)
let time = 74,
  playing = false,
  manual = false,
  mode = 'all',
  team = 0,
  prior,
  pending = false
const panels = ['改前 · 单人避让', '改后 · 局部绕行'].map((title, i) => {
  const root = $('template').content.firstElementChild.cloneNode(true)
  root.querySelector('h2').textContent = title
  $('section').append(root)
  const overlay = root.querySelector('.overlay'),
    view = world(root.querySelector('canvas'))
  view.quality(false)
  view.free()
  view.controls.enableDamping = false
  return {
    root,
    overlay,
    view,
    color: i ? '#80f0c6' : '#ffc579',
    values: root.querySelectorAll('.readout b'),
  }
})
for (const panel of panels) {
  const { controls, camera } = panel.view
  controls.addEventListener('start', () => (manual = true))
  controls.addEventListener('change', () => {
    if (!manual) return
    const other = panels.find((p) => p !== panel).view
    other.camera.position.copy(camera.position).sub(controls.target).add(other.controls.target)
    requestDraw()
  })
  new ResizeObserver(requestDraw).observe(panel.overlay)
}
function paint({ overlay, view, run, color, b }, us) {
  const w = (overlay.width = overlay.clientWidth),
    h = (overlay.height = overlay.clientHeight)
  if (!$('#marks').checked || !b.tick) return
  const ctx = overlay.getContext('2d'),
    p = us[3]
  const point = (u, dy = 0.08) => {
    const v = new Vector3(u.x, ground(u.x, u.z) + dy, u.z).project(view.camera)
    return [((v.x + 1) * w) / 2, ((1 - v.y) * h) / 2]
  }
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.shadowColor = '#101710'
  ctx.shadowBlur = 3
  ctx.beginPath()
  ctx.moveTo(...point(run.frames[0]))
  for (let t = 1; t <= b.tick; t++) ctx.lineTo(...point(run.frames[t]))
  ctx.lineWidth = 4
  ctx.strokeStyle = '#142027bb'
  ctx.stroke()
  ctx.lineWidth = 2.5
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.setLineDash([4, 6])
  ctx.strokeStyle = '#fff1bf'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(...point(p))
  ctx.lineTo(...point(p.cmd))
  ctx.stroke()
  ctx.setLineDash([])
  function ring(pos, r, c, fill = false) {
    ctx.beginPath()
    ctx.arc(...pos, r, 0, 2 * Math.PI)
    if (fill) {
      ctx.fillStyle = '#132125ee'
      ctx.fill()
    }
    ctx.strokeStyle = c
    ctx.lineWidth = 2
    ctx.stroke()
  }
  ring(point(p.cmd), 10, '#fff3c6')
  ctx.font = 'bold 13px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const u of us) {
    const moving = u === p,
      c = moving ? color : '#f6ebd7'
    if (!moving) ring(point(u.cmd), 4, '#efefdf')
    if (u.jam) ring(point(u, 1), 15, '#ff8427')
    const [x, y] = point(u, 1.7)
    const a = x + (moving ? -24 : 20),
      z = y - 14
    ctx.strokeStyle = c
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(a, z)
    ctx.stroke()
    ring([a, z], 11, c, true)
    ctx.fillStyle = c
    ctx.fillText(u.idx, a, z + 1)
  }
}
function draw() {
  const tick = Math.ceil(time),
    s = team ? -1 : 1
  for (const panel of panels) {
    const { root, view, overlay, values } = panel,
      trial = panel.run
    if (!panel.b || tick < panel.b.tick || tick - panel.b.tick > 32)
      panel.b = seekView(trial.tape, tick)
    while (panel.b.tick < tick) stepView(panel.b)
    const b = panel.b,
      us = squad(b, team),
      p = us[3],
      frame = trial.frames[tick]
    if (!manual) {
      const x = mode === 'all' ? -36.45 * s : mode === 'wall' ? -40.2 * s : p.x
      const z = mode === 'follow' ? p.z : 0.45 * s
      const ratio = overlay.clientWidth / overlay.clientHeight
      const radius =
        mode === 'all' ? Math.max(11, 22 / ratio) : mode === 'wall' ? Math.max(9, 10 / ratio) : 6.5
      view.controls.target.set(x, ground(x, z) + 0.7, z)
      view.camera.position
        .copy(view.controls.target)
        .add(new Vector3(0, 0.82, 0.57 * s).multiplyScalar(radius))
    }
    view.draw(b, time)
    paint(panel, us)
    const stable = trial.data.stable
    root.querySelector('.gap').textContent = tick ? distance(p).toFixed(3) + ' m' : '—'
    root.querySelector('.stable').textContent =
      stable && tick >= stable ? '第 ' + stable + ' 步' : tick === end ? '未到位' : '尚未到位'
    root.querySelector('.now').textContent = tick
      ? '守位 ' +
        us.slice(0, 3).filter((u) => distance(u) < 1.2).length +
        ' / 3　枪兵 ' +
        Math.hypot(p.vx, p.vz).toFixed(2) +
        ' m/s'
      : '起始阵位'
    values[0].textContent = frame.path.toFixed(2) + ' m'
    values[1].textContent = frame.net.toFixed(2) + ' m'
    values[2].textContent = frame.jam.join(' / ')
    values[3].textContent = tick ? distance(us[1]).toFixed(3) + ' m' : '—'
  }
  $('#note').textContent =
    tick < 12
      ? '接近横队　·　两窗命令和初始位置完全相同。'
      : tick < 45
        ? '狭缝往复　·　枪兵避让 2 号时，仍不断挤压中间的 1 号。'
        : tick < 57
          ? '退出狭缝　·　改后先向后退，给侧移留出空间。'
          : tick < 94
            ? '绕过阵侧　·　改后选择可通行的一端，原目标不变。'
            : tick < 150
              ? '恢复推进　·　枪兵已越过横队，继续向原目标前进。'
              : '改后全员稳定到位　·　对比改前枪兵的累计路程与净位移。'
  $('#time').value = tick
  $('#clock').textContent = tick + ' / ' + end + ' 步　' + (time / hz).toFixed(2) + ' s'
  $('#play').textContent = playing ? '暂停' : time === end ? '重新播放' : '播放'
  for (const btn of document.querySelectorAll('[data-t]'))
    btn.setAttribute('aria-pressed', Number(btn.dataset.t) === tick)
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
      if (time >= end) playing = false
    }
    draw()
    if (playing) requestDraw()
  })
}
function seek(t) {
  playing = false
  time = Math.max(0, Math.min(end, t))
  draw()
}
function select() {
  team = $('#team').selectedIndex
  manual = false
  for (const [i, p] of panels.entries()) {
    p.run = run('pass3', team, i === 0, null, true)
    p.b = null
  }
  seek(Math.ceil(time))
}
for (const btn of document.querySelectorAll('[data-t]'))
  btn.onclick = () => {
    manual = false
    seek(Number(btn.dataset.t))
  }
for (const btn of document.querySelectorAll('[data-view]'))
  btn.onclick = () => {
    mode = btn.dataset.view
    manual = false
    for (const other of document.querySelectorAll('[data-view]'))
      other.setAttribute('aria-pressed', btn === other)
    requestDraw()
  }
$('#play').onclick = () => {
  if (playing) return seek(Math.ceil(time))
  if (time === end) time = 0
  playing = true
  prior = performance.now()
  requestDraw()
}
$('#team').onchange = select
$('#marks').onchange = requestDraw
$('#time').oninput = (e) => seek(Number(e.target.value))
$('#back').onclick = () => seek(Math.ceil(time) - 1)
$('#next').onclick = () => seek(Math.ceil(time) + 1)
$('#reset').onclick = () => {
  manual = false
  requestDraw()
}
select()
$('#play').disabled = false
window.bypassSnapshot = () => panels.map((p) => report(p.b))
