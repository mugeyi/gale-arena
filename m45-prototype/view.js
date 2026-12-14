import { Vector3 } from 'three'
import { track, reference } from '../.work/m45/curve.mjs'
const scenes = [
  ['window-A0', 20, [32, 2, -9], [3, 7, 21], 'A · 原地形', '无截地规则，原落点在飞行到期时结算。'],
  [
    'window-C11',
    20,
    [32, 2, -9],
    [3, 7, 21],
    'C1 · 正面截地',
    '弓骑与步弓先后触地。两箭原到期时均有轮廓候选。',
  ],
  ['window-C11', 27, [31, 2, -2], [1, 4, 19], '低肩越岭', '步弓 #1 的端点连线穿地，抛物线仍有 0.62 米净空。'],
  [
    'window-C11',
    302,
    [23.5, 1.4, -1],
    [12, 6, 5],
    '换位再射',
    '步弓 #0 改到侧面，重新命中。实际受击者为 #6。',
  ],
  ['pass-C11', 50, [-33, 2.2, 11], [14, 7, 7], '枪骑过坡', '坡速开启，枪骑越过侧脊，左翼步行横排同步推进。'],
  ['pass-C11', 90, [-32, 2, 4], [13, 8, 6], '横排过脊', '同一排跨过不同坡面，位置差异保留。'],
  ['volley-C11', 21, [32, 2.6, -10], [1, 11, 24], '密集齐射', '每支箭独立结算，橙色圆环标记已截地点。'],
  ['shift-C111a', 700, [30, 2, -5], [23, 17, 18], '满编提前换位', '蓝方步弓 28 秒开始换位，红方由背坡接近。'],
]
const $ = (id) => document.getElementById(id),
  ctx = $('overlay').getContext('2d')
const i = Number(location.hash.slice(1) || 1),
  [key, focus, at, offset, title, caption] = scenes[i]
for (const [j, v] of scenes.entries()) {
  const btn = document.createElement('button')
  btn.textContent = v[4]
  if (j === i) btn.className = 'active'
  btn.onclick = () => {
    if (i === j) {
      camera()
      draw(focus)
    } else {
      location.hash = j
      location.reload()
    }
  }
  $('list').append(btn)
}
const data = await (await fetch('/m45-prototype/evidence/view-' + key + '.json.gz')).json()
const { map, frames, events, arrows } = data,
  g = reference(map)
const { world } = await import('../.work/m45/' + map + '/world.js')
const view = world($('field'))
view.quality(true)
const seek = $('seek')
seek.min = frames[0].tick
seek.max = frames.at(-1).tick
let now = focus,
  playing = false,
  previous = performance.now(),
  dirty = true
function camera() {
  view.free()
  view.controls.target.set(...at)
  view.camera.position.copy(view.controls.target).add(new Vector3(...offset))
  view.controls.update()
}
function trail(a, t) {
  const cut = a.cover?.cut,
    stop = cut ? cut.n / cut.d : 1,
    N = a.end - a.start
  const f = Math.min(stop, (t - a.start) / N)
  const pt = track(a, g)
  ctx.strokeStyle = cut && f >= stop ? '#ff9f44' : '#fff1a6'
  ctx.lineWidth = 2.5
  ctx.shadowColor = '#172226'
  ctx.shadowBlur = 4
  ctx.beginPath()
  let x, y
  for (let j = 0; j <= 40; j++) {
    const p = j === 40 && cut && f >= stop ? cut : pt((f * j) / 40)
    const v = new Vector3(p.x, p.y, p.z).project(view.camera)
    if (v.z > 1 || v.z < -1) return
    x = ((v.x + 1) * innerWidth) / 2
    y = ((1 - v.y) * innerHeight) / 2
    if (j) ctx.lineTo(x, y)
    else ctx.moveTo(x, y)
  }
  ctx.stroke()
  ctx.fillStyle = ctx.strokeStyle
  ctx.beginPath()
  ctx.arc(x, y, 3.5, 0, Math.PI * 2)
  ctx.fill()
  if (cut && f >= stop) {
    ctx.beginPath()
    ctx.arc(x, y, 9, 0, Math.PI * 2)
    ctx.stroke()
  }
  if (key.startsWith('window')) {
    ctx.font = 'bold 15px "Microsoft YaHei"'
    const text = '#' + a.id + (cut && f >= stop ? '  截地' : '')
    const left = x + 10,
      top = y + (a.id === 3 ? -24 : 20)
    ctx.fillStyle = '#092023dc'
    ctx.fillRect(left - 6, top - 19, ctx.measureText(text).width + 13, 26)
    ctx.fillStyle = '#ffdf98'
    ctx.fillText(text, left, top)
  }
}
function draw(t) {
  now = Math.min(+seek.max, Math.max(+seek.min, t))
  seek.value = now
  const frame = frames[Math.ceil(now) - frames[0].tick]
  const current = arrows.filter((a) => now >= a.start && now <= (a.cover?.cut?.tick ?? a.end))
  view.draw({ ...frame, arrows: current, ruleset: 63, events: events.slice(0, frame.ne) }, now)
  ctx.canvas.width = innerWidth
  ctx.canvas.height = innerHeight
  for (const a of arrows)
    if (now >= a.start && now <= (a.cover?.cut?.tick ?? a.end) + (key.startsWith('window') ? 3 : 1))
      trail(a, now)
  $('read').textContent = (now / 20).toFixed(2) + ' 秒　·　步 ' + now.toFixed(1)
  $('terrain').textContent =
    map + '　高程 1∶1　/　已截地 ' + events.filter((e) => e[1] === 'terrain' && e[0] <= now).length
  dirty = false
}
$('title').textContent = title
$('caption').textContent = caption
view.controls.addEventListener('change', () => (dirty = true))
window.addEventListener('resize', () => (dirty = true))
function toggle() {
  playing = !playing
  if (playing && now >= +seek.max) now = +seek.min
  $('play').textContent = playing ? '暂停' : '播放'
}
$('play').onclick = toggle
seek.oninput = () => draw(+seek.value)
window.onkeydown = (e) => {
  if (['ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault()
    if (e.code === 'Space') toggle()
    else draw(now + (e.code === 'ArrowLeft' ? -1 : 1))
  }
}
function loop(t) {
  if (playing) {
    draw(now + Math.min(50, t - previous) * 0.02 * Number($('rate').value))
    if (now >= +seek.max) toggle()
  } else if (dirty) draw(now)
  previous = t
  requestAnimationFrame(loop)
}
camera()
draw(focus)
requestAnimationFrame(loop)
window.plateReady = true
