import { Vector3 } from 'three'
import { world } from './world.js'
import { ground, hz, report } from './sim.js'
import { seekView, stepView } from './view-motion.js'
import { cases, trial, guards, end } from './turn-trial.js'

const $ = (selector) => document.querySelector(selector)
let time = end,
  team = 0,
  playing = false,
  prior,
  manual = false
const panels = ['改前 · v24', '改后 · 换排'].map((title) => {
  const root = $('template').content.firstElementChild.cloneNode(true)
  root.querySelector('h2').textContent = title
  $('section').append(root)
  const canvas = root.querySelector('canvas')
  const view = world(canvas)
  view.quality(false)
  view.free()
  view.controls.enableDamping = false
  const overlay = root.querySelector('.overlay')
  return { root, view, overlay }
})
for (const p of panels) {
  p.view.controls.addEventListener('start', () => (manual = true))
  p.view.controls.addEventListener('change', () => {
    if (!manual) return
    const other = panels.find((v) => v !== p).view
    other.camera.position.copy(p.view.camera.position)
    other.controls.target.copy(p.view.controls.target)
    requestDraw()
  })
  new ResizeObserver(requestDraw).observe(p.overlay)
}

function marks({ overlay, view, b }, units) {
  const w = (overlay.width = overlay.clientWidth),
    h = (overlay.height = overlay.clientHeight)
  if (!$('#marks').checked) return
  const ctx = overlay.getContext('2d')
  const point = (x, z, y) => {
    const v = new Vector3(x, ground(x, z) + y, z).project(view.camera)
    return [((1 + v.x) * w) / 2, ((1 - v.y) * h) / 2]
  }
  ctx.shadowColor = '#131713'
  ctx.shadowBlur = 3
  ctx.lineWidth = 2
  const f = time - b.tick + 1
  for (const u of units) {
    if (!u.cmd) continue
    const x = u.x + (u.px - u.x) * (1 - f),
      z = u.z + (u.pz - u.z) * (1 - f)
    if (Math.hypot(u.x - u.cmd.x, u.z - u.cmd.z) >= 1.2) {
      const dest = point(u.cmd.x, u.cmd.z, 0.07)
      ctx.strokeStyle = '#fff2c6'
      ctx.setLineDash([5, 4])
      ctx.beginPath()
      ctx.moveTo(...point(x, z, 0.7))
      ctx.lineTo(...dest)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.beginPath()
      ctx.arc(...dest, 5, 0, Math.PI * 2)
      ctx.stroke()
    }
    if (u.jam > 0) {
      ctx.beginPath()
      ctx.arc(
        ...point(x, z, 1.1),
        Math.max(
          10,
          Math.min(32, (0.8 * h) / view.camera.position.distanceTo(view.controls.target)),
        ),
        0,
        Math.PI * 2,
      )
      ctx.strokeStyle = '#ff9f34'
      ctx.stroke()
    }
  }
}

function draw() {
  const tick = Math.ceil(time)
  for (const p of panels) {
    const { view, root, run } = p
    const { camera, controls } = view
    const d = run.data[team]
    if (!p.b || tick < p.b.tick || tick - p.b.tick > 32) p.b = seekView(run.tape, tick)
    while (p.b.tick < tick) stepView(p.b)
    if (!manual) {
      const sign = team ? -1 : 1
      const x = -40 * sign
      const k = Math.min(1, time / 85)
      const dist = Math.max(29 - 18 * k, (d.cols === 7 ? 14 : 26) / camera.aspect)
      controls.target.set(x, ground(x, 0) + 0.7, d.cols === 7 ? -0.54 * sign : 0)
      camera.position
        .copy(controls.target)
        .add(new Vector3(0, 0.92 - 0.18 * k, (0.4 + 0.27 * k) * sign).multiplyScalar(dist))
    }
    view.draw(p.b, time)
    const units = guards(p.b, team)
    marks(p, units)
    const n = units.filter((u) => u.cmd && Math.hypot(u.x - u.cmd.x, u.z - u.cmd.z) < 1.2).length
    root.querySelector('.now').textContent = tick
      ? '阵位内 ' + n + ' / 14　受阻 ' + units.filter((u) => u.jam > 0).length + ' 人'
      : '初始单排'
    root.querySelector('.arrival').textContent =
      d.settled && d.settled <= tick
        ? '第 ' + d.settled + ' 步'
        : tick === end
          ? '超过 200 步'
          : '尚未到位'
    root.querySelector('.total').textContent = run.totals[tick][team] + ' 人步'
  }
  $('#clock').textContent = tick + ' / 200 步　' + (time / hz).toFixed(2) + ' s'
  $('#time').value = tick
  $('#play').textContent = playing ? '暂停' : time === end ? '从头播放' : '播放'
}

let pending = false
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
  manual = false
  team = $('#team').selectedIndex
  const config = cases[$('#scenario').selectedIndex]
  for (const [i, p] of panels.entries()) {
    p.run = trial(config, i === 0)
    p.b = null
  }
  $('#order').textContent = JSON.stringify(panels[0].run.b.plans[team].rules[0])
  seek(Math.ceil(time))
}
$('#scenario').onchange = select
$('#team').onchange = select
$('#play').onclick = () => {
  if (playing) return seek(Math.ceil(time))
  if (time === end) seek(0)
  playing = true
  prior = performance.now()
  requestDraw()
}
$('#time').oninput = (e) => seek(Number(e.target.value))
$('#back').onclick = () => seek(Math.ceil(time) - 1)
$('#next').onclick = () => seek(Math.ceil(time) + 1)
$('#marks').onchange = requestDraw
$('#reset').onclick = () => {
  manual = false
  requestDraw()
}
select()
// Snapshot the visible replay cursors, including any seeks, for browser verification.
window.turnSnapshot = () => panels.map((p) => ({ state: report(p.b), data: p.run.data }))
