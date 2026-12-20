import { settings } from './settings.js'
import { keys } from './pose-data.js'
import { basis, weapon, body, tip } from './shape.js'
import { sub, closest, quant, unit } from './geometry.js'

function closing(u, v, d) {
  // Last fully published velocity only. Current movement may still be
  // processing the other side when begin() runs.
  const projected = (w) => ((w.vx ?? 0) * (v.x - u.x) + (w.vz ?? 0) * (v.z - u.z)) / (d || 1)
  return 0.11 * projected(u) - 0.38 * projected(v)
}
function hold(clip, grip, latest = false) {
  const [hand, , point] = latest
    ? [data.arms[clip][24].base, null, data.arms[clip][24].tip]
    : keys.clips[clip][6].path
  const axis = unit(sub(point, hand))
  const heading = Math.atan2(axis[2], axis[0])
  const yaw = grip
    ? Math.asin((0.055 - hand[2]) / ((tip - grip) * Math.hypot(axis[0], axis[2]))) - heading
    : latest
      ? Math.max(
          -0.13,
          Math.min(0.13, Math.asin((0.15 - hand[2]) / (tip * Math.hypot(axis[0], axis[2]))) - heading),
        )
      : 0
  return { clip, mode: grip > 0.55 ? 'short' : 'long', grip, yaw: quant(yaw) }
}
function grips(d, clip) {
  if (d <= 1.24) return [hold(7, 1.32), hold(9, 1.32)]
  if (d <= 1.4) return [hold(7, 1.2), hold(9, 1.28)]
  if (d <= 1.48) return [hold(7, 0.98), hold(9, 1.15), hold(8, 1.15)]
  if (d <= 1.66) return [hold(9, 0.98), hold(8, 0.98), hold(7, 0.82)]
  if (d < 1.93) return [hold(8, 0.69), hold(9, 0.64), hold(7, 0.56)]
  if (d < 2.26) return [hold(9, 0.51), hold(8, 0.54), hold(7, 0.3)]
  if (d < 2.46) return [hold(8, 0.3), hold(9, 0.26), hold(7, 0)]
  return [...new Set([clip, 7, 9, 8])].map((k) => hold(k, 0))
}
function swords(s) {
  const picks = [{ clip: s.clip, mode: s.mode }]
  for (const clip of [4, 1, 3, 5]) {
    if (clip !== s.clip) picks.push({ clip, mode: 'compact' })
  }
  return picks
}

