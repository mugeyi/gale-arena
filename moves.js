import { Vector3 } from 'three'
import { world } from './world.js'
import { advance } from './pose-scenes.js'
import { chapters, practice } from './ride-scenes.js'
import { bowDrill, bowChapters } from './bow-scenes.js'
import { mountDrill, mountChapters, mountCaption } from './mount-scenes.js'
import { labels } from './orders.js'
const clips = [...chapters, ...bowChapters(), ...mountChapters()]
const duel = (c) => (c.mount ? mountDrill(c.name) : c.keys ? bowDrill(c.k) : practice(c))
import { ridingHud } from './riding-display.js'
const showRide = ridingHud()
import { ground, clamp } from './sim.js'
const $ = (s) => document.querySelector(s)
const v = world()
v.free()
v.quality(true)
const modes = [
  { k: 1, label: '枪兵', clips: { foot: '迎面', tight: '贴身', advance: '有纵深' } },
  {
    k: 3,
    label: '枪骑兵',
    clips: { charge: '起跑', wheel: '转向', horse: '接敌', halt: '换剑', return: '回枪' },
  },
  {
    k: 0,
    label: '刀盾兵',
    clips: { shield: '首次交锋', second: '第二次', third: '第三次', open: '未格挡' },
  },
  { k: 2, label: '弓手', clips: { bow: '收弓', 'bow-cut': '双手还击', 'bow-back': '回弓' } },
  { k: 4, label: '弓骑兵', clips: { rider: '收弓', 'rider-cut': '剑盾还击', 'rider-back': '回弓' } },
  {
    k: 6,
    label: '人马',
    clips: { unseat: '持枪', sidearm: '剑盾', groundbow: '步射', commander: '主帅', loose: '离场' },
  },
]
const inputs = $('#scrub'),
  track = $('.track')
let before = 144,
  length = 270
const running = 'M5 4h5v16H5zM14 4h5v16h-5z'
const paused = 'M6 3 21 12 6 21z'
let c,
  b,
  playing = true,
  rate = 0.5,
  rateChosen = false,
  markerEvent = '',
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
  const atMarker = Math.abs(frame - before) < 0.5
  const fraction = frame / length
  c = clips.find((v) => v.name === name && v.id === undefined) ?? clips[0]
  before = c.before ?? 144
  length = c.length ?? 270
  inputs.max = length
  frame = atMarker ? before : Math.round(length * fraction)
  const rider = c.mount || c.k === 3 || c.k === 4
  document.body.classList.toggle('paired', !!c.mount)
  const cued = !!c.cueTick
  if (!rateChosen) setRate(rider && !c.keys && !c.mount ? 1 : 0.5)
  $('#cue').hidden = $('#cueMark').hidden = !cued
  $('#distance').hidden = !!c.mount || !cued || c.name === 'wheel' || c.name === 'return'
  if (cued) {
    $('#cue').textContent = c.cueLabel
    $('#cue').title = '定位' + c.cueLabel + ' · ' + (c.cueTick / 20).toFixed(2) + ' 秒'
    $('#cueMark').style.left = (c.cueFrame / length) * 100 + '%'
  }
  document.querySelector('[data-angle="3"]').hidden = !rider
  if (!rider && angle === 3) setAngle(0)
  const mode = modes.find((m) => m.k === (c.mount ? 6 : c.k))
  $('#modes').replaceChildren()
  for (const [key, label] of Object.entries(mode.clips)) choice('#modes', key, label, () => select(key))
  mark('#modes', c.name)
  mark('#roles', mode.k)
  const snapshot = advance(duel(c), c.tick)
  const event = snapshot.events.find((e) => e[0] === c.tick && e[2] === 0)
  $('#chapter').textContent = c.title
  $('#versus').textContent = c.mount
    ? '赤旌 ' + labels[c.k] + '　/　苍羽 ' + labels[c.defender]
    : c.name === 'wheel'
      ? '赤旌 枪骑兵'
      : '赤旌 ' + mode.label + '　/　苍羽 ' + (c.target === 2 ? '弓手' : '刀盾兵')
  $('#target').textContent = c.tag ?? '接触'
  $('.track b').title = (c.tag ?? '接触') + '时刻'
  markerEvent = c.keys
    ? c.tag === '接触'
      ? event?.[1].includes('block')
        ? '格挡'
        : '命中'
      : c.tag
    : c.tag
      ? c.tag === '转向'
        ? '机动'
        : '恢复长枪'
      : event?.[1].includes('block')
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
for (const el of $('#rates').children)
  el.onclick = () => {
    rateChosen = true
    setRate(+el.dataset.rate)
  }
