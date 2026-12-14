// Loaded only by ride-film.js. Two independent WebGL worlds, one recording clock.
// The frozen imports below are resolved inside the local capture context.
import { world } from './world.js'
import { queueReplays } from './ride-compare.js'
import { ground, init, report } from './sim.js'
import { advance } from './pose-scenes.js'
import { chapters, practice } from './ride-scenes.js'
import { rideLabel } from './riding-display.js'
import { world as original } from './baseline-v21/world.js'
import * as previous from './baseline-v21/pose-scenes.js'
import { report as priorReport } from './baseline-v21/sim.js'
const old = original()
document.body.prepend(document.createElement('canvas'))
const current = world()
const W = 1600,
  H = 900,
  margin = 90,
  base = H - margin
const canvas = document.createElement('canvas')
canvas.width = W
canvas.height = H
const context = canvas.getContext('2d', { alpha: false })
const gold = '#e8c484',
  ink = '#10191c',
  pale = '#eae9dc',
  faded = '#a7babc'
function size(v, width) {
  v.free()
  v.renderer.setSize(width, H - 2 * margin, false)
  v.camera.aspect = width / (H - 2 * margin)
  v.camera.updateProjectionMatrix()
}
function box(x, y, w, h, color) {
  context.fillStyle = color
  context.fillRect(x, y, w, h)
}
function text(value, x, y, size, color = pale, strong = false, align = 'left', digits = false) {
  context.fillStyle = color
  context.font =
    (strong ? 'bold ' : '') + size + 'px ' + (digits ? 'Consolas' : '"Microsoft YaHei", sans-serif')
  context.textAlign = align
  context.textBaseline = 'middle'
  context.fillText(value, x, y)
}
let b, a, clip, segment, index, queue, control
window.startTake = (s) => {
  index = s.index
  segment = s
  if (s.queue) {
    queue = queueReplays()
    if (!control) {
      document.body.prepend(document.createElement('canvas'))
      control = world()
    }
    a = queue.old
    b = queue.current
    size(control, 800)
    size(current, 800)
    return
  }
  clip = chapters.find((c) => c.name === segment.name)
  b = s.group ? init(17) : practice(clip)
  if (s.compare) a = previous.duel(clip)
  size(current, s.compare ? 800 : 1600)
  if (s.compare) size(old, 800)
}
function queueLabel(v, x, z, t, offset, before) {
  const path = queue.path[before ? 0 : 1],
    col = before ? '#faf2dd' : '#ffcd66'
  const projected = (x, z, height) => {
    const pt = v.controls.target
      .clone()
      .set(x, ground(x, z) + height, z)
      .project(v.camera)
    return [offset + 400 * (1 + pt.x), margin + ((H - 2 * margin) / 2) * (1 - pt.y)]
  }
  const marker = projected(x, z, 2.6)
  context.save()
  context.beginPath()
  context.rect(offset, margin, 800, H - 2 * margin)
  context.clip()
  if (path.length) {
    context.beginPath()
    for (const point of path.slice(0, -1)) context.lineTo(...projected(point.x, point.z, 1.35))
    context.lineTo(...projected(x, z, 1.35))
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.strokeStyle = 'rgba(16,25,28,0.88)'
    context.lineWidth = 6
    context.stroke()
    context.strokeStyle = col
    context.lineWidth = 3
    context.stroke()
  }
  context.translate(...marker)
  context.beginPath()
  context.moveTo(-10, -9)
  context.lineTo(10, -9)
  context.lineTo(0, 3)
  context.closePath()
  context.strokeStyle = ink
  context.lineWidth = 4
  context.stroke()
  context.fillStyle = col
  context.fill()
  box(-26, -35, 52, 25, ink)
  text('#87', 0, -22, 19, col, true, 'center', true)
  context.restore()
  if (t < queue.origin) {
    text('双翼奔袭 对 依阵回射', offset + 372, base + 44, 21, pale)
    text('种子 17', offset + 765, base + 44, 21, col, true, 'right')
  } else {
    const distance = Math.hypot(x - path[0].x, z - path[0].z)
    text('距 7.45 秒时的位置', offset + 373, base + 44, 21, pale)
    text(distance.toFixed(2) + ' m', offset + 765, base + 44, 26, col, true, 'right', true)
  }
}
function render(v, state, t, offset, before = false) {
  const u = state.units[segment.id ?? 0]
  const f = state.tick - t
  const x = u.x + f * ((u.px ?? u.x) - u.x)
  const z = u.z + f * ((u.pz ?? u.z) - u.z)
  let [cx, cz, up, y, dx, dz] = segment.camera
  if (segment.name === 'wheel') {
    const yaw = u.a + f * ((u.pa ?? u.a) - u.a)
    cx += 0.63 * Math.cos(yaw)
    cz += 0.63 * Math.sin(yaw)
  }
  const target = v.controls.target
  if (segment.queue) target.set(cx, ground(cx, cz) + y, cz)
  else target.set(x + cx, ground(x, z) + y, z + cz)
  v.camera.position.set(dx, up, dz).add(target)
  v.controls.update()
  v.draw(state, t)
  const surface = v.renderer.domElement
  context.drawImage(surface, offset, margin)
  const speed = Math.hypot(u.vx, u.vz),
    total = segment.compare ? 800 : 1600
  box(offset, base, total, margin, ink)
  if (segment.compare) {
    const label = segment.queue ? (before ? '绕行前' : '绕行后') : before ? 'v21  改前' : 'v22  本版'
    text(label, offset + 33, base + 31, 22, before ? faded : gold, true)
    text((t / 20).toFixed(2) + ' s', offset + 34, base + 59, 18, faded, false, 'left', true)
    text(speed.toFixed(2), offset + 239, base + 32, 34, pale, true, 'right', true)
    text('m/s', offset + 251, base + 37, 18, faded, false, 'left', true)
    const u2 = state.units[2]
    const d = Math.hypot(
      x - (u2.x + f * ((u2.px ?? u2.x) - u2.x)),
      z - (u2.z + f * ((u2.pz ?? u2.z) - u2.z)),
    )
    box(offset + 165, base + 58, 166, 5, '#3b4545')
    box(offset + 165, base + 58, 166 * Math.min(1, speed / 8.2), 5, before ? faded : gold)
    if (segment.queue) {
      queueLabel(v, x, z, t, offset, before)
      return
    }
    text('相距 ' + d.toFixed(1) + ' m', offset + 378, base + 44, 22, pale)
    const hit = state.events.find((e) => e[2] === 0 && e[4] && e[0] <= t)
    text(
      hit ? '已接敌' : before ? '原版姿态' : rideLabel(u),
      offset + 765,
      base + 43,
      23,
      before ? faded : gold,
      true,
      'right',
    )
  } else {
    text('v22', 32, base + 43, 25, gold, true, 'left', true)
    text(rideLabel(u), 108, base + 43, 25, pale, true)
    text(segment.note, W / 2, base + 43, 24, pale, false, 'center')
    const x = W - 323
    box(x, base + 44, 130, 5, '#3b4545')
    box(x, base + 44, 130 * Math.min(1, speed / 8.2), 5, gold)
    text(speed.toFixed(2), W - 94, base + 44, 30, gold, true, 'right', true)
    text('m/s', W - 78, base + 48, 20, faded, false, 'left', true)
  }
}
window.frameAt = ({ tick: t, progress }) => {
  box(0, 0, W, H, ink)
  if (segment.queue) {
    queue.at(t)
    render(control, a, t, 0, true)
  } else {
    if (segment.compare) {
      previous.advance(a, t)
      render(old, a, t, 0, true)
    }
    advance(b, t)
  }
  render(current, b, t, segment.compare ? 800 : 0)
  const n = ('0' + (index + 1)).slice(-2)
  text('长风隘', 32, 44, 31, gold, true)
  box(159, 30, 1, 30, '#617170')
  text('骑兵近看', 183, 44, 21, faded)
  text(n + ' / ' + ('0' + segment.total).slice(-2), 312, 45, 19, faded, false, 'left', true)
  text(segment.title, W / 2, 43, 31, pale, true, 'center')
  text(
    segment.speed + '×  ' + (segment.speed === 1 ? '常速' : '慢放'),
    W - 34,
    43,
    23,
    gold,
    true,
    'right',
  )
  box(0, margin - 4, W, 4, '#314043')
  box(0, margin - 4, W * progress, 4, gold)
  if (segment.compare) {
    box(799, margin, 2, H - margin, ink)
    box(799, base + 18, 2, 52, '#425052')
  }
  return canvas.toDataURL('image/jpeg', 0.957).split(',')[1]
}
window.checkpoint = () => [
  report(b),
  ...(segment.compare ? [segment.queue ? report(a) : priorReport(a)] : []),
]
