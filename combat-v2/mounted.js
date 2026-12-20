import { mix, sub, add } from './geometry.js'
import { contact } from './blade.js'
import { keys } from './mounted-data.js'

export function special(u, v) {
  const mode =
    u.k === 5
      ? u.mounted
        ? 'mounted'
        : 'general'
      : u.mounted
        ? null
        : u.k === 3
          ? u.kit
            ? 'soldier'
            : 'longarm'
          : u.k === 4 && u.kit
            ? 'ranger'
            : null
  if (!mode) return
  let i = 0
  if (mode === 'mounted') {
    i = (u.idx + Math.floor(u.animEnd / 39)) % 3
    if (i === 1 && Math.hypot(v.x - u.x, v.z - u.z) > 1.55) i = 2
  }
  if (mode === 'soldier' || mode === 'ranger') {
    i = (u.idx + Math.floor(u.animEnd / 40)) % 2
    // The mounted-target MixCross draw for a dismounted horse archer
    // contains a discontinuity. Keep it in the audit, outside contact.
    if (mode === 'ranger' && v.mounted) i = 0
  }
  return [mode, mode + (i || '') + (v.mounted ? 'Horse' : 'Foot')]
}
export const shift = (mode, key) =>
  mode === 'mounted'
    ? key.startsWith('mounted1')
      ? -1
      : key.startsWith('mounted2')
        ? 1
        : 3
    : mode === 'longarm'
      ? -1
      : 0
export function route(k, t) {
  const frames = keys[k]
  if (!frames) return
  const phase = Math.max(0, Math.min(frames.length - 1, (t + 5) * 8))
  const i = Math.min(frames.length - 2, Math.floor(phase))
  return frames[i].map((a, j) => a && mix(a, frames[i + 1][j], phase - i))
}
// Compute the velocity of the contacting material point relative to the
// receiver. Never infer the cutting edge from horizontal travel alone.
export function inspectEdge(h, a, z, n, v) {
  if (!a.bevel) return
  const at = (w) => mix(w.blade.a, w.blade.b, h.source)
  const velocity = add(
    sub(at(z), at(a)).map((x) => x * 20 * n),
    [v.vx, 0, v.vz],
    -1,
  )
  const e = contact(sub(a.blade.b, a.blade.a), a.bevel, velocity, h.normal, h.source)
  const full = ['trueEdge', 'falseEdge', 'thrust'].includes(e.type)
  const trustworthy =
    full &&
    !h.initial &&
    e.incoming >= 0.7 &&
    e.faceFacing <= 0.6 &&
    (e.type === 'thrust'
      ? e.tipFacing >= 0.8 && e.tipRatio >= 0.88
      : e.leading >= 0.58 && e.edgeRatio >= 0.85)
  const flat = ['flat', 'slow', 'slide'].includes(e.type) || h.initial
  h.edge = { ...e, trustworthy, cap: flat ? 0.5 : trustworthy ? 1 : 0.75 }
}
