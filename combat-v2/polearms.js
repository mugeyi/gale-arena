import { settings } from './settings.js'
import { melee, fronts, impact } from '../conditions.js'
import { add, sub, mix, unit, dot, quant, segment, sweep } from './geometry.js'
import {
  dist,
  toward,
  wrap,
  at,
  weapon,
  line,
  silhouette,
  collision,
  horsePart,
  earlier,
} from './space.js'
import { note } from './arrows.js'

export function style(u, v, opt) {
  if (opt.joint) {
    const path = special(u, v)
    if (path) return path
  }
  if (
    opt.wall &&
    !opt.oldPike &&
    u.k === 1 &&
    v.mounted &&
    (v.k === 3 || v.k === 4 || (opt.joint && v.k === 5))
  )
    return ['pike', 'foot' + (7 + ((u.idx + Math.floor(u.animEnd / 48)) % 3))]
  const context = opt.fixedTarget || v.k === 0 || v.buckler ? '' : 'Free'
  const i = (period) => u.idx + Math.floor(u.animEnd / period)
  if (u.k === 3 && !u.kit && u.mounted) {
    if (u.charge) return opt.charge ? ['charge', 'charge'] : null
    return opt.steel ? ['point', 'point' + context + (i(45) % 6)] : null
  }
  if (!opt.steel || !u.kit) return
  if (u.k === 2) return ['great', 'great' + (i(40) % 4)]
  if (!u.mounted) return
  // Match the same clip number. The R5 lance rider's first cut is 28,
  // the horse archer's is 27. Keep the native movement as a control.
  const j = i(u.k === 3 ? 38 : 39) % 3
  return [
    'sabre',
    u.k === 4 && !opt.borrow ? 'riderBlade' + context + j : 'sabre' + context + ((j + 2) % 3),
  ]
}
// A bounded torso yaw, committed before the sweep. No extension and no
// subsequent steering. Prefer the measured direction near standard reach.
export function lock(u, s, opt, live, v) {
  const raw = opt.rawAim
  if (s.mode === 'pike' && u.braced && u.setTicks >= opt.delay && fronts(u, v))
    s.key = behind(u, live) ? 'high' : 'compact2'
  const limit = s.mode === 'longarm' ? 0.085 : s.mode === 'sabre' ? 0.38 : s.mode === 'point' ? 0.18 : 0
  const [, tip] = line(s.key, s.mode === 'point' ? -0.5 : 0)
  s.adjust = raw ? 0 : quant(Math.max(-limit, Math.min(limit, -Math.atan2(tip[2], tip[0]))), 1e7)
  s.axis = quant(u.a + s.adjust, 1e7)
}
function contact(b, u, s, live) {
  const n =
      s.mode === 'pike' && settings.formation
        ? settings.formation.n
        : settings.joint?.fine
          ? 16
          : ['mounted', 'general', 'soldier', 'ranger', 'longarm'].includes(s.mode)
            ? 8
            : 4,
    group = live.filter((v) => u !== v && Math.abs(u.x - v.x) < 6 && Math.abs(u.z - v.z) < 6)
  const sample = (f) => weapon(s, u, b.tick - 1 + f, f)
  let a = sample(0)
  for (let i = 0; i < n; i++) {
    const f = i / n,
      z = sample(f + 1 / n)
    let best = null
    for (const v of group) {
      const l = silhouette(v, f),
        r = silhouette(v, f + 1 / n)
      const h = collision(a.blade, z.blade, v, l, r, b.tick, f, 1 / n, a.root)
      best = earlier(best, h, u, b.units)
      if (a.shaft) {
        const shaft = collision(a.shaft, z.shaft, v, l, r, b.tick, f, 1 / n, a.root)
        if (shaft) best = earlier(best, { ...shaft, rod: true, priority: 4 }, u, b.units)
      }
    }
    if (s.mode === 'sabre' || s.mode === 'mounted') {
      // Only the distal blade can be obstructed by the rider's own neck.
      const l = silhouette(u, f),
        r = silhouette(u, f + 1 / n)
      l.parts = l.parts.slice(1, 2)
      r.parts = r.parts.slice(1, 2)
      const outer = (w) => ({ ...w.blade, a: mix(w.blade.a, w.blade.b, 0.6) })
      best = earlier(best, collision(outer(a), outer(z), u, l, r, b.tick, f, 1 / n, a.root), u, b.units)
    }
    if (best) {
      const v = b.units[best.who]
      if (v === u) return { code: 'self', hit: best }
      if (v.id !== s.target) return { code: v.team === u.team ? 'ally' : 'screen', hit: best }
      if (best.rod) return { code: 'shaft', hit: best }
      if (a.shaft) {
        const dir = unit(sub(a.blade.b, a.hand))
        best.cos = quant(dot(dir, best.normal))
        const motion = sub(sub(z.blade.b, a.blade.b), [v.vx / 20 / n, 0, v.vz / 20 / n])
        if (best.t === s.open) return { code: 'overlap', hit: best }
        if (best.cos < 0.22 || dot(dir, motion) < 0.0001) return { code: 'side', hit: best }
      }
      inspectEdge(best, a, z, n, v)
      return { code: 'contact', hit: best }
    }
    a = z
  }
}
function mountedHit(b, u, v, s, h, stopped) {
  const d = dist(u, v)
  const speed = impact(u, v),
    relative = ((u.vx - v.vx) * (v.x - u.x) + (u.vz - v.vz) * (v.z - u.z)) / (d || 1)
  const angle = Math.abs(wrap(toward(u, v) - s.axis)),
    yaw = Math.abs(wrap(u.a - s.axis))
  const data = {
    speed: quant(speed),
    closing: quant(relative),
    angle: quant(angle),
    yaw: quant(yaw),
    level: u.level,
  }
  if (s.mode === 'charge') {
    const ready =
      u.approach >= 8 && u.level >= 9 && speed >= 4.8 && relative >= 3.5 && angle <= 0.36 && yaw <= 0.13
    if (stopped && stopped.t <= h.t) return { code: 'denied', data }
    if (!ready) return { code: 'drive', data }
    const bonus = Math.round(40 * Math.min(1, (Math.min(speed, relative) - 3.5) / 2.85))
    return { kind: 'charge', raw: 23 + Math.round(bonus * (settings.balance?.bonus ?? 1)), data }
  }
  const [kind, raw, penalty] = melee(u, v, d)
  return { kind, raw: h.edge ? Math.round(raw * h.edge.cap) : raw, penalty, data }
}
export function strike(b, u, v, s, live, hits, stop, brakes) {
  if (b.tick <= s.open) return
  const found = contact(b, u, s, live)
  if (!found && b.tick < s.end && !stop) return
  s.done = true
  const h = found?.hit,
    code = found?.code
  if (s.mode === 'charge') {
    u.run = 0
    if (found) brakes.set(u, Math.min(brakes.get(u) ?? 1, code === 'contact' ? 0.67 : 0.48))
  }
  if (!found && stop) return note(b, u, s, 'denied', { stop })
  if (code !== 'contact') return note(b, u, s, code ?? 'miss', { hit: h })
  const result = mountedHit(b, u, v, s, h, stop)
  const details = { hit: h, ...result.data, raw: result.raw, stop }
  if (result.code) return note(b, u, s, result.code, details)
  hits.push([u, v, result.kind, result.raw, result.penalty, h.part])
  note(b, u, s, 'land', details)
}

