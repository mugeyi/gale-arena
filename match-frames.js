import { step } from './sim.js'

// Only the worker owns this copy. Like wheel-frames, send property changes
// in insertion order and retain full precision. Mutable records (orders,
// strokes, switches) are cloned by postMessage, even when mutated in place.
export function frameSource(b) {
  const actors = b.units.concat(b.mounts)
  const previous = structuredClone(actors)
  const fields = [], keys = new Map()
  function keyIndex(key) {
    if (!keys.has(key)) keys.set(key, fields.push(key) - 1)
    return keys.get(key)
  }
  return () => {
    const ne = b.events.length, nd = b.decisions.length
    step(b)
    const paths = [], values = [], extra = [], removed = []
    for (let i = 0; i < actors.length; i++) {
      const actor = actors[i], prev = previous[i]
      const current = Object.keys(actor)
      let j = 0
      // A transient property may be deleted and recreated within one tick.
      // Preserve key order for the serialized report as well as its values.
      for (const key of Object.keys(prev)) {
        if (key === current[j]) j++
        else {
          removed.push(i, key)
          delete prev[key]
        }
      }
      for (const key of current) {
        const v = actor[key]
        if ((v === null || typeof v !== 'object') && Object.hasOwn(prev, key) && Object.is(v, prev[key])) continue
        const address = (i << 16) | keyIndex(key)
        const numeric = typeof v === 'number'
        paths.push(numeric ? address : ~address)
        values.push(numeric ? v : extra.push(v) - 1)
        prev[key] = v
      }
    }
    const { units, mounts, plans, events, decisions, ...state } = b
    return {
      state, ne, nd, events: events.slice(ne), decisions: decisions.slice(nd),
      fields, removed, extra, paths: Int32Array.from(paths), values: Float64Array.from(values),
    }
  }
}

// Keep unit identities: stride, grip, rider look and interpolation histories
// are keyed by the actual objects. Commit only a complete next fixed step.
export function applyFrame(b, frame) {
  const { state, ne, nd, paths, fields, values, removed, extra } = frame
  if (state.tick !== b.tick + 1 || ne !== b.events.length || nd !== b.decisions.length) return false
  const actors = b.units.concat(b.mounts)
  for (let i = 0; i < removed.length; i += 2) delete actors[removed[i]][removed[i + 1]]
  for (let i = 0; i < paths.length; i++) {
    const code = paths[i], address = code < 0 ? ~code : code
    actors[address >>> 16][fields[address & 65535]] = code < 0 ? extra[values[i]] : values[i]
  }
  Object.assign(b, state)
  b.events.push(...frame.events)
  b.decisions.push(...frame.decisions)
  return true
}