for (const el of $('#angles').children) el.onclick = () => setAngle(+el.dataset.angle)
$('#toggle').onclick = () => play(!playing)
$('#restart').onclick = () => {
  frame = 0
  play(true)
}
$('#cue').onclick = () => locate(c.cueFrame)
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
  else if (e.code === 'KeyV') setAngle((angle + 1) % (c.mount || c.k === 3 || c.k === 4 ? 4 : 3))
  else if (e.code === 'Escape') document.body.classList.remove('clean')
  else return
  e.preventDefault()
})
addEventListener('resize', () => {
  prior = null
})
function center(t) {
  const u = b.units[0],
    m = c.mount || c.k === 3 || c.k === 4
  const x = u.x + (b.tick - t) * ((u.px ?? u.x) - u.x)
  const z = u.z + (b.tick - t) * ((u.pz ?? u.z) - u.z)
  const close = ['return', 'halt'].includes(c.name) || c.k === 4
  const pivot = new Vector3(
    x +
      (c.keys
        ? c.name.endsWith('-cut')
          ? 0.48
          : 0.13
        : m
          ? close
            ? 0.12
            : c.name === 'wheel'
              ? 0.15
              : 0.65
          : c.k === 1
            ? 0.76
            : 0.42),
    ground(x, z) + (m ? 1.7 : c.k === 2 ? 1.17 : 1.016),
    z,
  )
  if (c.mount) {
    const a = clamp((t - c.exit) / 13, 0, 1)
    const w = a * a * (3 - 2 * a)
    pivot.x = x + (c.loose ? 0.09 + 0.49 * w : 0.22)
    pivot.y = ground(x, z) + 1.44 - (c.loose ? 0.49 : 0.53) * w
    pivot.z = z + 0.35 * w
  }
  if (!prior) {
    // Centre the action between the tabs and the transport controls.
    // Measure the actual overlays only at camera resets or viewport changes.
    const top = $('#modes').getBoundingClientRect().bottom
    const bottom = $('main').getBoundingClientRect().top || innerHeight
    const available = Math.max(150, bottom - top - 15)
    const y = (innerHeight - top - bottom) / 2
    v.camera.setViewOffset(innerWidth, innerHeight, 0, y, innerWidth, innerHeight)
    const d =
      (c.mount
        ? 6.52
        : c.keys
          ? c.k === 2
            ? 5.72
            : 7.38
          : m
            ? close
              ? 7.74
              : 7.24
            : c.k === 1
              ? 5.16
              : 4.28) *
      Math.max(
        0.88,
        (0.654 * innerHeight) / available,
        (c.mount ? 0.985 : c.keys ? (m ? 0.825 : 0.72) : m ? 1.42 : c.k === 1 ? 1.31 : 1.05) /
          v.camera.aspect,
      )
    const [a, h, z] = (
      c.mount
        ? [
            [0.045, 0.241, -1],
            [-0.58, 0.42, -0.86],
            [0.175, 1.105, -0.49],
            [-0.41, 0.38, 0.98],
          ]
        : [
            [0.062, 0.114, 1],
            [-0.56, 0.332, 0.91],
            [0.104, 1.19, 0.49],
            [0.52, 0.18, -0.96],
          ]
    )[angle]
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
function archeryCaption(t) {
  const { shoot, draw, armed, cut, second, stow, bow, again } = c.keys
  const name = c.k === 2 ? '大剑' : '剑盾'
  if (t < shoot) return '拉弓'
  if (t < draw) return '首发'
  if (t < armed) return c.k === 2 ? '收弓拔剑' : '收弓取盾'
  if (t < cut) return name + '就绪'
  if (t < second) return '首次还击'
  if (t < stow) return '再次还击'
  if (t < bow) return '收剑回弓'
  if (t < again) return '再拉弓'
  return '恢复射击'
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
  showRide(b.units[0], b)
  const caption = c.mount
    ? mountCaption(c, t, b)
    : c.keys
      ? archeryCaption(t)
      : t >= c.tick
        ? markerEvent
        : c.name === 'return'
          ? '脱离中'
          : c.name === 'wheel'
            ? '直行'
            : c.name === 'halt'
              ? t >= c.cueTick
                ? '近战'
                : '接敌'
              : c.k === 3
                ? '接近中'
                : '交锋前'
  if ($('#event').textContent !== caption) $('#event').textContent = caption
  if (c.mount) {
    const m = b.mounts[0],
      u = b.units[0]
    $('#seatHP').textContent = u.hp + ' / ' + u.capacity
    $('#horseHP').textContent = m.loose ? '无主' : m.hp + ' / ' + m.capacity
    $('#lifebars').style.setProperty('--human', u.hp / u.capacity)
    $('#lifebars').style.setProperty('--horse', m.loose ? 0 : m.hp / m.capacity)
  } else if (!$('#distance').hidden) {
    const [u, , v] = b.units
    const at = (a, k) => a[k] + (b.tick - t) * ((a['p' + k] ?? a[k]) - a[k])
    const gap = Math.hypot(at(u, 'x') - at(v, 'x'), at(u, 'z') - at(v, 'z'))
    $('#distance').textContent = '相距 ' + gap.toFixed(1) + ' m'
  }
  inputs.value = Math.round(frame)
  const pos = (100 * frame) / length,
    hit = (100 * before) / length
  track.style.setProperty('--p', pos + '%')
  track.style.setProperty('--hit', hit + '%')
  const dt = (frame - before) / 120
  $('#timing').textContent =
    (c.tag ?? '接触') +
    (Math.abs(dt) < 0.004 ? '时刻' : (dt < 0 ? '前 ' : '后 ') + Math.abs(dt).toFixed(3) + ' 秒')
  requestAnimationFrame(update)
}
setAngle(0)
select(location.hash.slice(1), false)
addEventListener('hashchange', () => select(location.hash.slice(1)))
requestAnimationFrame(update)
