import { strideAt } from '../horse-clock.js'
import { marchAt } from '../locomotion.js'
import { arrowAt } from '../combat-v2/space.js'

// Seconds between sounds in each group are measured on the audio clock.
// Keep a volley from swallowing a nearby block, even at 4x playback.
export const groups = {
  // mixer channel, minimum interval
  blade: ['weapons', 0.135],
  block: ['weapons', 0.145],
  swing: ['weapons', 0.28],
  impact: ['weapons', 0.3],
  bow: ['weapons', 0.21],
  flyby: ['weapons', 0.48],
  arrow: ['weapons', 0.18],
  shaft: ['weapons', 0.58],
  gear: ['weapons', 1.2],
  effort: ['voices', 0.95],
  hurt: ['voices', 0.82],
  dying: ['voices', 1.9],
  rally: ['voices', 19],
  cry: ['voices', 6],
  neigh: ['ambient', 12],
  snort: ['ambient', 8],
  harness: ['ambient', 0.86],
  tack: ['ambient', 1.35],
  fall: ['ambient', 0.44],
  hoof: ['ambient', 0.075],
  step: ['ambient', 0.115],
}

// Collect only the live step. Notes such as a shield bind without damage
// disappear on the next step, often before the next rendered frame.
export function stepCues({ tick, notes, events, units, arrows }, queue) {
  function cue(id, name, gain, group = name, delay = 0) {
    queue.push({ tick, id, name, gain, group, delay })
  }
  // Sample only projectiles still in flight halfway through a long shot.
  // Never schedule a hit from the intended target or a predicted landing.
  for (const a of arrows) {
    if (a.end - a.start < 6 || tick !== Math.floor((a.start + a.end) / 2)) continue
    const [x, y, z] = arrowAt(a, tick)
    const [ex, ey, ez] = arrowAt(a, tick + 3)
    queue.push({
      tick,
      id: a.id,
      name: 'flyby',
      group: 'flyby',
      gain: 0.24,
      delay: 0,
      from: { x, y, z },
      to: { x: ex, y: ey, z: ez },
    })
  }
  for (const { id, code, mode, target } of notes) {
    if (code === 'bind') cue(target, 'guard', 0.54, 'block')
    if (code === 'shaft') cue(id, 'shaft', 0.39)
    if (code === 'lock' || code === 'align') {
      cue(id, 'swing', 0.18)
      if ((tick + id) % 3 === 0) cue(id, 'effort', 0.31)
    }
    if (code === 'prepare' && mode === 'charge') {
      cue(id, 'cry', 0.42)
      cue(id, 'snort', 0.24)
    }
    if (code === 'start') {
      const leader = units[id]
      let nearby = 0
      for (const u of units) {
        if (!u.hp || u.team !== leader.team || (u.x - leader.x) ** 2 + (u.z - leader.z) ** 2 > 81)
          continue
        if (++nearby === 6) {
          cue(id, 'rally', 0.4)
          break
        }
      }
    }
  }
  for (let i = events.length - 1; i >= 0 && events[i][0] === tick; i--) {
    const [, kind, id, target, injury, , , horse] = events[i]
    if (kind === 'fire') cue(id, 'bow', 0.43)
    if (kind === 'draw-sword') cue(id, 'draw', 0.33, 'gear')
    if (kind === 'draw-lance' || kind === 'draw-bow') cue(id, 'stow', 0.28, 'gear')
    if (kind === 'mount-down' || kind === 'mount-loose') cue(id, 'neigh', 0.32)
    if (kind === 'mount-down' || kind === 'death') cue(id, 'fall', 0.52, 'fall', 0.24)
    if (kind === 'death') cue(id, 'dying', 0.38)
    if (!injury && !horse) continue

    const blocked = kind.endsWith('-block')
    if (kind.startsWith('arrow')) {
      if (blocked) cue(target, 'shield', 0.53, 'block')
      else cue(target, 'pierce', 0.39, 'arrow')
    } else if (blocked) {
      const pole = units[id].k === 1 || kind.startsWith('brace') || kind.startsWith('charge')
      cue(target, pole ? 'guard' : 'clash', 0.63, 'block')
    } else if (/^(charge|checked|brace)/.test(kind)) {
      cue(target, 'charge', 0.75, 'impact')
    } else {
      const spear = units[id].k === 1 || (units[id].k === 3 && kind.startsWith('strike'))
      cue(target, spear ? 'point' : 'cut', horse ? 0.45 : 0.56, 'blade')
    }
    // A shield can let some damage through. Neither that nor a horse
    // injury should sound like a direct wound to its owner.
    if (injury && !blocked && units[target].dead !== tick)
      cue(target, 'hurt', injury >= 21 ? 0.39 : 0.3, 'hurt', 0.045)
  }
}

export function spatial(camera, u) {
  const dx = u.x - camera.position.x,
    dz = u.z - camera.position.z,
    right = camera.matrixWorld.elements,
    distance = Math.hypot(dx, dz, camera.position.y - (u.y ?? 1))
  const side = (right[0] * dx + right[2] * dz) / Math.max(4, distance * 0.76)
  return {
    pan: Math.max(-0.92, Math.min(0.92, side)),
    volume: 0.32 + 0.68 / (1 + distance * 0.044),
    cutoff: 3200 + 13300 / (1 + distance * 0.048),
  }
}

// Listen to the nearest moving horse and infantryman. Use the same stride
// clocks as art.js so changing playback speed changes cadence, not pitch.
export function footfalls(camera) {
  const previous = new Map()
  return function movement(b, pose, following, queue) {
    const f = pose - b.tick + 1
    let foot,
      rider,
      nearestFoot = Infinity,
      nearestHorse = Infinity
    for (const u of b.units) {
      if (!u.hp || (u.fall && !u.up) || u.vx ** 2 + u.vz ** 2 < 0.36) continue
      const d =
        following === u.id ? 0 : (camera.position.x - u.x) ** 2 + (camera.position.z - u.z) ** 2
      if (u.mounted && d < nearestHorse) {
        nearestHorse = d
        rider = u
      } else if (!u.mounted && d < nearestFoot) {
        nearestFoot = d
        foot = u
      }
    }
    for (const u of [foot, rider]) {
      if (!u) continue
      const name = u.mounted ? 'hoof' : 'step'
      const cycle = u.mounted
        ? (strideAt(u, b.tick, f) ?? 0) + u.id * 0.3677
        : (marchAt(u, b.tick, f)?.phase ?? u.path * 3.9 + u.id * 2.31) / (2 * Math.PI)
      const phase = cycle % 1
      const beat =
        u.mounted && u.speed > 3
          ? Math.floor(cycle) * 4 + (phase < 0.14 ? 0 : phase < 0.32 ? 1 : phase < 0.5 ? 2 : 3)
          : Math.floor(cycle * 2)
      const last = previous.get(name)
      if (last?.u === u && last.beat !== beat) {
        const gain = u.mounted ? (beat % 4 ? 0.31 : 0.4) : 0.24
        const tick = Math.floor(pose),
          id = u.id
        queue.push({ tick, id, name, group: name, gain, delay: 0 })
        // Let equipment move with the stride, leaving gaps between rattles.
        if (beat % (u.mounted ? 4 : 2) === 0) {
          const gear = u.mounted ? 'tack' : 'harness'
          queue.push({ tick, id, name: gear, group: gear, gain: 0.135, delay: 0.045 })
        }
      }
      previous.set(name, { u, beat })
    }
  }
}