export function hedge(u, horse, f, rear, opt) {
  const p = at(u, f)
  // Use the last waiting pose before the reference rider's impact.
  const [a, base] = line(rear ? 'doubleWait' : 'compact2Wait', -1)
  const c = u.cover ? incline(a, base, u.cover.yaw) : base
  const axis = unit(sub(c, a))
  const d = dist(
    { x: u.px + (u.x - u.px) * f, z: u.pz + (u.z - u.pz) * f },
    { x: horse.px + (horse.x - horse.px) * f, z: horse.pz + (horse.z - horse.pz) * f },
  )
  const push = opt.wait ? 0 : Math.min(opt.long ? 0.22 : 0.11, Math.max(0, (4.8 - d) * 0.15))
  const hand = p.world(add(a, axis, push)),
    tip = p.world(add(c, axis, push))
  return { hand, point: segment(p.world(add(c, axis, push - 0.2)), tip, 0.032, 'point'), root: p.centre }
}
function behind(u, live) {
  const c = u.sign * Math.cos(u.a),
    s = u.sign * Math.sin(u.a)
  return live.some(
    (v) =>
      v.team === u.team &&
      v.k === 1 &&
      v !== u &&
      Math.cos(u.a - v.a) > 0.8 &&
      Math.abs((v.x - u.x) * s - (v.z - u.z) * c) < 0.8 &&
      (v.x - u.x) * c + (v.z - u.z) * s > 0.5 &&
      (v.x - u.x) * c + (v.z - u.z) * s < 2.4,
  )
}
function firstWall(b, u, live) {
  let first = null
  const rear = behind(u, live),
    extend = settings.field
  for (const v of live) {
    if (!v.mounted || v.team === u.team || dist(u, v) > 4.9 || !fronts(u, v) || impact(v, u) < 3.5)
      continue
    if (u.wind && u.aim !== v.id) continue
    const a = hedge(u, v, 0, rear, extend),
      z = hedge(u, v, 1, rear, extend)
    const l = silhouette(v, 0),
      r = silhouette(v, 1)
    const h = collision(a.point, z.point, v, l, r, b.tick, 0, 1, a.root)
    if (!h || h.initial || !horsePart(h.part) || dot(h.normal, at(u, 1).forward) < 0.15) continue
    let obstructed = false
    for (const w of live) {
      if (w === u || w === v || dist(u, w) > 4.6) continue
      const shaft = (x) => segment(x.hand, x.point.b, 0.019, 'shaft')
      const hit = collision(
        shaft(a),
        shaft(z),
        w,
        silhouette(w, 0),
        silhouette(w, 1),
        b.tick,
        0,
        1,
        a.root,
      )
      if (hit && hit.t <= h.t) {
        obstructed = true
        break
      }
    }
    if (obstructed) continue
    first = earlier(first, { ...h, rear }, u, b.units)
  }
  return first
}
// A real spear contact consumes the ongoing or next pike attack. It cannot
// grant a fresh attack every step, double damage or turn into a free aura.
export function walls(b, live, hits, verdicts, brakes) {
  const stops = new Map()
  if (!settings.field.wall) return stops
  for (const u of live) {
    if (u.k !== 1) continue
    u.setTicks =
      (u.braced ||
        (settings.formation?.wall && pairReady(u, live)) ||
        (settings.joint?.pair && paired(u, live))) &&
      Math.abs(wrap(u.a - u.pa)) < 0.045
        ? Math.min(40, (u.setTicks ?? 0) + 1)
        : 0
    if (settings.joint?.pair) aimWall(u, live)
    if (settings.formation?.wall) retain(b, u)
    if (
      u.setTicks < settings.field.delay ||
      !u.cmd ||
      u.cmd.transit ||
      u.cmd.mode === 'move' ||
      verdicts.has(u.id) ||
      (!u.wind && b.tick < u.ready) ||
      (u.wind && !b.units[u.aim].mounted)
    )
      continue
    const h = firstWall(b, u, live)
    if (!h) continue
    const v = b.units[h.who]
    const s = {
      mode: 'hedge',
      key: h.rear ? 'doubleWait' : 'compact2Wait',
      target: v.id,
      start: u.wind ? u.animEnd - u.pre + 1 : b.tick,
      end: b.tick,
    }
    if (u.wind && u.field?.mode === 'pike' && u.field.end >= b.tick) {
      if (u.field.done) continue
      u.field.done = true
    }
    if (!u.wind) u.ready = b.tick + 48
    u.wind = 0
    u.aim = v.id
    verdicts.set(u.id, null)
    const raw = melee(u, v, dist(u, v))[1]
    hits.push([u, v, 'brace', raw, null, h.part])
    note(b, u, s, 'wall', { hit: h, raw, held: u.setTicks, ready: u.ready })
    if (!stops.has(v.id) || stops.get(v.id).t > h.t) stops.set(v.id, { id: u.id, t: h.t })
    brakes.set(v, 0.27)
  }
  return stops
}

import { special, inspectEdge } from './mounted.js'
import { paired, aimWall, incline } from './spacing.js'

import { pairReady, retain } from './formation.js'
