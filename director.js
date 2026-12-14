import { renderFraction } from './view-motion.js'
import { Vector3 } from 'three'
import { ground } from './sim.js'

// Observe only resolved events. No command or simulation access.
export function director(camera, controls) {
  let on = false,
    start = 0,
    last = -1,
    subject = -1,
    urgent = false
  const button = document.querySelector('#director')
  function enable(value) {
    on = value
    subject = -1
    last = -1
    urgent = false
    if (!button) return
    button.setAttribute('aria-pressed', String(on))
    button.querySelector('span').textContent = on ? '自动跟拍' : '自动镜头'
  }
  function update(b, t) {
    if (!on) return

    if (t === last) return
    let rewind = last > t || t - last > 10
    let chief = b.units.find(
      (u) => u.k === 5 && (b.tick - u.hit < 30 || (u.fall && b.tick - u.fall < 45)),
    )
    let current = b.units[subject]
    if (
      !current ||
      rewind ||
      b.tick - start > 85 ||
      (current.dead && b.tick - current.dead > 12) ||
      (chief && !urgent)
    ) {
      urgent = !!chief
      const recent = b.events
        .slice(-24)
        .reverse()
        .find((e) => (e[4] || e[7]) && b.units[e[3]].hp && b.tick - e[0] < 20)
      current =
        chief ||
        b.units.find((u) => u.hp && u.fall && b.tick - u.fall < 20) ||
        b.units[recent?.[3]] ||
        b.units.find((u) => u.hp && u.contact) ||
        b.units.find((u) => u.hp && u.k === 3) ||
        b.units.find((u) => u.hp)
      if (!current) return
      subject = current.id
      start = b.tick
    }
    const f = renderFraction(current, b, t)
    const x = current.x + (1 - f) * ((current.px ?? current.x) - current.x),
      z = current.z + (1 - f) * ((current.pz ?? current.z) - current.z)
    let angle = 0.56 * Math.sin(t * 0.012)
    let target = new Vector3(x, ground(x, z) + 1.2, z)
    const end = new Vector3(
      x + 9 * Math.sin(angle),
      target.y + (urgent ? 2.9 : 3.4),
      z + 9 * Math.cos(angle),
    )
    const weight = rewind || last < 0 ? 1 : 1 - Math.exp(-Math.min(0.26, (t - last) * 0.05) * 3.9)
    controls.target.lerp(target, weight)
    camera.position.lerp(end, weight)
    last = t
  }
  return {
    update,
    enable,
    get active() {
      return on
    },
  }
}
