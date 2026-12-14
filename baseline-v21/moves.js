import { Vector3 } from 'three'
import { world } from './world.js'
import { clips, advance, duel } from './pose-scenes.js'
import { ground, clamp } from './sim.js'
const $ = (s) => document.querySelector(s)
const v = world()
v.free()
v.quality(true)
const modes = [
  { k: 1, label: '枪兵', clips: { foot: '迎面', tight: '贴身', advance: '有纵深' } },
  { k: 3, label: '枪骑兵', clips: { horse: '接敌', halt: '受阻后', charge: '冲锋' } },
  {
    k: 0,
    label: '刀盾兵',
    clips: { shield: '首次交锋', second: '第二次', third: '第三次', open: '未格挡' },
  },
]
const inputs = $('#scrub'),
  track = $('.track')
const before = 144,
  length = 270
const running = 'M5 4h5v16H5zM14 4h5v16h-5z'
const paused = 'M6 3 21 12 6 21z'
let c,
  b,
  playing = true,
  rate = 0.5,
  angle = 0,
  high = true,
  frame = 0,
  last = 0,
  prior
function mark(root, value) {
  for (const el of $(root).children) el.setAttribute('aria-pressed', String(el.value === String(value)))
}
function choice(selector, value, label, select) {
  const el = document.createElement('button')
  el.type = 'button'
  el.textContent = label
  el.value = value
  el.onclick = select
  $(selector).append(el)
}
function play(on) {
  playing = on
  $('#mark').setAttribute('d', playing ? running : paused)
  $('#toggle').setAttribute('aria-label', playing ? '暂停' : '继续')
}
function setAngle(index) {
  angle = index
  prior = null
  for (const el of $('#angles').children)
    el.setAttribute('aria-pressed', String(+el.dataset.angle === index))
}
function setRate(r) {
  rate = r
  for (const el of $('#rates').children) el.setAttribute('aria-pressed', String(+el.dataset.rate === r))
}
function select(name, hold = !playing) {
  c = clips.find((v) => v.name === name && v.id === undefined) ?? clips[0]
  const mode = modes.find((m) => m.k === c.k)
  $('#modes').replaceChildren()
  for (const [key, label] of Object.entries(mode.clips)) choice('#modes', key, label, () => select(key))
  mark('#modes', c.name)
  mark('#roles', mode.k)
  const snapshot = advance(duel(c), c.tick)
  const event = snapshot.events.find((e) => e[0] === c.tick && e[2] === 0)
  $('#chapter').textContent = c.title
  $('#versus').textContent = '赤旌 ' + mode.label + '　/　苍羽 ' + (c.target === 2 ? '弓手' : '刀盾兵')
  $('#event').textContent = event?.[1].includes('block')
    ? '格挡'
    : event?.[1] === 'charge'
      ? '冲锋命中'
      : '命中'
  history.replaceState(null, '', '#' + c.name)
  b = duel(c)
  if (!hold) frame = 0
  prior = null
  last = 0
  play(!hold)
}
function locate(n) {
  play(false)
  frame = clamp(Math.round(n), 0, length)
}
function step(d) {
  locate(frame + d)
}
for (const m of modes) choice('#roles', m.k, m.label, () => select(Object.keys(m.clips)[0]))
for (const el of $('#rates').children) el.onclick = () => setRate(+el.dataset.rate)
for (const el of $('#angles').children) el.onclick = () => setAngle(+el.dataset.angle)
$('#toggle').onclick = () => play(!playing)
$('#restart').onclick = () => {
  frame = 0
  play(true)
}
$('#impact').onclick = () => locate(before)
$('#next').onclick = () => step(1)
$('#prev').onclick = () => step(-1)
$('#quality').onclick = () => {
  high = !high
  v.quality(high)
  $('#quality').textContent = high ? '精细' : '流畅'
  $('#quality').setAttribute('aria-pressed', String(high))
}
inputs.oninput = () => locate(+inputs.value)
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  if (e.code === 'Space') play(!playing)
  else if (e.code === 'ArrowLeft') step(-1)
  else if (e.code === 'ArrowRight') step(1)
  else if (e.code === 'KeyH') document.body.classList.toggle('clean')
  else if (e.code === 'KeyR') $('#restart').click()
  else if (e.code === 'KeyV') setAngle((angle + 1) % 3)
  else if (e.code === 'Escape') document.body.classList.remove('clean')
  else return
  e.preventDefault()
})
addEventListener('resize', () => {
  prior = null
})
function center(t) {
  const u = b.units[0],
    m = c.k === 3
  const x = u.x + (b.tick - t) * ((u.px ?? u.x) - u.x)
  const z = u.z + (b.tick - t) * ((u.pz ?? u.z) - u.z)
  const pivot = new Vector3(x + (m ? 0.78 : c.k === 1 ? 0.76 : 0.42), ground(x, z) + (m ? 1.36 : 1.016), z)
  if (!prior) {
    // Centre the action between the tabs and the transport controls.
    // Measure the actual overlays only at camera resets or viewport changes.
    const top = $('#modes').getBoundingClientRect().bottom
    const bottom = $('main').getBoundingClientRect().top || innerHeight
    const available = Math.max(150, bottom - top - 15)
    const y = (innerHeight - top - bottom) / 2
    v.camera.setViewOffset(innerWidth, innerHeight, 0, y, innerWidth, innerHeight)
    const d =
      (m ? 6.12 : c.k === 1 ? 5.16 : 4.28) *
      Math.max(
        0.88,
        (0.654 * innerHeight) / available,
        (m ? 1.42 : c.k === 1 ? 1.31 : 1.05) / v.camera.aspect,
      )
    const [a, h, z] = [
      [0.062, 0.114, 1],
      [-0.56, 0.332, 0.91],
      [0.104, 1.19, 0.49],
    ][angle]
    v.controls.target.copy(pivot)
    v.camera.position.set(a * d, h * d, z * d).add(pivot)
    v.controls.update()
  } else {
    const delta = pivot.clone().sub(prior)
    v.camera.position.add(delta)
    v.controls.target.add(delta)
  }
  prior = pivot
}
function update(now) {
  if (playing && last) {
    frame += Math.min(125, now - last) * 0.12 * rate
    if (frame >= length) frame %= length
  }
  last = now
  const t = c.tick + (frame - before) / 6
  if (Math.ceil(t) < b.tick) b = duel(c)
  advance(b, t)
  center(t)
  v.draw(b, t)
  inputs.value = Math.round(frame)
  const pos = (100 * frame) / length,
    hit = (100 * before) / length
  track.style.setProperty('--p', pos + '%')
  track.style.setProperty('--hit', hit + '%')
  const dt = (frame - before) / 120
  $('#timing').textContent =
    Math.abs(dt) < 0.004 ? '接触时刻' : (dt < 0 ? '接触前 ' : '接触后 ') + Math.abs(dt).toFixed(3) + ' 秒'
  requestAnimationFrame(update)
}
setRate(0.5)
setAngle(0)
select(location.hash.slice(1), false)
addEventListener('hashchange', () => select(location.hash.slice(1)))
requestAnimationFrame(update)
