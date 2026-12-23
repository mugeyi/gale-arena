import { AnimationMixer, InterpolateLinear, InterpolateDiscrete, Quaternion } from 'three'
import { poseKernel } from './pose-kernel.js'

const { sample, blend } = poseKernel(Quaternion)

// These authored layers have a common channel order and share a handful of
// key timelines. Sample each timeline once, retaining double precision and
// Three's quaternion interpolation, including exact-key and end behaviour.
function compile(clip, names) {
  const groups = []
  const initial = new Float64Array(names.length * 4)
  if (clip.tracks.length !== names.length) return null
  for (let i = 0; i < names.length; i++) {
    const track = clip.tracks[i]
    const { times, values } = track
    if (track.name !== names[i] || !times.length) return null
    const size = track.getValueSize()
    const type = track.getInterpolation()
    if (type !== InterpolateLinear && type !== InterpolateDiscrete) return null
    if (size !== (names[i].endsWith('.position') ? 3 : 4)) return null
    const offset = i * 4
    initial.set(values.subarray(0, size), offset)
    if (times.length === 1 || (size === 4 && values.every((v, j) => v === values[j % 4]))) continue
    let group = groups.find((g) => g.times.length === times.length && times.every((v, j) => v === g.times[j]))
    if (!group) {
      group = { times, tracks: [] }
      groups.push(group)
    }
    group.tracks.push({ offset, values, size, discrete: type === InterpolateDiscrete })
  }
  return { groups, initial, duration: clip.duration }
}

// Numeric clip IDs keep per-frame worker messages independent of clip names.
function makeBank(compiled, layers) {
  const ids = new Map(), clips = []
  for (const [key, clip] of compiled) {
    ids.set(key, clips.length)
    clips.push({ ...clip, layer: clip.layer === 'upper' ? 1 : 0 })
  }
  return { ids, clips, layers, size: layers.reduce((n, layer) => n + layer.size, 0) }
}

// The five mount clips share the same 1-second cadence and binding layout.
// Store translations first and rotations next so each range blends with
// the original operation. Keep the mixer path for nonstandard assets.
export function compileGaits(clips) {
  const compiled = new Map()
  let names, split
  for (const clip of clips) {
    const positions = clip.tracks.filter(t => t.name.endsWith('.position'))
    const rotations = clip.tracks.filter(t => t.name.endsWith('.quaternion'))
    const tracks = positions.concat(rotations)
    if (tracks.length !== clip.tracks.length || clip.duration !== 1) return null
    names ??= tracks.map(t => t.name)
    split ??= positions.length * 4
    const data = compile({ tracks, duration: 1 }, names)
    if (!data) return null
    compiled.set(clip, data)
  }
  const bank = makeBank(compiled, [{ size: names.length * 4, position: 0, end: split }])
  return bones => {
    const targets = names.map(name => {
      const [bone, key] = name.split('.')
      return bones[bone][key]
    })
    const out = new Float64Array(names.length * 4), tmp = out.slice()
    const outputs = [out]
    const apply = (active, job) => {
      if (!job?.read(outputs)) mix(active)
      write()
    }
    apply.queue = (queue, active) => queue.submit(bank, active, true)
    return apply
    function mix(active) {
      let total = 0
      for (const action of active) {
        const weight = action.getEffectiveWeight()
        sample(compiled.get(action.getClip()), action.time, total ? tmp : out)
        if (total) blend(out, tmp, weight / (total + weight), 0, split)
        total += weight
      }
    }
    function write() {
      for (let j = 0; j < targets.length; j++) {
        const target = targets[j], i = j * 4
        if (target.x !== out[i] || target.y !== out[i+1] || target.z !== out[i+2] ||
            (i >= split && target.w !== out[i+3])) target.fromArray(out, i)
      }
    }
  }
}

