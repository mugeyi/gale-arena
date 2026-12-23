import { compileGaits, deferEuler, updateSkin } from './pose-sampler.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import { strides, gaitWeights } from './horse-clock.js'
export { strides, gaitWeights }
function palette(use) {
  const geo = mergeGeometries(use.map((m) => m.geometry))
  const palettes = []
  for (const [k, tint] of [
    [3, [0.76, 0.72, 0.71]],
    [4, [1.08, 0.92, 0.74]],
    [5, [2.42, 7.5, 14.5]],
  ]) {
    for (let team = 0; team < 2; team++) {
      const colors = geo.attributes.color.clone()
      let n = 0
      for (const m of use) {
        const coat = /^(Coat|body1|hair1)/.test(m.name)
        for (let j = 0; j < m.geometry.attributes.position.count; j++, n++) {
          const r = colors.getX(n),
            g = colors.getY(n),
            b = colors.getZ(n)
          if (coat && r > g * 1.25) {
            if (k === 5)
              colors.setXYZ(n, Math.min(1, r * 2.55), Math.min(1, r * 2.45), Math.min(1, r * 2.32))
            else colors.setXYZ(n, r * tint[0], g * tint[1], b * tint[2])
          }
          if (team && m.name.startsWith('saddle1') && r > g * 5 && r > 0.18 && b > g * 0.62)
            colors.setXYZ(n, r * 0.15, r * 0.3, r * 0.83)
        }
      }
      const variant = new T.BufferGeometry()
      for (const [key, v] of Object.entries(geo.attributes))
        variant.setAttribute(key, key === 'color' ? colors : v)
      variant.setIndex(geo.index)
      palettes[2 * k + team] = variant
    }
  }
  return palettes
}
export async function prepareHorses(data, lowData) {
  const loader = new GLTFLoader()
  const asset = data
    ? await loader.parseAsync(data, '')
    : await loader.loadAsync(new URL('./horse-motion/horse.glb', import.meta.url).href)
  const root = asset.scene
  const pieces = []
  root.traverse((o) => {
    if (o.isSkinnedMesh) pieces.push(o)
  })
  // A single skin and draw call per mount. Game reins and irons attach
  // to live hands and boots instead of the riderless studio harness.
  const body = root.getObjectByName('Coat')
  const use = pieces.filter((m) => !/^(Preview|stirrup)/.test(m.name))
  const palettes = palette(use)
  let field = palettes
  if (!data || lowData) {
    const low = lowData
      ? await loader.parseAsync(lowData, '')
      : await loader.loadAsync(new URL('./horse-motion/field.glb', import.meta.url).href)
    const lowMeshes = []
    low.scene.traverse((m) => {
      if (m.isSkinnedMesh) {
        if (m.skeleton.bones.some((b, i) => body.skeleton.bones[i]?.name !== b.name))
          throw Error('Incompatible field skeleton')
        lowMeshes.push(m)
      }
    })
    field = palette(lowMeshes)
  }
  for (const m of pieces) if (m !== body) m.removeFromParent()
  body.geometry = palettes[6]
  body.frustumCulled = false
  body.castShadow = body.receiveShadow = true
  body.material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.76 })
  // Remove only channels identical to the bind transform across all clips.
  const animations = asset.animations
  for (const clip of animations) {
    clip.tracks = clip.tracks.filter((t) => !t.name.endsWith('.scale'))
    clip.optimize()
  }
  for (const n of Object.keys(strides))
    if (!animations.some((a) => a.name === n)) throw Error('Missing horse action ' + n)
  return { root, palettes, field, animations, targets: plantTracks(root, animations), bindGaits: compileGaits(animations) }
}

