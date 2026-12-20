// This module supplies "three" only to company.js in the lab's import map.
// The game's renderer, animation sources and all other mixers keep their own Three.
import * as T from 'three'
export * from 'three'

const lifted = new WeakMap()
const poses = new WeakMap()
const cuts = new Set(['CavalryCut/upper', 'Act_27/upper', 'Act_28/upper'])
export const poseOf = root => poses.get(root)

// Unwrap the double cover of SO(3) once per authored track. Pick a common
// hemisphere at clip start (local wrist with positive w), never per display frame.
function wristTrack(clip) {
  if (!lifted.has(clip)) {
    const track = clip.tracks.find(t => t.name === 'HandR.quaternion')?.clone()
    if (!track) return null
    const a = track.values
    for (let i = 0; i < a.length; i += 4) {
      let dot = a[i + 3]
      if (i) {
        dot = 0
        for (let k = 0; k < 4; k++) dot += a[i + k] * a[i + k - 4]
      }
      if (dot < 0) for (let k = 0; k < 4; k++) a[i + k] *= -1
    }
    lifted.set(clip, track.createInterpolant())
  }
  return lifted.get(clip)
}

// No dependence on the last rendered pose. The underlying mixer still owns
// all other channels. Unit weight keeps the authored wrist at full extension.
export function blendWrist(hand, layers) {
  // At full weight the original mixer already has the authored orientation.
  if (layers.some(r => cuts.has(r.clip.name) && r.w === 1)) return false
  const q = [0, 0, 0, 0]
  let weight = 0, attack = 0
  for (const {clip, time, w} of layers) {
    if (!clip.name.endsWith('/upper')) continue
    const v = wristTrack(clip)?.evaluate(time)
    if (!v) return false
    for (let k = 0; k < 4; k++) q[k] += v[k] * w
    weight += w
    if (cuts.has(clip.name)) attack += w
  }
  if (Math.abs(weight - 1) > .0001 || Math.hypot(...q) < .2 || !attack) return false
  // At negligible attack weights preserve the existing idle / impact mix.
  const f = Math.min(1, attack / .05)
  hand.slerp(new T.Quaternion(...q).normalize(), f * f * (3 - 2 * f))
  return true
}

export class AnimationMixer extends T.AnimationMixer {
  #clips = new Set()
  #original
  #hand
  stopAllAction() {
    // Three restores bind channels when the action signature changes.
    this.#original = null
    return super.stopAllAction()
  }
  clipAction(...args) {
    const a = super.clipAction(...args)
    if (a) this.#clips.add(a)
    return a
  }
  update(dt) {
    const root = this.getRoot()
    this.#hand ??= root.getObjectByName('HandR')
    // companyPool restored its pre-IK value. Restore the mixer value too
    // before Three's unchanged-property optimization and before any A/B switch.
    if (this.#original) {
      this.#hand.quaternion.copy(this.#original)
      this.#original = null
    }
    const result = super.update(dt)
    const layers = []
    for (const a of this.#clips) {
      const w = a.getEffectiveWeight()
      if (a.isScheduled() && w > 0) layers.push({clip:a.getClip(), time:a.time, w})
    }
    let corrected = false
    if (root.parent?.userData.calibrated && this.#hand && layers.some(r => cuts.has(r.clip.name))) {
      this.#original = this.#hand.quaternion.clone()
      corrected = blendWrist(this.#hand.quaternion, layers)
    }
    poses.set(root, {corrected, layers:layers.map(({clip,time,w}) => ({
      name:clip.name, phase:time / clip.duration, weight:w
    }))})
    return result
  }
}
