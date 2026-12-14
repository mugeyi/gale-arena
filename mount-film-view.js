// Local capture client, used by mount-film.js. Both views are real WebGL worlds.
// The recording clock is a function of the frame index, never of wall time.
import { world } from './world.js'
import { init, report, ground } from './sim.js'
import { plans, labels } from './orders.js'
import { mountDrill } from './mount-scenes.js'
import { advance } from './pose-scenes.js'
import { riderLens } from './mount-camera.js'
import { Vector3 } from 'three'
import { departure, followHeight } from './dismount-motion.js'
import { renderFraction } from './view-motion.js'
import { rideLabel } from './riding-display.js'
const W = 1920,
  H = 1080,
  y0 = 97,
  h = 875
const surface = document.createElement('canvas')
surface.width = W
surface.height = H
const g = surface.getContext('2d', { alpha: false })
const left = world()
document.body.prepend(document.createElement('canvas'))
const right = world()
const ink = '#0d191d',
  gold = '#edc583',
  chalk = '#f2ead9',
  muted = '#b3c4c4',
  blue = '#a7dcdd'
function rect(x, y, w, h, c) {
  g.fillStyle = c
  g.fillRect(x, y, w, h)
}
function line(msg, x, y, size, color = chalk, weight = 500, align = 'left', font = 'Microsoft YaHei') {
  g.textAlign = align
  g.textBaseline = 'middle'
  g.fillStyle = color
  g.font = weight + ' ' + size + 'px "' + font + '",sans-serif'
  g.fillText(msg, x, y)
}
const timer = (t) => (t / 20).toFixed(2) + ' s'
const zero = (n) => String(n).padStart(2, '0')
function page(v, width) {
  v.free()
  v.renderer.setPixelRatio(1)
  v.renderer.setSize(width, h, false)
  v.camera.aspect = width / h
  v.camera.updateProjectionMatrix()
}
let a, b, c
const easing = (t) => t * t * (3 - 2 * t)
function scene(sim, delay, width, v) {
  page(v, width)
  return { sim, delay, width, v, lens: riderLens(), last: -1, tick: -1 }
}
window.openChapter = (info) => {
  c = info
  const w = c.pair ? W / 2 - 2 : W
  a = scene(c.name ? mountDrill(c.name) : init(17, plans[0], plans[c.other]), 0, w, left)
  b = c.pair ? scene(mountDrill(c.pair), c.delay, w, right) : null
}
function status(sim, u) {
  const t = sim.tick,
    m = sim.mounts[u.mount]
  const recent = sim.events.findLast(
    (e) => e[0] > t - 6 && e[2] === u.id && (e[4] || e[7] || e[1] === 'fire'),
  )
  let tag = rideLabel(u)
  if (!u.hp) tag = m.loose ? '骑手阵亡 · 无主马离场' : u.k === 5 ? '主帅阵亡 · 赤旌胜' : '人员阵亡'
  else if (u.fall && !u.up)
    tag = (t - u.fall < 11 ? '离鞍' : t - u.fall < 17 ? '落地' : '起身中') + '  ' + timer(u.stand - t)
  else if (recent) {
    const k = recent[1]
    if (k === 'fire') tag = '放箭'
    else if (k.startsWith('charge')) tag = '冲锋接敌'
    else if (k === 'checked') tag = '枪阵拦下'
    else if (!k.startsWith('arrow')) tag = k.endsWith('-block') ? '对手格挡' : '近战命中'
  }
  return {
    tag,
    hp: u.hp,
    cap: u.capacity,
    h: m.hp,
    hCap: m.capacity,
    loose: !!m.loose,
    speed: Math.hypot(u.vx, u.vz),
    riding: u.mounted,
    title: (c.id ? '#' + u.id + '  ' : '') + labels[u.k],
  }
}
function frameAt(ch, t) {
  const { sim, lens } = ch,
    id = c.id ?? 0
  // The interpolated pose needs the next step. Labels use the last
  // completed step, including during slow playback and the final shot.
  const floor = Math.floor(t + 1e-7)
  if (floor > ch.tick) {
    advance(sim, floor)
    ch.status = status(sim, sim.units[id])
    ch.tick = floor
  }
  advance(sim, t)
  const u = sim.units[id]
  if (c.id != null) {
    const now = Math.min(t, sim.tick)
    ch.pose = lens(sim, now, u, ch.last < 0 ? 0 : now - ch.last)
    ch.last = now
  }
}
function meter(x, y, label, n, cap, accent, loose) {
  const value = loose ? '离场' : n + ' / ' + cap
  line(label, x, y - 8, 21, muted)
  line(value, x + 168, y - 8, 21, chalk, 600, 'right', loose ? 'Microsoft YaHei' : 'Consolas')
  rect(x, y + 13, 168, 5, '#e8f1f037')
  if (!loose && n > 0) rect(x, y + 13, Math.round((168 * n) / cap), 5, accent)
}
function stage(ch, tick, sweep, offset) {
  const { sim, v, delay, width } = ch
  const t = tick + delay
  if (c.id != null && ch.last !== -1 && t - ch.last > 1 && !sim.result) {
    for (let n = Math.floor(ch.last) + 1; n < t; n++) frameAt(ch, n)
  }
  frameAt(ch, t)
  const shown = Math.min(t, sim.tick),
    id = c.id ?? 0
  const u = sim.units[id]
  if (c.id != null) {
    v.controls.target.copy(ch.pose.aim)
    v.camera.position.copy(ch.pose.aim).add(ch.pose.offset)
  } else {
    const f = renderFraction(u, sim, shown)
    const x = u.x + (1 - f) * ((u.px ?? u.x) - u.x),
      z = u.z + (1 - f) * ((u.pz ?? u.z) - u.z)
    const opening = c.index === 0 ? 1 - easing(Math.max(0, Math.min(1, (shown - 22) / 14))) : 0
    const y =
      ground(x, z) +
      followHeight(u, shown, u.k === 4 ? 1.68 : 1.48) +
      0.46 * opening +
      (c.pair ? 0.11 : 0)
    const angle = c.arc[0] + sweep * (c.arc[1] - c.arc[0])
    const span = c.eye * (1.05 - 0.112 * sweep + 0.096 * opening + (c.pair ? 0.035 : 0))
    const tx = x + c.shift
    v.controls.target.set(tx, y, z)
    v.camera.position.set(tx + span * Math.sin(angle), y + c.lift, z - span * Math.cos(angle))
  }
  v.controls.update()
  v.draw(sim, shown, t - shown)
  g.drawImage(v.renderer.domElement, offset, y0)
  const fade = g.createLinearGradient(0, y0 + h - 175, 0, y0 + h)
  fade.addColorStop(0, 'rgba(7,15,19,0)')
  fade.addColorStop(0.72, 'rgba(7,15,19,.80)')
  fade.addColorStop(1, 'rgba(7,15,19,.97)')
  rect(offset, y0 + h - 175, width, 175, fade)
  const s = ch.status
  if (c.id && s.hp > 0) {
    const f = renderFraction(u, sim, shown)
    const x = u.x + (1 - f) * ((u.px ?? u.x) - u.x),
      z = u.z + (1 - f) * ((u.pz ?? u.z) - u.z)
    const air = departure(sim, u, shown, 0)
    const pos = new Vector3(x, ground(x, z) + (air ? air.y + 1.18 : u.fall ? 2.09 : 2.85), z)
    if (air) {
      const c = u.sign * Math.cos(u.a),
        s = u.sign * Math.sin(u.a)
      pos.x += c * air.tx - s * air.tz
      pos.z += s * air.tx + c * air.tz
    }
    pos.project(v.camera)
    const px = Math.round((1 + pos.x) * width * 0.5),
      py = Math.max(49, Math.round((1 - pos.y) * h * 0.5)) + y0
    g.save()
    g.translate(px, py)
    g.strokeStyle = gold
    g.lineWidth = 1.25
    g.fillStyle = '#0a181ce0'
    g.beginPath()
    g.roundRect(-32, -40, 64, 31, 6)
    g.fill()
    g.stroke()
    line('#' + u.id, 0, -24, 20, gold, 650, 'center', 'Consolas')
    g.fillStyle = gold
    g.beginPath()
    g.moveTo(-7, -9)
    g.lineTo(7, -9)
    g.lineTo(0, 0)
    g.closePath()
    g.fill()
    g.restore()
  }
  const x = offset + 34,
    y = 918
  line(s.title, x, y, 32, chalk, 700)
  const left = x + (c.id ? 231 : 139)
  rect(left - 12, y - 14, 2, 28, '#fff6')
  line(s.tag, left + 14, y, c.pair ? 25 : 29, gold, 600)
  if (!c.pair && s.riding) {
    line(s.speed.toFixed(2) + ' m/s', W / 2, y, 31, blue, 600, 'center', 'Consolas')
  }
  meter(offset + width - 417, 918, '人员', s.hp, s.cap, gold, false)
  meter(offset + width - 211, 918, '坐骑', s.h, s.hCap, blue, s.loose)
}
window.filmFrame = ({ frame, total, tick, progress }) => {
  rect(0, 0, W, H, ink)
  stage(a, tick, easing(progress), 0)
  if (b) stage(b, tick, easing(progress), W / 2 + 2)
  rect(0, y0 - 2, W, 2, '#b6915b')
  rect(0, y0 + h, W, 2, '#b6915b')
  line('长风隘', 46, 50, 38, gold, 700, 'left', 'SimSun')
  rect(201, 34, 2, 30, '#b7c2bb69')
  line(c.title, 238, 50, 33, chalk, 600)
  line(
    c.id == null ? (c.pair ? '对齐离鞍时刻' : '交锋近看') : '50 对 50     /     种子 17',
    W - 310,
    51,
    24,
    muted,
    500,
    'right',
  )
  line(zero(c.index + 1) + '  /  ' + zero(c.total), W - 45, 50, 32, gold, 600, 'right', 'Consolas')
  line(c.caption, 46, 1024, 27, chalk)
  const clock = c.pair
    ? timer(tick - (c.name === 'commander' ? 139 : 67))
    : timer(Math.min(tick, a.sim.tick))
  line(clock, W - 265, 1024, 29, muted, 500, 'right', 'Consolas')
  line(c.rate + '×', W - 46, 1024, 33, gold, 600, 'right', 'Consolas')
  rect(0, H - 5, W, 5, '#374a4b')
  rect(0, H - 5, (W * (frame + 1)) / total, 5, gold)
  return surface.toDataURL('image/jpeg', 0.95).split(',')[1]
}
window.proof = () => (b ? [report(a.sim), report(b.sim)] : [report(a.sim)])