// Retain the supplied mixer for custom observers (the combat lab) or
// nonstandard assets. Never rewrite clips shared with the motion tools.
export function compileLayers(clips, Mixer) {
  if (Mixer !== AnimationMixer) return null
  const layouts = new Map()
  const compiled = new Map()
  for (const [name, clip] of Object.entries(clips)) {
    const layer = name.split('/').at(-1)
    if (layer !== 'upper' && layer !== 'base') return null
    if (!layouts.has(layer))
      layouts.set(
        layer,
        clip.tracks.map((t) => t.name),
      )
    const data = compile(clip, layouts.get(layer))
    if (!data) return null
    compiled.set(name, { ...data, layer })
  }
  if (layouts.size !== 2) return null
  const bank = makeBank(compiled, ['base', 'upper'].map(layer => {
    const names = layouts.get(layer)
    return { size: names.length * 4, position: names.indexOf('Pelvis.position') * 4 }
  }))
  return (bones) => {
    const buffers = {}
    for (const [layer, names] of layouts) {
      const targets = names.map((name) => {
        const [bone, key] = name.split('.')
        return bones[bone][key]
      })
      const rest = new Float64Array(4 * names.length)
      targets.forEach((t, i) => t.toArray(rest, 4 * i))
      buffers[layer] = {
        targets,
        rest,
        position: names.indexOf('Pelvis.position') * 4,
        out: rest.slice(),
        tmp: rest.slice(),
        weight: 0,
      }
    }
    const layers = [buffers.base, buffers.upper]
    const outputs = layers.map(b => b.out)
    const apply = (rows, job) => {
      if (!job?.read(outputs, layers)) mix(rows)
      write()
    }
    apply.queue = (queue, rows) => queue.submit(bank, rows, false)
    return apply
    function mix(rows) {
      for (const [name, phase, w] of rows) {
        if (w <= 0) continue
        const clip = compiled.get(name)
        const b = buffers[clip.layer]
        sample(clip, phase * clip.duration, b.weight ? b.tmp : b.out)
        const total = b.weight + w
        if (b.weight) blend(b.out, b.tmp, w / total, b.position)
        b.weight = total
      }
    }
    function write() {
      for (const b of layers) {
        const { out, targets, position } = b
        if (b.weight < 1) blend(out, b.rest, 1 - b.weight, position)
        b.weight = 0
        for (let j = 0; j < targets.length; j++) {
          const target = targets[j],
            i = j * 4
          if (
            target.x !== out[i] ||
            target.y !== out[i + 1] ||
            target.z !== out[i + 2] ||
            (i !== position && target.w !== out[i + 3])
          )
            target.fromArray(out, i)
        }
      }
    }
  }
}
// These cloned rigs animate quaternions directly. Avoid converting every
// intermediate IK rotation to Euler angles. Restore Three's normal two-way
// binding on first access, even for callers that retain the Euler reference.
// Keep the hot Bone object itself unchanged. Defining an accessor on each
// Bone makes frequent reads of position, matrix and parent more expensive.
const deferredRotations = new WeakMap()
function ignoreRotation() {}
const angleKeys = ['_x', '_y', '_z', '_order']
function restoreRotation(rotation) {
  const { q, sync, order } = deferredRotations.get(rotation)
  deferredRotations.delete(rotation)
  for (const key of angleKeys) {
    Object.defineProperty(rotation, key, {
      value: key === '_order' ? order : 0, writable: true, enumerable: true, configurable: true,
    })
  }
  q._onChange(sync)
  sync()
}
const angleAccessors = Object.fromEntries(angleKeys.map(key => [key, {
  configurable: true,
  enumerable: true,
  get() { restoreRotation(this); return this[key] },
  set(value) { restoreRotation(this); this[key] = value },
}]))

export function deferEuler(bones) {
  for (const bone of bones) {
    const q = bone.quaternion, rotation = bone.rotation, sync = q._onChangeCallback
    if (!q._onChange || !sync || deferredRotations.has(rotation) ||
        !angleKeys.every(key => Object.getOwnPropertyDescriptor(rotation, key)?.configurable)) continue
    deferredRotations.set(rotation, { q, sync, order: rotation.order })
    q._onChange(ignoreRotation)
    Object.defineProperties(rotation, angleAccessors)
  }
}

// Each cloned rig owns a fixed skeleton. Three mutates the world matrices
// in place, so keep live references in palette order, never cached poses.
const skinInputs = new WeakMap()
// Write world times inverse bind directly
// to Three's current skin buffer (it can be replaced by computeBoneTexture).
// Keep the full fourth row as well, including the sign of zero.
export function updateSkin() {
  let inputs = skinInputs.get(this)
  if (!inputs || inputs.inverses !== this.boneInverses) {
    inputs = { inverses: this.boneInverses, worlds: this.bones.map(bone => bone.matrixWorld.elements) }
    skinInputs.set(this, inputs)
  }
  const { worlds, inverses } = inputs
  const dst = this.boneMatrices
  for (let i = 0; i < worlds.length; i++) {
    const a = worlds[i], b = inverses[i].elements
    // Read each world column once, before the four dot products. The
    // palette is Float32 but the products must keep JS double precision.
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3]
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7]
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11]
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15]
    for (let j = 0; j < 16; j += 4) {
      const k = i * 16 + j
      const x = b[j],
        y = b[j + 1],
        z = b[j + 2],
        w = b[j + 3]
      dst[k] = a00 * x + a10 * y + a20 * z + a30 * w
      dst[k + 1] = a01 * x + a11 * y + a21 * z + a31 * w
      dst[k + 2] = a02 * x + a12 * y + a22 * z + a32 * w
      dst[k + 3] = a03 * x + a13 * y + a23 * z + a33 * w
    }
  }
  if (this.boneTexture) this.boneTexture.needsUpdate = true
}
