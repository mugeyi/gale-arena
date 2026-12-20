import { data } from './path-data.js'
import { mix, quant } from './geometry.js'
import { ground } from '../terrain.js'

export function sample(k, t, field) {
  const list = data.arms[k],
    v = Math.min(48, Math.max(0, (t + 3) * 8))
  const i = Math.min(47, Math.floor(v)),
    a = list[i][field],
    b = list[i + 1][field]
  return field === 'disc' ? a.map((x, j) => mix(x, b[j], v - i)) : mix(a, b, v - i)
}
export function depart(a, u, yaw, speed) {
  // Select a visual reference without reading bones in the simulator.
  const index = (u.idx + Math.floor(u.animEnd / (u.k === 2 ? 58 : 56))) % (u.k === 2 ? 2 : 3)
  const [idle, left, right] = data.bows.filter((p) => p.k === u.k && p.index === index)
  const side = yaw >= 0 ? left : right
  const point =
    side && a.riding
      ? mix(idle.aim, side.aim, Math.min(1, Math.abs(yaw / side.yaw), speed / side.speed))
      : idle.aim
  const [x, h, z] = point,
    c = u.sign * Math.cos(u.look ?? u.a),
    s = u.sign * Math.sin(u.look ?? u.a)
  a.flight.departure = [u.x + c * x - s * z, h + ground(u.x, u.z), u.z + s * x + c * z].map((v) =>
    quant(v, 1e7),
  )
}
