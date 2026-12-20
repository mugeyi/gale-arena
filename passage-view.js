import { Vector3 } from 'three'
import { world } from './world.js'
import { ground, report, hz } from './sim.js'
import { seekView, stepView } from './view-motion.js'
import { trial, start, end, examples, distance } from './passage-trial.js'

const $ = (s) => document.querySelector(s)
let time,
  prior,
  team,
  spec,
  playing = false,
  manual = false,
  zoom = false,
  pending = false
const panels = ['改前 · 名册', '改后 · 补位'].map((title) => {
  const root = $('template').content.firstElementChild.cloneNode(true)
  root.querySelector('h2').textContent = title
  $('section').append(root)
  const view = world(root.querySelector('canvas'))
  view.free()
  view.quality(false)
  view.controls.enableDamping = false
  return { root, view, overlay: root.querySelector('.overlay') }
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
const focus = [
  [31, '#ffcc53'],
  [23, '#6ff6e2'],
]
function marks({ overlay, view, b, run }) {
  const w = (overlay.width = overlay.clientWidth),
    h = (overlay.height = overlay.clientHeight)
  if (!$('#marks').checked) return
  const ctx = overlay.getContext('2d')
  const point = (x, z, lift = 0.1) => {
    const v = new Vector3(x, ground(x, z) + lift, z).project(view.camera)
    return [((1 + v.x) * w) / 2, ((1 - v.y) * h) / 2]
  }
  const current = (u) =>
    point(u.x + (u.px - u.x) * (b.tick - time), u.z + (u.pz - u.z) * (b.tick - time), 1)
  ctx.shadowColor = '#111'
  ctx.shadowBlur = 3
  ctx.lineWidth = 1.5
  for (const u of b.units) {
    if (!u.hp || u.team !== team || u.k !== 1 || distance(u) < 1.2) continue
    ctx.strokeStyle = focus.find(([idx]) => idx === u.idx)?.[1] ?? '#fff9'
    const dest = point(u.cmd.x, u.cmd.z)
    ctx.setLineDash([5, 4])
    ctx.beginPath()
    ctx.moveTo(...current(u))
    ctx.lineTo(...dest)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.arc(...dest, 5, 0, Math.PI * 2)
    ctx.stroke()
  }
  for (const [idx, color] of focus) {
    const u = b.units.find((u) => u.team === team && u.idx === idx)
    if (!u?.hp) continue
    const [x, y] = current(u)
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let t = spec.join - 1; t < b.tick; t++) {
      const anchor = run.frames[t].anchors[idx]
      if (anchor) ctx.lineTo(...point(...anchor))
    }
    ctx.stroke()
    const r = zoom ? 19 : 13
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#10181a'
    ctx.fillRect(x - 13, y - r - 18, 26, 18)
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.font = 'bold 14px sans-serif'
    ctx.fillText(idx, x, y - r - 4)
  }
}

function draw() {
  const tick = Math.ceil(time)
  for (const p of panels) {
    const { view, run, root } = p
    const { camera, controls } = view
    if (!p.b || p.b.tick > tick || tick - p.b.tick > 32) p.b = seekView(run.tape, tick)
    while (p.b.tick < tick) stepView(p.b)
    if (!manual) {
      const sign = team ? -1 : 1
      const x = (zoom ? -10 : -12) * sign,
        z = 0
      const dist = zoom ? Math.max(10, 21 / camera.aspect) : Math.max(18, 26 / camera.aspect)
      controls.target.set(x, ground(x, z) + 0.85, z)
      camera.position
        .copy(controls.target)
        .add(new Vector3(-0.44 * sign, 0.9, 0).multiplyScalar(dist))
    }
    view.draw(p.b, time)
    marks(p)
    const f = run.frames[tick],
      ready = run.stats.ready
    root.querySelector('.arrival').textContent =
      ready && tick >= ready
        ? ready + ' 步 · ' + ((ready - spec.join) / hz).toFixed(2) + ' s'
        : tick === end
          ? '未到齐'
          : tick < spec.join
            ? '并队前'
            : '重组中'
    root.querySelector('.total').textContent = f.jam + ' 人步'
    root.querySelector('.missing').textContent = f.off.length + ' 人'
    root.querySelector('.now').textContent = focus
      .map(
        ([idx]) =>
          idx +
          ' 号距阵位 ' +
          distance(p.b.units.find((u) => u.team === team && u.idx === idx)).toFixed(2) +
          ' m',
      )
      .join('　')
  }
  $('#clock').textContent = '第 ' + tick + ' 步　' + (time / hz).toFixed(2) + ' s'
  $('#play').textContent = playing ? '暂停' : tick === end ? '从头播放' : '播放'
  $('#time').value = tick
  for (const btn of $('#jumps').children) btn.classList.toggle('active', +btn.value === tick)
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
  time = Math.max(start, Math.min(end, t))
  draw()
}
function select() {
  spec = examples[$('#scenario').selectedIndex]
  team = $('#team').selectedIndex
  zoom = manual = false
  for (const [i, p] of panels.entries()) {
    p.run = trial(spec, i === 0, !!team)
    p.b = null
  }
  const jumps = [
    [spec.join - 1, '并队前'],
    [spec.join, '六人并入'],
  ]
  const { first, ready } = panels[1].run.stats
  jumps.push([spec.split, '六人转护卫'], [end, '守位结束'])
  if (first && first !== ready) jumps.push([first, '补位首次到齐'])
  if (ready) jumps.push([ready, '补位稳定到齐'])
  jumps.sort(([a], [b]) => a - b)
  $('#jumps').replaceChildren(
    ...jumps.map(([t, title]) => {
      const btn = document.createElement('button')
      btn.textContent = t + ' · ' + title
      btn.value = t
      btn.onclick = () => seek(t)
      return btn
    }),
  )
  $('#order').textContent = '枪兵原令　' + JSON.stringify(panels[0].run.b.plans[team].rules[9])
  $('#note').textContent =
    '战斗 V2 · 18–23 号在第 ' + spec.join + ' 步并入枪阵，第 ' + spec.split +
    ' 步转护卫。两窗比较同一组命令下的排位方式。'
  seek(spec.join)
}
$('#team').onchange = $('#scenario').onchange = select
$('#play').onclick = () => {
  if (playing) return seek(Math.ceil(time))
  if (time >= end) seek(start)
  playing = true
  prior = performance.now()
  requestDraw()
}
$('#back').onclick = () => seek(Math.ceil(time) - 1)
$('#next').onclick = () => seek(Math.ceil(time) + 1)
$('#time').oninput = (e) => seek(Number(e.target.value))
$('#marks').onchange = requestDraw
$('#reset').onclick = () => {
  manual = zoom = false
  requestDraw()
}
$('#closeup').onclick = () => {
  manual = false
  zoom = true
  requestDraw()
}
select()
window.passageSnapshot = () => panels.map((p) => ({ state: report(p.b), stats: p.run.stats }))