// The renderer samples absolute path and time, never a previous display frame.
export function horsePool(scene, source, terrain) {
  const actors = new Map()
  function create(u) {
    const root = clone(source.root),
      mesh = root.getObjectByName('Coat')
    root.name = 'Mount-' + u.id
    root.matrixAutoUpdate = false
    root.userData.posedWorld = true
    if (source.bindGaits) deferEuler(mesh.skeleton.bones)
    mesh.skeleton.update = updateSkin
    mesh.geometry = source.palettes[2 * u.k + u.team]
    const mixer = new T.AnimationMixer(root)
    const actions = Object.fromEntries(source.animations.map((c) => [c.name, mixer.clipAction(c)]))
    const bones = Object.fromEntries(mesh.skeleton.bones.map((b) => [b.name, b]))
    const seat = new T.Matrix4()
    scene.add(root)
    const restore = Object.values(bones)
      .filter((b) => /^(Upper|Carpus|Elbow|Hock|Fetlock|Stifle|Neck[012])/.test(b.name))
      .map((b) => [b, b.quaternion.clone()])
    return {
      root,
      mesh,
      mixer,
      actions,
      sample: source.bindGaits?.(bones),
      active: [],
      gaits: Object.entries(actions),
      saddleInverse: mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(bones.Saddle)],
      bones,
      seat,
      restore,
      bit(side) {
        return point(bones[side < 0 ? 'BitL' : 'BitR'])
      },
    }
  }
  function activate(a, u, speed, path, seconds, fall, cycle) {
    const weights = gaitWeights(speed * (1 - fall))
    for (const [name, action] of a.gaits) {
      let w = 0
      for (const gait of weights) if (gait[0] === name) w = gait[1]
      if (!w) {
        if (action.isScheduled()) {
          // Preserve AnimationMixer activation order through gait switches.
          const i = a.active.indexOf(action)
          a.active[i] = a.active[a.active.length - 1]
          a.active.pop()
          action.stop()
        }
        continue
      }
      if (!action.isScheduled()) a.active.push(action)
      action.play().setEffectiveWeight(w)
      const stride = strides[name]
      const phase = (stride ? (cycle ?? path / stride) : seconds / 3.6) + u.id * 0.3677
      action.time = phase - Math.floor(phase)
    }
    return weights
  }
  return {
    // Only pre-sample existing rigs. First-use creation stays in scene order.
    queue(queue, u, speed, path, seconds, fall, cycle) {
      const a = actors.get(u.id)
      if (!a?.sample?.queue) return
      a.pending = activate(a, u, speed, path, seconds, fall, cycle)
      a.job = a.sample.queue(queue, a.active)
    },
    begin() {
      for (const a of actors.values()) {
        a.root.visible = false
        a.pending = a.job = null
      }
    },
    pose(u, base, speed, path, seconds, fall = 0, alpha = 1, near = true, cycle) {
      let a = actors.get(u.id)
      if (!a) {
        a = create(u)
        actors.set(u.id, a)
      }
      const { root, mixer, mesh, bones } = a
      mesh.geometry = (near ? source.palettes : source.field)[2 * u.k + u.team]
      if (alpha < 0.999) {
        if (!a.fade) {
          a.fade = source.root.getObjectByName('Coat').material.clone()
          a.fade.transparent = true
        }
        mesh.material = a.fade
        a.fade.opacity = alpha
      } else mesh.material = source.root.getObjectByName('Coat').material
      root.visible = true
      root.matrix.copy(base)
      root.matrixWorldNeedsUpdate = true
      const weights = a.pending ?? activate(a, u, speed, path, seconds, fall, cycle)
      a.pending = null
      if (a.sample) a.sample(a.active, a.job)
      else {
        for (const [b, q] of a.restore) if (!b.quaternion.equals(q)) b.quaternion.copy(q)
        mixer.update(0)
        for (const [b, q] of a.restore) q.copy(b.quaternion)
      }
      a.job = null
      if (fall > 0) {
        for (const k of ['FL', 'FR', 'HL', 'HR']) {
          const sign = k[0] === 'F' ? 1 : -1
          bones[(sign > 0 ? 'Carpus' : 'Hock') + k].rotateZ(-sign * fall * 0.91)
        }
      }
      root.updateMatrixWorld(true)
      if (!fall && (near || weights.length > 1))
        correctFeet(a, weights, source.targets, base, near ? terrain : null)
      a.seat.multiplyMatrices(bones.Saddle.matrixWorld, a.saddleInverse)
      return a
    },
  }
}

