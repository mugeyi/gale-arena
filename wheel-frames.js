// The two matches for the split screen have already been simulated in full.
// Replay the differences from those same calls to step, retaining exact doubles.
// No second physics loop, decisions, or prediction on presentation frames.
import { recording } from './replay.js'
import { hz } from './sim.js'

// A command can finish its transit and an equipment transition can be
// cancelled in place. Never retain those mutable records by reference.
function sameRecord(a, b) {
  if (!b) return false
  for (const k in a) if (!Object.is(a[k], b[k])) return false
  for (const k in b) if (!(k in a)) return false
  return true
}
export function screenRecording(b) {
  const raw = recording(b)
  const frames = [null]
  const people = b.units.length
  const actors = b.units.concat(b.mounts)
  const previous = structuredClone(actors)
  const fields = [],
    indices = new Map()
  let typedBytes = 0,
    slots = 0
  // Each patch is an actor number, property name index, and full precision
  // number or index in the short table of other values. Iterate in property
  // insertion order so even JSON report key order matches a direct step.
  if (actors.length > 256 || b.tick !== 0) throw Error('不支持此对照的起始状态')
  let orders = 0
  function save(live) {
    if (live !== b || live.tick !== frames.length) throw Error('录制时间不连续')
    const paths = [],
      values = [],
      extra = [],
      removed = []
    for (let i = 0; i < actors.length; i++) {
      const from = actors[i],
        prev = previous[i]
      if (prev.dead) continue
      if (i < people) {
        // K clears transient contacts and may replace an action in the same step.
        // Drop absent keys and reinsert any reordered suffix in live key order.
        const keys = Object.keys(from)
        let j = 0
        for (const key of Object.keys(prev)) {
          if (keys[j] === key) j++
          else {
            removed.push(i, key)
            delete prev[key]
          }
        }
      }
      for (const key in from) {
        const v = from[key],
          old = prev[key]
        if (Object.is(v, old) && Object.hasOwn(prev, key)) continue
        const object = v !== null && typeof v === 'object'
        if (object && sameRecord(v, old)) continue
        let id = indices.get(key)
        if (id === undefined) {
          id = fields.length
          if (id >= 128) throw Error('对照字段超出范围')
          indices.set(key, id)
          fields.push(key)
        }
        const number = typeof v === 'number'
        paths.push((i << 7) | id | (number ? 0 : 0x8000))
        const next = object ? { ...v } : v
        prev[key] = next
        values.push(number ? v : extra.push(next) - 1)
      }
    }
    const decision = b.decisions.length !== orders
    orders = b.decisions.length
    const row = {
      paths: Uint16Array.from(paths),
      values: Float64Array.from(values),
      extra,
      removed,
      notes: b.notes,
      // Entries in decisions, events and flying projectiles are immutable.
      events: b.events.length,
      orders,
      arrows: b.arrows.slice(),
      result: b.result,
      memory: decision ? b.memory.map((side) => side.slice()) : null,
      groups: decision ? b.groups.slice() : null,
    }
    typedBytes += row.paths.byteLength + row.values.byteLength
    slots += row.extra.length
    frames.push(row)
    raw.save(b)
  }
  function apply(out) {
    const next = frames[out.tick + 1]
    if (!next) throw Error('超过已录制区间')
    const { paths, values, extra, removed } = next
    for (let i = 0; i < removed.length; i += 2) delete out.units[removed[i]][removed[i + 1]]
    out.notes = next.notes
    for (let i = 0; i < paths.length; i++) {
      const addr = paths[i],
        id = (addr & 0x7fff) >> 7
      const actor = id < people ? out.units[id] : out.mounts[id - people]
      actor[fields[addr & 127]] = addr & 0x8000 ? extra[values[i]] : values[i]
    }
    while (out.events.length < next.events) out.events.push(raw.events[out.events.length])
    while (out.decisions.length < next.orders) out.decisions.push(raw.decisions[out.decisions.length])
    if (next.memory) {
      out.memory = next.memory
      out.groups = next.groups
    }
    out.arrows = next.arrows
    out.result = next.result
    out.tick++
  }
  return {
    save,
    advanceFrame: apply,
    // Checkpoints are one second apart. Reading one never runs a command.
    seek(t) {
      const at = Math.min(frames.length - 1, Math.max(0, Math.trunc(t)))
      const out = raw.seek(at - (at % hz))
      while (out.tick < at) apply(out)
      return out
    },
    get last() {
      return frames.length - 1
    },
    get costs() {
      return { typedBytes, slots, fields: fields.length }
    },
  }
}
