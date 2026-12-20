import { settings } from './settings.js'
import { bowInHand, changing } from '../cavalry.js'
import { style, strike, walls, lock } from './polearms.js'
import { release, note } from './arrows.js'
export { advance } from './arrows.js'
export { horsePart } from './space.js'
export function begin(b, u, v) {
  const opt = settings.field
  delete u.field
  if (settings.joint && u.stroke?.start === b.tick) return
  const pair =
    opt.arc && bowInHand(u)
      ? ['shoot', u.k === 4 && u.mounted ? 'horseBow' : 'footBow']
      : style(u, v, opt)
  if (!pair) throw Error('缺少战斗动作 ' + [b.tick, u.id, u.k, u.kit])
  const [mode, key] = pair
  const delta = opt.joint ? shift(mode, key) : 0
  const start = b.tick,
    end = u.animEnd + delta
  u.wind += delta
  const open = Math.max(start - 1, end - 3)
  const s = (u.field = { mode, key, target: v.id, start, end, open, done: false })
  if (opt.joint) s.reference9 = u.animEnd
  if (delta) s.reference = u.animEnd
  if (mode === 'longarm')
    s.pull = Math.min(
      1.42,
      Math.max(0.56, 3.05 - Math.hypot(v.x - u.x, v.z - u.z) + (v.mounted ? 0.76 : 0)),
    )
  if (opt.latest) s.latest = true
  if (mode === 'charge') s.axis = (Math.sign(u.a) * Math.round(Math.abs(u.a) * 1e7)) / 1e7 || 0
  note(b, u, s, 'prepare', { ready: u.ready, approach: u.approach, open })
}
export function resolve(b, live, hits, verdicts, fire) {
  const brakes = new Map(),
    stops = walls(b, live, hits, verdicts, brakes)
  for (const u of live) {
    const s = u.field
    if (!s || s.end < b.tick || verdicts.has(u.id)) continue
    verdicts.set(u.id, null)
    const v = b.units[s.target]
    if (!u.wind || changing(u) || !v.hp) {
      if (!s.done) note(b, u, s, !v.hp ? 'lost' : 'cancel')
      s.done = true
      u.wind = 0
      continue
    }
    --u.wind
    if (s.done) continue
    if (s.mode === 'shoot') {
      release(b, u, s, v, fire)
      continue
    }
    if (s.axis == null && b.tick === s.open) {
      lock(u, s, settings.field, live, v)
      note(b, u, s, 'align', { axis: s.axis, adjust: s.adjust })
    }
    strike(b, u, v, s, live, hits, stops.get(u.id), brakes)
  }
  // The brake changes subsequent travel only. Publish after all contacts
  // to keep the same impact velocities for both sides of a collision.
  for (const [v, f] of brakes) {
    v.speed = Math.round(v.speed * f * 1e7) / 1e7
    v.run = v.straight = 0
  }
}
export function after(b, live) {
  for (const u of live) {
    const s = u.field
    if (s && !s.done && (!u.hp || u.fall === b.tick)) {
      s.done = true
      note(b, u, s, 'interrupted')
    }
  }
}

import { shift } from './mounted.js'
