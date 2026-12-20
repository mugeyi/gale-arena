import { settings } from './settings.js'
import { plan, resolveContact, bind, plates, measure } from './strike.js'
import { quant } from './geometry.js'

const gap = (u, v) => Math.hypot(u.x - v.x, u.z - v.z)
const message = (b, u, code, extra = {}) => {
  const { target, start, end, mode, clip, axis } = u.stroke
  b.notes.push({ tick: b.tick, id: u.id, target, start, end, mode, clip, axis, code, ...extra })
}
function narrow(u, live) {
  const c = u.sign * Math.cos(u.before),
    s = u.sign * Math.sin(u.before)
  return live.some((v) => {
    if (v === u || v.team !== u.team) return false
    const x = v.x - u.x,
      z = v.z - u.z
    return Math.abs(x * c + z * s) < 0.9 && Math.abs(z * c - x * s) < 1.1
  })
}
export function begin(b, u, v, live) {
  const running = v.mounted && (u.braced || u.setTicks || Math.hypot(v.vx, v.vz) >= 3.5)
  if (u.k > 1 || (settings.joint ? u.k === 1 && running : v.k > 2)) {
    delete u.stroke
    return
  }
  const opt = settings
  // Keep clip choice stable under a pure timing change.
  const cycle = u.k === 1 ? 48 : 43
  const i = u.idx + Math.floor(u.animEnd / cycle)
  const d = gap(u, v)
  let clip = u.k === 1 ? 7 + (i % 3) : 1 + (i % 6)
  let mode = 'instant',
    predicted = d
  if (opt.sweep) {
    if (u.k === 1) {
      mode = opt.near && predicted < 1.93 ? 'short' : 'long'
    } else {
      // Exclude 02's discontinuous overhead from live contact.
      if (clip === 2) clip = 3
      mode = clip === 6 ? 'press' : 'cut'
      if (opt.choice) {
        if (d <= 1.09 && opt.balance?.space && u.pressScreen === v.id) {
          clip = 4
          mode = 'compact'
        } else if (d <= 1.09) {
          clip = 6
          mode = 'press'
        } else if (u.parry?.from === v.id && b.tick - u.parry.tick <= 48) {
          clip = 1
          mode = 'counter'
        } else if (narrow(u, live)) {
          clip = 4
          mode = 'compact'
        } else if (clip === 6) {
          clip = 5
          mode = 'cut'
        }
      }
    }
  }
  delete u.parry
  if (opt.balance?.space) delete u.pressScreen
  const originalPre = u.pre
  if (opt.time) {
    const delay = u.k === 1 ? (opt.pikeDelay ?? 3) : (opt.swordDelay ?? 3)
    u.wind += delay
    u.pre = u.wind
    u.animEnd += delay
  }
  u.stroke = {
    start: b.tick,
    end: u.animEnd,
    target: v.id,
    clip,
    mode,
    axis: null,
    done: false,
    originalPre,
  }
  if (mode === 'long') u.stroke.pull = opt.pull ?? 0.65
  const details = opt.fit ? plan(b, u, v, live, d) : null
  message(b, u, 'start', { distance: quant(d), predicted: quant(predicted), ready: u.ready, ...details })
}

function weight(s, h) {
  if (s.mode === 'short') return 0.8
  if (s.mode === 'press') return 0.5
  // A narrow-phase solver tolerance is not a damage category.
  if (h.initial) return 0.5
  if (h.edge) {
    if (['flat', 'slow', 'slide'].includes(h.edge.type)) return 0.5
    if (h.edge.type === 'uncertain') return 0.75
  }
  return s.mode === 'compact' || s.mode === 'counter' ? 0.8 : 1
}
function check(b, u, v, live) {
  const s = u.stroke,
    d = gap(u, v)
  let hit
  if (b.tick <= s.end - 3) return null
  hit = resolveContact(b, u, live)
  if (!hit && b.tick < s.end) return null
  hit ??= s.barrier ?? s.passive ?? { code: 'miss' }
  s.done = true
  const details = { hit, distance: quant(d) }
  if (!['shield', 'body'].includes(hit.code)) {
    message(b, u, hit.code, details)
    return null
  }
  const block = hit.code === 'shield'
  const factor = hit.cap == null ? weight(s, hit) : Math.min(hit.cap, weight(s, hit))
  message(b, u, block ? 'shield' : 'body', { ...details, block, factor })
  return {
    v,
    block,
    factor,
    surface: block ? 'shield' : (hit.zone ?? 'body'),
  }
}

export function resolve(b, live) {
  const verdicts = new Map()
  // Publish all cancellations and axes before sampling any defender.
  for (const u of live) {
    const s = u.stroke
    if (!s || s.end < b.tick) continue
    verdicts.set(u.id, null)
    if (!u.wind) {
      if (!s.done) message(b, u, 'cancel')
      s.cancelled = s.done = true
      continue
    }
    --u.wind
    if (s.done) continue
    if (!b.units[s.target].hp) {
      s.done = true
      message(b, u, 'lost')
      continue
    }
    if (b.tick === s.end - (settings.lead ?? 3) && settings.lock) {
      s.axis = u.a
      message(b, u, 'lock')
    }
  }
  plates(b, live)
  measure(b, live)
  for (const id of verdicts.keys()) {
    const u = b.units[id],
      s = u.stroke
    if (!s.done) verdicts.set(id, check(b, u, b.units[s.target], live))
  }
  return verdicts
}
export function after(b, live, verdicts) {
  if (settings.fit) bind(b)
  for (const u of live) {
    const hit = verdicts.get(u.id)
    if (hit?.block && hit.v.hp) hit.v.parry = { from: u.id, tick: b.tick }
    if (!u.hp && u.stroke && !u.stroke.done) {
      u.stroke.done = true
      message(b, u, 'interrupted')
    }
  }
}
