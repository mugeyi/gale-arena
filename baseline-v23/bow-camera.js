// Local capture client, used by bow-film.js. Both views are real WebGL worlds.
// The recording clock is a function of the frame index, never of wall time.
import { world } from './world.js'
import { init, report, ground } from './sim.js'
import { plans, presets } from './orders.js'
import { bowDrill } from './bow-scenes.js'
import { advance } from './pose-scenes.js'
import { archerOffset, focusHeight } from './archer-camera.js'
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
let a, b, c, anchor
const match = () => (c.wheel ? init(17, plans[2], plans[2], presets.mounted, presets.mounted) : init(17))
window.openChapter = async (info) => {
  c = info
  if (c.id != null) {
    a = match()
    b = null
    const frame = advance(match(), c.mark)
    anchor = archerOffset(frame.units[c.id], frame.units)
    page(left, W)
  } else {
    a = bowDrill(2)
    b = bowDrill(4)
    page(left, W / 2 - 2)
    page(right, W / 2 - 2)
  }
}
const where = (u, sim, t) => ({
  x: u.x + (sim.tick - t) * ((u.px ?? u.x) - u.x),
  z: u.z + (sim.tick - t) * ((u.pz ?? u.z) - u.z),
})
const title = (u) => (u.k === 2 ? '弓手' : '弓骑兵')
const easing = (v) => v * v * (3 - 2 * v)
function stage(v, sim, t, sweep, offset) {
  advance(sim, t)
  const u = sim.units[c.id ?? 0],
    foot = u.k === 2
  const { x, z } = where(u, sim, t)
  const lab = c.id == null
  let tx = x,
    tz = z,
    y = ground(x, z) + focusHeight(u)
  let eye
  if (lab) {
    const reverse = c.axis === 2
    const distance = (foot ? 3.84 : 5.07) * (1.04 - 0.07 * sweep)
    const angle = (reverse ? Math.PI : 0) + c.arc[0] + (c.arc[1] - c.arc[0]) * sweep
    tx += c.shift
    if (c.axis === 3) y += foot ? 0.014 : 0.055
    else y -= foot ? 0.012 : 0.215
    eye = [distance * Math.sin(angle), distance * (c.elev + 0.018 * sweep), distance * Math.cos(angle)]
  } else if (c.wheel) {
    eye = [1.48 - 0.52 * sweep, 2.42, 3.16]
    y += 0.08
  } else {
    const d = 1.15 - 0.18 * sweep
    eye = [anchor.x * d, anchor.y * d, anchor.z * d]
  }
  v.controls.target.set(tx, y, tz)
  v.camera.position.set(tx + eye[0], y + eye[1], tz + eye[2])
  v.controls.update()
  v.draw(sim, t)
  g.drawImage(v.renderer.domElement, offset, y0)
  const width = lab ? W / 2 - 2 : W
  const fade = g.createLinearGradient(0, y0 + h - 134, 0, y0 + h)
  fade.addColorStop(0, 'rgba(7,15,19,0)')
  fade.addColorStop(1, 'rgba(7,15,19,.88)')
  rect(offset, y0 + h - 134, width, 134, fade)
  const hit = sim.events.findLast(
    (e) => e[0] <= t && e[0] > t - 6 && (e[2] === u.id || e[3] === u.id) && e[4],
  )
  const last = sim.events.findLast(
    (e) =>
      e[0] <= t && e[0] > t - 6 && e[2] === u.id && ['fire', 'sword-ready', 'bow-ready'].includes(e[1]),
  )
  let tag = rideLabel(u)
  if (last)
    tag = { fire: '放箭', 'sword-ready': foot ? '大剑就绪' : '剑盾就绪', 'bow-ready': '回弓就绪' }[
      last[1]
    ]
  if (hit && hit[2] === u.id && hit[1].startsWith('cut'))
    tag = hit[1].endsWith('block') ? '斩击 · 对方格挡' : '斩击命中'
  else if (hit && hit[3] === u.id && hit[1].endsWith('block')) tag = '小盾格挡'
  line((lab ? '' : '#' + u.id + '  ') + title(u), offset + 46, 921, 34, chalk, 700)
  const l = lab ? offset + (foot ? 161 : 192) : offset + 257
  rect(l, 906, 2, 28, '#fff7')
  line(tag, l + 30, 922, 29, gold, 600)
  if (!lab)
    line(
      '赤旌  ' +
        sim.units.filter((x) => x.hp && !x.team).length +
        '      /      ' +
        sim.units.filter((x) => x.hp && x.team).length +
        '  苍羽',
      W - 44,
      922,
      26,
      chalk,
      600,
      'right',
    )
  else if (!foot)
    line(
      u.buckler ? '小盾生效' : '无小盾防护',
      offset + width - 40,
      921,
      22,
      u.buckler ? blue : muted,
      500,
      'right',
    )
}
window.filmFrame = ({ frame, total, tick, progress }) => {
  rect(0, 0, W, H, ink)
  stage(left, a, tick, easing(progress), 0)
  if (b) stage(right, b, tick, easing(progress), W / 2 + 2)
  rect(0, y0 - 2, W, 2, '#b6915b')
  rect(0, y0 + h, W, 2, '#b6915b')
  line('长风隘', 46, 50, 38, gold, 700, 'left', 'SimSun')
  rect(201, 34, 2, 30, '#b7c2bb69')
  line(c.title, 238, 50, 33, chalk, 600)
  line(c.id == null ? '同指令对照' : '50 对 50     /     种子 17', W - 310, 51, 24, muted, 500, 'right')
  line(zero(c.index + 1) + '  /  ' + zero(c.total), W - 45, 50, 32, gold, 600, 'right', 'Consolas')
  line(c.caption, 46, 1024, 27, chalk)
  line(timer(tick), W - 265, 1024, 29, muted, 500, 'right', 'Consolas')
  line(c.rate + '×', W - 46, 1024, 33, gold, 600, 'right', 'Consolas')
  rect(0, H - 5, W, 5, '#374a4b')
  rect(0, H - 5, (W * (frame + 1)) / total, 5, gold)
  return surface.toDataURL('image/jpeg', 0.95).split(',')[1]
}
window.proof = () => (b ? [report(a), report(b)] : [report(a)])