// Keep target positions independent from the nonlinear blending of rotations.
const legs = ['FL', 'FR', 'HL', 'HR']
const point = (b) => new T.Vector3().setFromMatrixPosition(b.matrixWorld)
// pose() updates the hierarchy first and align() refreshes each changed branch.
// Read those matrices directly instead of walking the ancestors for every hoof.
const position = new T.Vector3(), scale = new T.Vector3()
function orientation(bone, target) {
  bone.matrixWorld.decompose(position, target, scale)
  return target
}
function plantTracks(root, animations) {
  const mixer = new T.AnimationMixer(root),
    tracks = {}
  const feet = legs.map((k) => root.getObjectByName('Hoof' + k))
  for (const clip of animations) {
    const a = mixer.clipAction(clip).play()
    const frames = []
    for (let i = 0; i <= 60; i++) {
      a.time = i / 60
      mixer.update(0)
      root.updateMatrixWorld(true)
      frames.push(feet.map(point))
    }
    tracks[clip.name] = frames
    a.stop()
  }
  mixer.uncacheRoot(root)
  return tracks
}
// These chains were composed at the start of this pose. Only the current
// pivot changes; the next solve reads the translated child joints.
function followPivot(bone) {
  bone.matrixWorld.multiplyMatrices(bone.parent.matrixWorld, bone.matrix)
  for (const child of bone.children) followPivot(child)
}
const pivot = new T.Vector3(), direction = new T.Vector3(), desired = new T.Vector3()
const turn = new T.Quaternion(), parentRotation = new T.Quaternion(), correction = new T.Quaternion()
function align(b, child, goal) {
  pivot.setFromMatrixPosition(b.matrixWorld)
  turn.setFromUnitVectors(
    direction.setFromMatrixPosition(child.matrixWorld).sub(pivot).normalize(),
    desired.copy(goal).sub(pivot).normalize(),
  )
  orientation(b.parent, parentRotation)
  b.quaternion.premultiply(correction.copy(parentRotation).invert().multiply(turn).multiply(parentRotation))
  b.updateWorldMatrix(false, false)
  for (const node of b.children) followPivot(node)
}
function correctFeet(a, weights, tracks, base, terrain) {
  const world = new T.Quaternion()
  for (const [j, k] of legs.entries()) {
    const f = k[0] === 'F',
      b = a.bones
    const limb = [
      b['Upper' + k],
      b[(f ? 'Elbow' : 'Stifle') + k],
      b[(f ? 'Carpus' : 'Hock') + k],
      b['Fetlock' + k],
      b['Hoof' + k],
    ]
    const [upper, elbow, wrist, fet, hoof] = limb
    const target = new T.Vector3()
    for (const [name, w] of weights) {
      const t = a.actions[name].time * 60,
        i = Math.min(59, Math.floor(t))
      const frames = tracks[name]
      target.addScaledVector(frames[i][j], w * (i + 1 - t)).addScaledVector(frames[i + 1][j], w * (t - i))
    }
    const height = target.y
    target.applyMatrix4(base)
    if (terrain)
      target.y += T.MathUtils.clamp(terrain(target.x, target.z) + height - target.y, -0.115, 0.115)
    const delta = target.sub(point(hoof))
    if (delta.lengthSq() < 1e-7) continue
    const goal = point(fet).add(delta)
    const radius = f ? 0.373 : 0.397,
      shin = f ? 0.378 : 0.385
    const up = point(upper),
      mid = point(elbow)
    orientation(fet, world)
    // When two blended bones approach full extension, release the elbow
    // just enough to reach the target without scaling any segment.
    if (mid.distanceTo(goal) > radius + shin - 0.0001) {
      const line = goal.clone().sub(up),
        d = line.length(),
        l = mid.distanceTo(up)
      const along = Math.min(l, (d * d + l * l - (radius + shin - 0.0001) ** 2) / (2 * d))
      line.normalize()
      const side = mid.clone().sub(up)
      side.addScaledVector(line, -side.dot(line)).normalize()
      align(
        upper,
        elbow,
        up
          .addScaledVector(line, along)
          .addScaledVector(side, Math.sqrt(Math.max(0, l * l - along * along))),
      )
    }
    const start = point(elbow),
      line = goal.clone().sub(start)
    const d = line.length(),
      x = (d * d + radius * radius - shin * shin) / (2 * d)
    line.normalize()
    const forward = new T.Vector3().setFromMatrixColumn(base, 0)
    const side = forward.addScaledVector(line, -forward.dot(line)).normalize()
    const center = start
      .addScaledVector(line, x)
      .addScaledVector(side, (f ? 1 : -1) * Math.sqrt(Math.max(0, radius * radius - x * x)))
    align(elbow, wrist, center)
    align(wrist, fet, goal)
    fet.quaternion.copy(orientation(wrist, new T.Quaternion()).invert().multiply(world))
    fet.updateMatrixWorld(true)
  }
}