// Coarse clearance at the last published roots. A conservative early
// estimate may choose another action, never reward a hit or remove a body.
function screen(u, v, live, latest, all) {
  const others = []
  for (const w of live) {
    if (w === u || w === v || (!all && w.k > 2)) continue
    if (Math.hypot(w.x - u.x, w.z - u.z) > (u.k ? 4.2 : 2.85)) continue
    const q = basis(w.x, w.z, w.before, w.sign)
    if (all && w.mounted) {
      others.push({
        wall: { a: q.world([-0.62, 1.12, 0]), b: q.world([0.64, 1.25, 0]), r: 0.426 },
        id: w.id,
      })
      others.push({
        wall: { a: q.world([0.58, 1.31, 0]), b: q.world([0.94, 1.66, 0]), r: 0.246 },
        id: w.id,
      })
      continue
    }
    const wall = body(q)
    wall.r += 0.04
    others.push({ wall, id: w.id })
    if (w.k === 0) {
      const p = q.world(latest ? data.guards.guard[0] : keys.idle[0])
      others.push({ wall: { a: p, b: p, r: 0.4 }, id: w.id })
    }
  }
  return others
}
function risk(s, p, others) {
  let least = Infinity,
    who = null
  for (let i = 0; i <= 6; i++) {
    const parts = weapon(s, -3 + i * 0.5, p).parts
    for (const { wall: w, id } of others)
      for (const a of parts) {
        const gap = closest(a.a, a.b, w.a, w.b).gap - w.r - a.r
        if (gap < least) {
          least = gap
          who = id
        }
      }
  }
  return { clearance: quant(least, 1000), obstacle: who }
}
export function plan(b, u, v, live, d) {
  const s = u.stroke,
    fit = settings.fit
  s.fit = fit
  const side =
    fit.joint && v.mounted
      ? Math.abs(((u.x - v.x) * Math.cos(v.before) + (u.z - v.z) * Math.sin(v.before)) / (d || 1))
      : 0
  const front = fit.joint && v.mounted ? 0.25 + 0.54 * side : 0
  const predicted = fit.lead && u.k === 1 ? Math.max(0.88, d - front - closing(u, v, d)) : d
  const info = { predicted: quant(predicted) }
  const picks = u.k === 1 ? (fit.grip ? grips(predicted, s.clip) : []) : swords(s)
  if (!picks.length) return info
  if (fit.latest && u.k === 1) for (const p of picks) Object.assign(p, hold(p.clip, p.grip, true))
  if (
    settings.joint?.space &&
    u.k === 0 &&
    (settings.formation?.room ? d <= (v.mounted ? 1.55 : 1.31) : d <= 1.2 && u.stalled?.to === v.id) &&
    s.clip !== 6
  )
    picks.push({ clip: 6, mode: 'press' })
  let index = 0
  const last = settings.balance?.space ? familiar(b, u, v) : null
  if (fit.lanes) {
    const others = screen(u, v, live, fit.latest, settings.joint?.space)
    if (others.length) {
      const aim = Math.atan2((v.z - u.z) * u.sign || 0, (v.x - u.x) * u.sign || 0)
      const p = basis(u.x, u.z, aim, u.sign)
      const examined = []
      for (const item of picks) {
        const score = risk({ ...s, ...item }, p, others)
        examined.push({ ...item, ...score })
        if (score.clearance >= 0) break
      }
      const clear = examined.findIndex((x) => x.clearance >= 0)
      if (clear >= 0) index = clear
      else if (last && picks.some((p) => p.clip === last)) index = picks.findIndex((p) => p.clip === last)
      else if (u.retryClip && u.k === 1 && picks[0].clip === u.retryClip) {
        // A second attempt through the same congested channel must still pass all collisions.
        const other = picks.findIndex((p) => p.clip === 7 + ((u.retryClip - 6) % 3))
        if (other > 0) index = other
        else if (picks.length > 1) index = 1
      } else if (!u.k && (s.mode === 'press' || (settings.joint?.space && u.stalled?.to === v.id))) {
        // A point in the crowded lane is narrower than a shield boss.
        // Choose the least occupied alternative, still testing every wall.
        for (let j = 1; j < examined.length; j++)
          if (examined[j].clearance > examined[index].clearance) index = j
      }
      if (settings.formation?.room && (clear < 0 || u.stalled?.to === v.id)) {
        const before = index
        index = choose(u, v, live, p, s, picks, index, b.tick)
        info.checked = true
        info.revised = before !== index
        while (examined.length <= index) examined.push({ ...picks[examined.length], coarse: false })
      }
      Object.assign(info, { examined, index })
    }
  }
  if (u.retryClip) delete u.retryClip
  Object.assign(s, picks[index])
  if (fit.grip && u.k === 1) Object.assign(info, { grip: s.grip, yaw: s.yaw })
  return info
}

// A start from rest cannot be forecast at tick one. Allow one measured
// shortening while preparing a long thrust. Keep clip, target and timing.
export function measure(b, live) {
  if (!settings.fit?.measure) return
  for (const u of live) {
    const s = u.stroke
    if (!s || s.done || s.mode !== 'long' || b.tick !== s.end - 7) continue
    const v = b.units[s.target]
    const d = Math.hypot(v.x - u.x, v.z - u.z)
    const closing = -(v.vx * (v.x - u.x) + v.vz * (v.z - u.z)) / (d || 1)
    const predicted = d - 0.2 * closing
    if (closing < 0.75 || predicted >= 1.93) continue
    const next = hold(
      s.clip,
      Math.min(
        1.32,
        Math.max(
          0.56,
          (s.fit.latest ? data.arms[s.clip][24].tip[0] : keys.clips[s.clip][6].path[2][0]) -
            predicted +
            0.03,
        ),
      ),
      s.fit.latest,
    )
    const prior = s.grip
    Object.assign(s, next)
    b.notes.push({
      tick: b.tick,
      id: u.id,
      target: s.target,
      start: s.start,
      end: s.end,
      clip: s.clip,
      mode: s.mode,
      code: 'measure',
      prior,
      grip: s.grip,
      yaw: s.yaw,
      distance: quant(d),
      predicted: quant(predicted),
    })
  }
}

import { data } from './path-data.js'

import { familiar } from './obstruction.js'

import { choose } from './room.js'
