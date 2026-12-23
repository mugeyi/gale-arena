import { compileLayers, deferEuler, updateSkin } from './pose-sampler.js'
import { equip } from './armour.js'
import { combatLayers } from './combat-clips.js'
import { dismounted } from './combat-v2/mounted-data.js'
import { guide, prepare, easeLance } from './combat-v2/movement.js'
import { holdPike, prepareGrip } from './pike-grip.js'
import { holdLance } from './lance-pose.js'
import { pikeHands } from './pike-hands.js'
import { prepareSword, guardShield, cutSword } from './sword-shield.js'
import { arrowRest, arrowLength, drawAxis, drawLength, pushTime, drawPoint, supportGrip } from './bow-release.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { plantFeet } from './footwork.js'
import { gaitWeights } from './horse-clock.js'
import { riderAim, trailSample } from './view-motion.js'
import { ease } from './motion.js'
import { ground, hz } from './sim.js'
import { offhandSocket } from './contact-pose.js'
import { timing } from './mocap-timing.js'
const V = T.Vector3,
  M = T.Matrix4,
  Q = T.Quaternion
const pos = (m) => new V().setFromMatrixPosition(m)
const rot = (m) => new Q().setFromRotationMatrix(m)
const restY = new V(0, 1, 0)
const unit = new V(1, 1, 1)
const cycle = (x) => x - Math.floor(x)
const lower = /^(Pelvis|Root|Thigh|Calf|Foot|Toe|Ankle|Quad)/
export async function prepareCompany(bytes, motionBytes, riderBytes, arsenalBytes) {
  const loader = new GLTFLoader()
  const query = !bytes && new URLSearchParams(location.search)
  const library =
    query && query.has('cmuMotion') ? './human-motion/mocap/sword.glb' : './human-motion/mixamo/company.glb'
  const gltf = bytes
    ? await loader.parseAsync(bytes, '')
    : await loader.loadAsync(new URL('./human-motion/v4/company.glb', import.meta.url).href)
  const motion = motionBytes
    ? await loader.parseAsync(motionBytes, '')
    : query && !query.has('legacyMotion')
      ? await loader.loadAsync(new URL(library, import.meta.url).href)
      : null
  const riders = riderBytes
    ? await loader.parseAsync(riderBytes, '')
    : query && motion && !query.has('cmuMotion')
      ? await loader.loadAsync(new URL('./human-motion/riders/riders.glb', import.meta.url).href)
      : null
  const arsenal = arsenalBytes
    ? await loader.parseAsync(arsenalBytes, '')
    : query && riders ? await loader.loadAsync(new URL('./human-motion/arsenal/arsenal.glb', import.meta.url).href) : null
  const root = gltf.scene
  const meshes = []
  root.traverse((o) => {
    if (o.isSkinnedMesh) {
      meshes.push(o.name)
      o.frustumCulled = false
      o.castShadow = o.receiveShadow = true
      o.material = new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.79,
        metalness: o.name === 'sallet1' ? 0.52 : 0.035,
      })
    }
  })
  const palettes = {}
  for (const n of meshes) {
    const g = root.getObjectByName(n).geometry
    const blue = new T.BufferGeometry()
    for (const [k, v] of Object.entries(g.attributes)) blue.setAttribute(k, k === 'color' ? v.clone() : v)
    blue.setIndex(g.index)
    const c = blue.attributes.color
    for (let i = 0; i < c.count; i++) {
      const r = c.getX(i),
        g = c.getY(i),
        b = c.getZ(i)
      if (
        (Math.abs(r - 0.227) < 0.012 && Math.abs(g - 0.028) < 0.006 && Math.abs(b - 0.02) < 0.006) ||
        (n === 'hood1' && r > g * 3)
      )
        c.setXYZ(i, 0.023, 0.076, 0.19)
    }
    palettes[n] = [g, blue]
  }
  const clips = {}
  for (const c of gltf.animations.concat(motion?.animations ?? [], riders?.animations ?? [], arsenal?.animations ?? [])) {
    // Keep the bind offsets of the limbs. The only animated translation
    // is the pelvis, so there is no second source of root motion.
    const use = c.tracks.filter((tr) => tr.name.endsWith('.quaternion') || tr.name === 'Pelvis.position')
    for (const top of [true, false]) {
      const name = c.name + (top ? '/upper' : '/base')
      clips[name] = new T.AnimationClip(
        name,
        c.duration,
        use.filter((tr) => lower.test(tr.name) !== top),
      )
    }
  }
  return { root, clips, palettes, meshes, bindLayers: compileLayers(clips, T.AnimationMixer) }
}
// Walk the fixed GLB hierarchy in parent-first order. Finger chains have
// no attachments or IK inputs. Their final parent transforms are known
// only after weapon and shield contact, so publish them once at frame end.
function poseHierarchy(root) {
  const body = [], fingers = []
  root.traverse(node => {
    if (node === root) return
    if (node.isBone && /^(Finger|Thumb)/.test(node.name)) fingers.push(node)
    else body.push(node)
  })
  function update(list, compose = true) {
    for (let i = 0; i < list.length; i++) {
      const node = list[i]
      if (node.isSkinnedMesh) {
        node.updateMatrixWorld(true)
      } else {
        if (compose && node.matrixAutoUpdate) node.matrix.compose(node.position, node.quaternion, node.scale)
        node.matrixWorld.multiplyMatrices(node.parent.matrixWorld, node.matrix)
        node.matrixWorldNeedsUpdate = false
      }
    }
  }
  return {
    update(compose = true) {
      root.updateWorldMatrix(false, false, true)
      update(body, compose)
    },
    // Fingers are only needed at publication. Contact corrections may
    // revisit a wrist several times, but only the sockets are read here.
    hand: updateHand,
    forearm: updateThrough,
    finish() { update(fingers) },
  }
}
function create(source, scene, u, deferFingers) {
  const root = clone(source.root)
  root.name = 'Soldier-' + u.id
  root.matrixAutoUpdate = false
  root.userData.posedWorld = true
  // SkeletonUtils clones per mesh. Reunite only skins that shared one
  // skeleton in the GLB, keeping the palette private to this character.
  const skins = new Map()
  for (const n of source.meshes) {
    const o = root.getObjectByName(n)
    const original = source.root.getObjectByName(n).skeleton
    if (skins.has(original)) o.skeleton = skins.get(original)
    else {
      o.skeleton.update = updateSkin
      skins.set(original, o.skeleton)
    }
    o.geometry = source.palettes[n][u.team]
    if (n !== 'Uniform') o.visible = (n === 'hood1') === (u.k === 2 || u.k === 4)
  }
  const uniform = root.getObjectByName('Uniform')
  if (u.k === 1) {
    source.pikeUniform ??= []
    uniform.geometry = source.pikeUniform[u.team] ??= pikeHands(uniform)
  }
  const skin = uniform.skeleton
  const bones = {},
    inv = {}
  skin.bones.forEach((b, i) => {
    bones[b.name] = b
    inv[b.name] = skin.boneInverses[i]
  })
  if (deferFingers && source.bindLayers) deferEuler(skin.bones)
  const sample = source.bindLayers?.(bones)
  const mixer = sample ? null : new T.AnimationMixer(root)
  const actions = new Map()
  scene.add(root)
  const socket = (n, target = new M()) => {
    const world = bones[n].matrixWorld
    return target.multiplyMatrices(world, inv[n]).copyPosition(world)
  }
  const wrists = u.k === 1 ? [bones.HandL, bones.HandR].map(b => [b, b.position.clone()]) : []
  const restore = sample ? [] : [
    'ThighL', 'ThighR', 'CalfL', 'CalfR', 'FootL', 'FootR', 'UpperL', 'UpperR',
    'ForearmL', 'ForearmR', 'HandL', 'HandR', 'Lumbar', 'Thorax',
  ].map(name => [bones[name], bones[name].quaternion.clone()])
  const hierarchy = deferFingers && sample ? poseHierarchy(root) : null
  const updatePose = hierarchy ? hierarchy.update : () => root.updateMatrixWorld(true)
  return { k: u.k, team: u.team, root, mixer, actions, bones, socket, wrists, restore, hierarchy, updatePose,
    skins, sample, outfit: equip(source, root, u) }
}
// Analytic two-link solve using the baked bend plane. Preserve the hand or
// ankle orientation independently of the changes to its parent chain.
// The two intermediate IK rotations only need the wrist/ankle transform.
// Its fingers, toes and weapon sockets follow once the final rotation is set.
// During an IK iteration only the pivot changed. The descendants already
// have current local matrices from the full sample or previous correction.
function propagate(bone, end) {
  bone.matrixWorld.multiplyMatrices(bone.parent.matrixWorld, bone.matrix)
  if (bone !== end) for (const child of bone.children) propagate(child, end)
}
function updateThrough(bone, end) {
  bone.updateWorldMatrix(false, false)
  for (const child of bone.children) propagate(child, end)
}
function updateHand(hand) {
  hand.updateWorldMatrix(false, false)
  for (const child of hand.children) {
    if (!child.name.startsWith('Finger') && !child.name.startsWith('Thumb')) child.updateWorldMatrix(false, true)
  }
}
// Synchronous IK scratch. No goal, socket or returned pose retains these values.
const parentQ = new Q(), deltaQ = new Q(), localQ = new Q()
const jointBase = new V(), jointMid = new V(), jointTip = new V(), jointAxis = new V()
const jointBend = new V(), jointDir = new V(), jointSocket = new M()
const slotMatrix = new M(), slotAngles = new T.Euler(), slotPosition = new V()
function aim(b, from, to, end) {
  parentQ.setFromRotationMatrix(b.parent.matrixWorld)
  deltaQ.setFromUnitVectors(from.normalize(), to.normalize())
  b.quaternion.premultiply(localQ.copy(parentQ).invert().multiply(deltaQ).multiply(parentQ))
  if (end) updateThrough(b, end)
  else b.updateWorldMatrix(false, true)
}
function reach(a, n, j, end, matrix, pole) {
  const b = a.bones,
    base = jointBase.setFromMatrixPosition(b[n].matrixWorld),
    mid = jointMid.setFromMatrixPosition(b[j].matrixWorld),
    tip = jointTip.setFromMatrixPosition(b[end].matrixWorld)
  const l = base.distanceTo(mid),
    r = mid.distanceTo(tip)
  const axis = jointAxis.setFromMatrixPosition(matrix).sub(base)
  const len = T.MathUtils.clamp(axis.length(), Math.abs(l - r) + 0.001, l + r - 0.0002)
  axis.normalize()
  const x = (l * l + len * len - r * r) / (2 * len)
  const dir = pole ?? jointDir.copy(mid).sub(base)
  dir.addScaledVector(axis, -dir.dot(axis)).normalize()
  const bend = jointBend.copy(axis)
    .multiplyScalar(x)
    .addScaledVector(dir, Math.sqrt(Math.max(0, l * l - x * x)))
  aim(b[n], mid.sub(base), bend, b[end])
  const pivot = mid.setFromMatrixPosition(b[j].matrixWorld)
  aim(b[j], tip.setFromMatrixPosition(b[end].matrixWorld).sub(pivot), base.addScaledVector(axis, len).sub(pivot), b[end])
  const q = localQ.setFromRotationMatrix(b[end].parent.matrixWorld)
    .invert()
    .multiply(deltaQ.setFromRotationMatrix(matrix))
    .multiply(deltaQ.setFromRotationMatrix(a.socket(end, jointSocket)).invert())
    .multiply(deltaQ.setFromRotationMatrix(b[end].matrixWorld))
  b[end].quaternion.copy(q)
  if (a.hierarchy && (end === 'HandL' || end === 'HandR')) {
    updateHand(b[end])
  } else b[end].updateWorldMatrix(false, true)
}
// Match the two playback rates at impact while keeping the exact simulation
// contact frame. The first and last parts retain their unwarped timing.
export function sweepPhase(age, pre, recovery, shot) {
  const a = shot / Math.max(1, pre)
  const b = (1 - shot) / recovery
  const slope = (a + b) / 2
  const rate = age < 0 ? a : b
  const width = age < 0 ? Math.min(pre, 2) : 3
  const remaining = Math.max(0, 1 - Math.abs(age) / Math.max(width, 0.001))
  return shot + age * (rate + (slope - rate) * remaining ** 2)
}
// Right-foot contact in each baked cycle. The ankle solve uses the same
// stride for all of them so changing speed cannot jump the distance clock.
const contacts = {
  Walk: 47 / 65,
  Run: 33 / 42,
  BowWalk: 54 / 71,
  BowRun: 33 / 42,
  GreatWalk: 61 / 81,
  GreatRun: 26 / 36,
}
// Orders refresh every ten ticks. Braking at each formation waypoint
// must not flip the bow between walk and run twice per order. Integrate
// travel before applying the nonlinear blend and share it across layers.
function bowGait(u, t, metres) {
  const tick = Math.ceil(t)
  if (!trailSample(u, tick - 1)) return null
  const f = t - tick + 1
  function distanceAgo(n) {
    if (t <= n) return 0
    const a = trailSample(u, tick - n - 1)
    const b = trailSample(u, tick - n)
    return a && b ? a.path + (b.path - a.path) * f : undefined
  }
  const recent = distanceAgo(5)
  const prior = distanceAgo(10)
  if (prior === undefined || recent === undefined) return null
  const move = ease(((metres - recent) * hz / 5 - 0.06) / 0.64)
  const run = ease(((metres - prior) * hz / 10 - 1.48) / 0.61)
  return { move, run }
}
const contactFrame = {
  MixCross: 50 / 100,
  MixDown: 37 / 90,
  MixPike: 60 / 106,
  MixGreatDown: 40 / 76,
  MixGreatLow: 55 / 109,
}
// The cross cut accelerates sharply in the take. Compress anticipation more
// than the actual swing, matching the derivative across the impact tick.
function strikeTime(age, pre, recovery, contact) {
  const before = age < 0
  const span = before ? Math.max(1, pre) : recovery
  const u = Math.min(1, Math.abs(age) / span)
  const rate = (before ? contact : 1 - contact) / span
  const hitRate = Math.min(0.039, rate * 2)
  return contact + age * (rate + (hitRate - rate) * (1 - u) ** 2)
}
// The incoming clips are in saddle space. The horse owns travel and the
// simulation owns contact time, including the shortened charge wind-up.
export function riderPlan(state, s, t) {
  const { k, m, u, acting, air, velocity, phase, pre, endTick } = s
  if (k !== 3 && k !== 4) return state
  const step = cycle(phase / (2 * Math.PI))
  function overlay(name, time, weight) {
    if (!(weight > 0.00001)) return
    state.list = state.list.map(([n, p, w]) => [n, p, w * (1 - weight)]).filter(row => row[2] > 1e-7)
    for (const layer of ['/base', '/upper'])
      state.list.push(['Cavalry' + name + layer, T.MathUtils.clamp(time, 0, 0.999999), weight])
  }
  if (air?.down && u.dead === air.h.exit && !m) {
    state.drop = true
    state.attack = state.brace = 0
    const age = air.age
    // The source assumes a falling mount. Keep the game's ballistic path
    // and settle into the grounded pose after the rider separates.
    state.list = ['/base', '/upper'].map(layer =>
      age < 6 ? ['RideWalk' + layer, step, 1] : ['Death' + layer, Math.min(0.99999, 0.6 + (age - 10) / 30), 1])
    overlay('Fall', age / 17, ease(age / 2.5) * (1 - ease((age - 6) / 10)))
    return state
  }
  if (!m || air || acting?.passing) return state
  const sword = acting?.swordPose
  const lance = k === 3 && !sword
  const moving = ease((velocity - 2.6) / 2.6)
  const free = (1 - state.attack) * (1 - (s.guard || 0)) * (1 - (s.hit || 0))
  if (lance) overlay('Lance', step, Math.max(state.brace, 0.19 * moving) * free * (1-(s.yield||0)))
  if (state.bow) overlay('Bow', step, 0.83 * moving * free)
  if (!state.attack || (lance && u.charge)) return state
  const age = t - endTick
  const hit = sword ? 0.56 : lance ? 0.75 : 0.52
  const recovery = sword ? 13 : lance ? 10 : 7
  const time = age < 0 ? hit * (1 + age / Math.max(1, pre)) : hit + (1 - hit) * age / recovery
  overlay(sword ? 'Cut' : lance ? 'Point' : 'Shoot', time, state.attack)
  return state
}
export function plan(s, t, captured = false) {
  const { k, u, acting, phase, m, velocity, pre, endTick } = s
  const sword = !!acting?.swordPose || k === 5
  const bow = s.bow && !sword
  const age = (s.interrupt?.tick ?? t) - endTick
  // Choose once per simulation event. Seeking cannot advance a random generator.
  const pick = (period, names) => {
    const f=u.field
    if(f&&f.reference9===endTick){
      if(f.mode==='mounted')return names[f.key.startsWith('mounted1')?1:f.key.startsWith('mounted2')?2:0]
      if(f.mode==='soldier'||f.mode==='ranger')return names[f.key.startsWith(f.mode+'1')?1:0]
    }
    return names[(u.id + Math.floor(Math.max(0, endTick) / period)) % names.length]
  }
  const lance = m && k === 3 && !sword
  const brace = lance ? (acting?.aligned ?? 0) * (acting?.primaryGrip === false ? 0 : 1) : 0
  const charge = lance && u.charge
  let action
  if (bow) action = m ? 'RideLoose' : 'Loose'
  else if (k === 0) action = pick(43, ['Cut', 'RisingCut', 'CrossCut'])
  else if (k === 1) action = pick(48, ['Thrust', 'Repeat', 'LowThrust'])
  else if (lance) action = charge ? 'RideBrace' : 'RideLance'
  else if (m) action = pick(k === 3 ? 38 : 39, ['RideSweep', 'RideBack', 'RideChop'])
  else if (k === 2) action = pick(40, ['GreatDrop', 'GreatSweep', 'GreatRise'])
  else action = sword ? 'Slash' : 'Thrust'
  const mix = captured === 'mix' && k < 5 && !(k === 3 && !sword)
  const variant = action
  const shield = mix && (k === 0 || (k >= 3 && sword))
  const great = mix && k === 2 && sword
  const block = shield
    ? 'MixBlock'
    : ['Block', 'HighBlock', 'Parry'][(u.id + Math.floor((s.guardTick ?? 0) / 10)) % 3]
  const mocap = mix ? !m && k !== 1 : captured === true && k === 0 && !m
  if (shield) action = pick(40, ['MixDown', 'MixCross'])
  else if (great) action = pick(40, ['MixGreatDown', 'MixGreatLow'])
  else if (mix && k === 1) action = 'MixPike'
  else if (mix && bow) action = age < 0 ? 'MixNock' : 'MixLoose'
  else if (mocap && action === 'CrossCut') action = 'CMUCut'
  const shot = bow
    ? 0.66
    : (contactFrame[action] ??
      (action === 'CMUCut' ? timing.clips.CMUCut.phase : action === 'Cut' ? 0.375 : 0.56))
  const sweep = action === 'CMUCut' || !!contactFrame[action]
  const recovery = sweep ? 13 : bow ? 7 : 10
  const p = contactFrame[action]
    ? strikeTime(age, pre, recovery, shot)
    : sweep
      ? sweepPhase(age, pre, recovery, shot)
      : age < 0
        ? shot * (1 + age / Math.max(1, pre))
        : shot + ((1 - shot) * age) / recovery
  const attack =
    !charge && age >= -pre && age <= recovery
      ? ease(p / (sweep ? 0.22 : 0.16)) * ease((1 - p) / (sweep ? 0.29 : 0.24)) *
        (s.interrupt?.keep ?? acting?.release ?? 1)
      : 0
  const move = ease((velocity - 0.06) / 0.64)
  const run = mocap ? ease((velocity - 1.48) / 0.61) : (s.march?.run ?? ease((velocity - 1.5) / 1.1))
  const carry = mix && !m && k === 2 && s.bow ? bowGait(u, t, s.metres) : null
  const step = cycle(phase / (2 * Math.PI))
  const list = []
  const add = (name, time, w, layer) => {
    if (w > 0.00001) list.push([name + layer, Math.max(0, Math.min(0.999999, time)), w])
  }
  for (const layer of ['/base', '/upper']) {
    const top = layer === '/upper'
    let w = 1
    const blend = (name, time, alpha) => {
      add(name, time, alpha * w, layer)
      w *= 1 - alpha
    }
    if (!m && s.fall) blend('Death', s.fall, ease(s.fall / 0.24))
    if (brace) blend('RideBrace', step, brace)
    if (s.hit && top && !(shield && s.guard))
      blend(
        shield ? 'MixHit' : 'Hit',
        shield ? Math.min(1, (t - (s.hitTick ?? t)) / 9) : 0.19,
        0.63 * s.hit * (1 - attack),
      )
    if (s.guard && (k === 0 || (shield && top))) {
      const elapsed = Math.max(0, t - (s.guardTick ?? t))
      blend(block, shield ? elapsed / 9 : 0.3 + elapsed * 0.037, s.guard * (1 - attack))
    }
    if (attack && (!bow || top || !m) && !(mix && m && !top)) {
      const time = mix && bow ? (age < 0 ? p / shot : (p - shot) / (1 - shot)) : p
      const weight = attack * (bow && !top ? 1 - move : 1)
      if (action === 'MixPike' && variant !== 'Thrust') {
        // Keep the height and recovery of the low and repeat variants.
        const share = variant === 'Repeat' ? 0.48 : 0.56
        add(action, time, w * weight * share, layer)
        add(variant, strikeTime(age, pre, recovery, 0.56), w * weight * (1 - share), layer)
        w *= 1 - weight
      } else if (mix && m) {
        // Keep the saddle and the outside arm clear of the horse's neck.
        const share = bow ? 0.46 : 0.52
        add(action, time, w * weight * share, layer)
        add(
          variant,
          bow ? p : age < 0 ? 0.56 * (1 + age / pre) : 0.56 + (0.44 * age) / recovery,
          w * weight * (1 - share),
          layer,
        )
        w *= 1 - weight
      } else blend(action, time, weight)
    }
    if (m) {
      if (top && mix && k === 4 && acting?.passing) {
        blend('RideSword', step, ease((acting.portion - 0.1) / 0.8))
        blend('RideBow', step, 1)
      } else if (top && (bow || sword)) blend(bow ? 'RideBow' : 'RideSword', step, 1)
      if (velocity < 0.68) add('RideWalk', step, w, layer)
      else for (const [g, v] of gaitWeights(velocity)) add('Ride' + g, step, w * v, layer)
    } else {
      const prefix = bow ? 'Bow' : k === 1 ? 'Pike' : ''
      if (mix && mocap) {
        const q = s.metres / 1.66 + u.id * 0.3677
        const locomotion = (set, fraction) => {
          if (!fraction) return
          const gait = set === 'Bow' ? carry : null
          const pace = gait?.run ?? run
          const travel = gait?.move ?? move
          for (const gait of ['Walk', 'Run']) {
            const key = set + gait
            add(
              'Mix' + key,
              cycle(q + contacts[key]),
              fraction * w * travel * (gait === 'Walk' ? 1 - pace : pace),
              layer,
            )
          }
          const idle = set ? set + 'Idle' : 'Guard'
          const frames = set === 'Great' ? 120 : set ? 305 : 152
          add('Mix' + idle, cycle((t * 3) / frames + u.id * 0.17), fraction * w * (1 - travel), layer)
        }
        if (s.bow) {
          const swap = ease(((acting?.portion ?? +sword) - 0.05) / 0.86)
          locomotion('Bow', 1 - swap)
          locomotion(k === 2 ? 'Great' : '', swap)
        } else {
          locomotion('', 1)
        }
        continue
      } else if (mocap) {
        // One distance clock. Both takes begin at right contact after phase alignment.
        const q = s.metres / timing.stride + u.id * 0.3677
        add('CMUWalk', cycle(q + timing.clips.CMUWalk.phase), w * move * (1 - run), layer)
        add('CMURun', cycle(q + timing.clips.CMURun.phase), w * move * run, layer)
      } else {
        add(prefix + 'Walk', step, w * move * (1 - run), layer)
        add(prefix + 'Run', step, w * move * run, layer)
      }
      add(
        !prefix && !acting?.ready ? 'Idle' : prefix + 'Guard',
        cycle(t / 70 + u.id * 0.17),
        w * (1 - move),
        layer,
      )
    }
  }
  return {
    list,
    mocap,
    move,
    attack,
    action,
    p,
    bow,
    shot,
    brace,
    block,
    shock: charge ? ease(age / 1.6) * (1 - ease((age - 1.6) / 4)) : 0,
  }
}
// Captured attacks can completely cover the original reaction. Leave
// the feet and contact clock alone and reserve some upper-body weight.
function respond(state, s, t) {
  if (!state.attack || s.interrupt || s.fall || s.u.dead || s.air || s.m || s.k > 2) return
  const block = s.k === 0 && s.guard
  const tick = block ? s.guardTick : s.hitTick
  if (tick == null || tick < s.endTick - s.pre || tick > s.endTick) return
  const age = t - s.endTick
  // A committed shot needs its full sight frame through string separation.
  const strength = state.bow ? 0.32 * ease((age - 1) / 1.4) : 0.13 + 0.17 * ease(age / 2)
  const weight = state.attack * (block ? 0.26 * s.guard : strength * s.hit)
  if (weight < 0.00001) return
  const name = (block ? state.block : s.k === 0 ? 'MixHit' : 'Hit') + '/upper'
  let layer
  for (const row of state.list) {
    if (!row[0].endsWith('/upper')) continue
    row[2] *= 1 - weight
    if (row[0] === name) layer = row
  }
  if (layer) layer[2] += weight
  else state.list.push([name, s.k === 0 ? Math.min(1, (t - tick) / 9) : 0.19, weight])
}
export function companyPool(scene, source, deferFingers = false) {
  const actors = new Map()
  const arsenal = !!source.clips['Act_01/base']
  const cavalry = !!source.clips['CavalryFall/base']
  const pool = {
    cavalry,
    actors,
    begin() {
      for (const a of actors.values()) a.root.visible = false
    },
    finishActor(id, stream) {
      const a = actors.get(id)
      a.hierarchy?.finish()
      if (stream) for (const skin of a.skins.values()) stream.submit(skin)
    },
    pose(s, t, queue) {
      const { u, m, k } = s
      let a = actors.get(u.id)
      // A new roster reuses numeric IDs. The uniform, pike wrist rest
      // positions and armour binding all belong to the original role/team.
      if (a && (a.k !== u.k || a.team !== u.team)) {
        a.root.removeFromParent()
        for (const skin of a.skins.values()) skin.dispose()
        a = null
      }
      if (!a) {
        a = create(source, scene, u, deferFingers)
        actors.set(u.id, a)
      }
      const { root, bones: b } = a
      a.outfit(!!s.near)
      root.visible = true
      // Compiled layers compare against the current bone and overwrite IK
      // directly. Only the fallback mixer's unchanged-value cache needs restore.
      for (const [bone, p] of a.wrists) bone.position.copy(p)
      if (a.hips) b.Pelvis.position.copy(a.hips)
      for (const [bone, q] of a.restore) {
        if (!bone.quaternion.equals(q)) bone.quaternion.copy(q)
      }
      if(s.joint)easeLance(s,t)
      const state = plan(s, t, source.clips['MixWalk/base'] ? 'mix' : !!source.clips['CMUWalk/base'])
      if (cavalry && (m || s.air)) riderPlan(state, s, t)
      // Use the continuous movement clock through the release and recovery.
      // A raw single-step speed switches the pelvis and both arms at once.
      if (s.sword || (state.bow && k === 2)) s.travelSpeed = s.velocity
      const actionTime = s.interrupt?.tick ?? t
      if (arsenal) {
        // An exchange following a broken draw must not cut its last
        // captured pose off at the start of the exchange.
        const pose = s.interrupt?.keep && state.bow && u.change
          ? { ...s, u: { ...u, change: null }, acting: { ...s.acting, passing: false } }
          : s
        combatLayers(state, pose, actionTime, speed => plan({ ...s, endTick: -100, velocity: speed }, t, 'mix'))
      }
      if (s.joint) prepare(a,s,t)
      const sword = arsenal && s.sword && prepareSword(s, state, t)
      const pike = k === 1 && s.grip && prepareGrip(s, state, t, trailSample)
      if (arsenal) respond(state, s, t)
      const job = queue && a.sample?.queue?.(queue, state.list)
      // All plans are submitted before resolving IK in the same unit order.
      if (job) return () => pool.finishPose(a, s, t, state, sword, pike, actionTime, job)
      return pool.finishPose(a, s, t, state, sword, pike, actionTime)
    },
    finishPose(a, s, t, state, sword, pike, actionTime, job) {
      const { u, m, k, base, actor, rider } = s
      const { root, bones: b, actions, mixer, socket } = a
      if (a.sample) a.sample(state.list, job)
      else {
        // Quaternion blending is order dependent. Canonicalize activation order after seeks.
        const signature = state.list.map((row) => row[0]).join('|')
        if (signature !== a.signature) {
          mixer.stopAllAction()
          a.signature = signature
        }
        for (const [name, time, w] of state.list) {
          let action = actions.get(name)
          if (!action) {
            action = mixer.clipAction(source.clips[name])
            actions.set(name, action)
          }
          if (!action.isScheduled()) action.play()
          action.setEffectiveWeight(w)
          action.time = time * action.getClip().duration
        }
        mixer.update(0)
      }
      for (const [bone, q] of a.restore) q.copy(bone.quaternion)
      root.matrix.copy(m && actor ? actor.seat : base)
      if (state.drop) {
        const { tx, y, floor, tz, roll, bend } = s.air
        root.matrix.copy(base)
          .multiply(new M().makeTranslation(tx, y - 0.078 * floor, tz))
          .multiply(new M().makeRotationX(roll))
          .multiply(new M().makeRotationZ(bend))
          .multiply(new M().makeTranslation(0, 0.87 - b.Pelvis.position.z, 0))
      } else if (m && actor) {
        root.matrix.multiply(
          new M().makeTranslation(-0.018 + 0.59 * (rider?.drive ?? 0), 0.812 + (rider?.rise ?? 0), 0),
        )
        root.matrix.multiply(new M().makeRotationZ(-0.64 * (rider?.tilt ?? 0)))
        if (k === 4 && u.look !== undefined) {
          const ang = riderAim(u, Math.ceil(t), t - Math.ceil(t) + 1)
          b.Lumbar.rotateY(-ang * 0.39)
          b.Thorax.rotateY(-ang * 0.43)
        }
      } else if (s.fall) {
        root.matrix
          .copy(base)
          .multiply(new M().makeRotationX(-ease((s.fall - 0.14) / 0.86) * (u.idx % 2 ? 1.56 : -1.56)))
        root.matrix.elements[13] -= 0.17 * s.fall
      }
      root.matrixWorldNeedsUpdate = true
      a.updatePose()
      if (pike?.setback > 0) {
        // Shorten the forward step as the feet separate. Keep the world
        // root on the simulated path and run the ordinary foot solve below.
        a.hips = b.Pelvis.position.clone()
        const parent = b.Pelvis.parent.matrixWorld.clone().invert().multiply(base)
        b.Pelvis.position.addScaledVector(new V(1, 0, 0).transformDirection(parent), -pike.setback)
        b.Pelvis.updateWorldMatrix(false, true)
      } else a.hips = null
      const shoes = []
      if (state.drop) {
        let lift = 0
        for (const [n, radius] of Object.entries({ Head: 0.155, Thorax: 0.13, UpperL: 0.087, UpperR: 0.087,
          CalfL: 0.08, CalfR: 0.08, FootL: 0.075, FootR: 0.075 })) {
          const pt = pos(b[n].matrixWorld)
          lift = Math.max(lift, ground(pt.x, pt.z) + radius - pt.y)
        }
        root.matrix.elements[13] += lift
        root.matrixWorldNeedsUpdate = true
        a.updatePose(false)
      } else if (s.fall && !m && t - u.dead < 90) {
        for (const id of ['L', 'R']) {
          const foot = socket('Foot' + id)
          let correction = 0
          for (const x of [-0.074, 0.174]) {
            const point = new V(x, -0.082, 0).applyMatrix4(foot)
            correction = Math.max(correction, ground(point.x, point.z) + 0.002 - point.y)
          }
          if (correction > 0) {
            foot.elements[13] += correction
            reach(a, 'Thigh' + id, 'Calf' + id, 'Foot' + id, foot)
          }
        }
      } else if (state.transfer !== undefined) {
        const support = 1 - ease((state.transfer - 0.07) / 0.24)
        let gap = Infinity
        for (const id of ['L', 'R']) {
          const foot = socket('Foot' + id)
          for (const x of [-0.074, 0.174]) {
            const v = new V(x, -0.082, 0).applyMatrix4(foot)
            gap = Math.min(gap, v.y - ground(v.x, v.z))
          }
        }
        root.matrix.elements[13] -= gap * support
        root.matrixWorldNeedsUpdate = true
        a.updatePose(false)
        for (const d of [-1, 1]) {
          const loose = actor.seat.clone().multiply(new M().makeTranslation(-0.11, 1.01, d * 0.432))
          shoes.push([d, loose])
        }
      } else if (!s.fall) {
        if (state.kneel) {
          const knee = pos(b.CalfR.matrixWorld)
          root.matrix.elements[13] += (ground(knee.x, knee.z) + 0.076 - knee.y) * state.kneel
          root.matrixWorldNeedsUpdate = true
          a.updatePose(false)
        }
        const goals = []
        for (const [side, id] of [
          [-1, 'L'],
          [1, 'R'],
        ]) {
          const foot = socket('Foot' + id)
          const strikeFoot = state.attack * (1 - ease((s.velocity - 0.15) / 1.7))
          const captureWeight = state.planted ?? (
            state.mocap && source.clips['MixWalk/base']
              ? 1
              : state.mocap
                ? state.move * (1 - state.attack) + (state.action === 'CMUCut' ? state.attack : strikeFoot)
                : 0)
          const target = captureWeight === 1 ? foot.clone() : plantFeet(s, side, s.seat, s.seat).shoe
          if (captureWeight || (!m && state.attack && !state.bow && k !== 3)) {
            const blend = captureWeight || strikeFoot
            const p = pos(target).lerp(pos(foot), blend)
            const q = rot(target).slerp(rot(foot), blend)
            target.compose(p, q, unit)
            let height = -Infinity
            for (const x of [-0.074, 0.174]) {
              const v = new V(x, -0.082, 0).applyMatrix4(target)
              height = Math.max(height, ground(v.x, v.z) - v.y)
            }
            target.elements[13] += captureWeight
              ? Math.max(height + 0.003, ground(target.elements[12], target.elements[14]) - base.elements[13])
              : Math.max(0, height + 0.002)
          }
          if (state.kneel && id === 'L') {
            const at = pos(target)
            at.y += state.kneel * (ground(at.x, at.z) + 0.084 - at.y)
            target.compose(at, rot(target).slerp(rot(base), state.kneel), unit)
          }
          goals.push([side, id, target])
        }
        let down = 0
        for (const [, id, goal] of goals) {
          const h = pos(b['Thigh' + id].matrixWorld).sub(pos(goal))
          down = Math.max(down, h.y - Math.sqrt(Math.max(0.29, 0.824 ** 2 - h.x * h.x - h.z * h.z)))
        }
        if (!m && down > 0) {
          root.matrix.elements[13] -= Math.min(down, 0.16)
          a.updatePose(false)
        }
        for (const [side, id, target] of goals) {
          if (state.kneel && id === 'R' && state.kneel >= 0.999) continue
          const pole = new V(1, 0, side * (m ? 0.64 : 0.09)).transformDirection(root.matrix)
          reach(a, 'Thigh' + id, 'Calf' + id, 'Foot' + id, target, state.mocap || state.planted ? undefined : pole)
          shoes.push([side, socket('Foot' + id)])
        }
      }
      const lance = k === 3 && m && holdLance(a, s, state, t, trailSample, reach)
      if (state.bow && state.attack && source.clips['MixNock/upper']) {
        // The bow arm follows through while the fingers slip back along
        // the cheek. Rotating both goals in the same sight frame keeps
        // the arrow on its rest when the horse turns under the rider.
        const age = actionTime - s.endTick
        const anchorWeight = ease((age + s.pre * 0.54) / (s.pre * 0.4))
        const draw = state.attack * anchorWeight
        if (draw > 0 && age < 3.6) {
          const sight = k === 4 && u.look !== undefined ? riderAim(u, Math.ceil(t), t - Math.ceil(t) + 1) : 0
          // Remove the mount's grade and bank before constructing the
          // orthonormal grip frame. A skew frame drifts at the string.
          const forward = new V(Math.cos(sight), 0, Math.sin(sight)).transformDirection(base).setY(0).normalize()
          const across = forward.clone().cross(restY)
          const frame = new M().makeBasis(forward, restY, across)
          if (m) {
            // Keep a side draw centred over the saddle. In the opposite
            // stirrup the captured lean and the horse's turn can add up.
            const head = pos(b.Head.matrixWorld)
            const offset = head.clone().sub(pos(base)).setY(0)
            const excess = Math.min(0.15, offset.length() - 0.12)
            if (excess > 0) {
              const spine = head.sub(pos(b.Lumbar.matrixWorld))
              const side = draw * (1 - ease((age - 1) / 2.6)) * ease(Math.abs(sight) / 1.45)
              aim(b.Lumbar, spine, spine.clone().addScaledVector(offset.normalize(), -side * excess))
            }
          }
          const anchor = pos(b.Head.matrixWorld).addScaledVector(across, 0.117).addScaledVector(forward, 0.07)
          const axis = drawAxis(m, sight)
          const departed = age > 0 ? trailSample(u, s.endTick) : null
          // Decide at the start of the final draw. In melee leave room for
          // recoil and interruption, even if the opponent backs away later.
          const room = trailSample(u, s.endTick - 5)?.space ?? s.gap
          const onFoot = s.joint && k === 4 && !m && u.field?.mode==='shoot'
          const extension = m || onFoot ? 1 : ease((room - 1.9) / 1.1)
          const guided = (!s.letDown || onFoot) && !s.air
          const speed = departed?.speed ?? Math.hypot(u.vx, u.vz)
          const angle = departed?.lookAngle ?? sight
          // A cancelled foot draw can still carry a fading animation layer.
          // Stop advancing the reach at the last committed gesture.
          const drawAge = Math.min(age, s.acting?.age ?? age)
          const prepared = m ? ease((age + 5) / 4) : ease((drawAge + 4) / 3)
          const align = guided ? extension * (1-(s.letDown?.relax??0)) * prepared * (1 - ease((Math.abs(angle) - 1.93) / 0.29)) : 0
          if(onFoot){
            // Sight up to the fixed J departure without putting the nock above the head.
            const raise=prepared*(1-ease((age-.1)/1.55))*(1-(s.letDown?.relax??0))
            frame.multiply(new M().makeRotationZ(.69*raise))
            axis.z-=.085*raise
            axis.normalize()
          }
          let departure
          if (align) {
            const at = departed ? new V(departed.x, ground(departed.x, departed.z), departed.z) : pos(base)
            const heading =
              u.a +
              Math.atan2(Math.sin((u.pa ?? u.a) - u.a), Math.cos((u.pa ?? u.a) - u.a)) * (Math.ceil(t) - t)
            const bearing = (departed?.a ?? heading) + angle + (u.team ? Math.PI : 0)
            departure = (onFoot ? new V(...dismounted) : drawPoint(u, s.endTick, angle, speed)).applyAxisAngle(restY, -bearing).add(at)
            const nock = departure
              .clone()
              .addScaledVector(axis.clone().transformDirection(frame), -arrowLength)
            anchor.lerp(nock, align * (1 - ease((age - 0.1) / 1.5)))
          }
          const grip = axis
            .clone()
            .multiplyScalar(drawLength)
            .sub(arrowRest())
            .applyMatrix4(frame)
            .add(anchor)
          if (age >= 0 && age < 1 && draw === 1) s.bowAxis = axis
          if (age > 0) {
            const origin = trailSample(u, s.endTick) ?? u
            const side = across.x * (grip.x - origin.x) + across.z * (grip.z - origin.z)
            const recoil = ease(age / pushTime)
            // Let the wrist yield inwards. The bow arm absorbs part of
            // the saddle's lateral travel during the power stroke.
            const drift = T.MathUtils.clamp(0.72 * (side - 0.042), -0.13, 0.13)
            grip
              .addScaledVector(across, -drift * recoil * (1 - ease((age - pushTime) / 1.5)))
              .addScaledVector(forward, -0.04 * recoil)
              .addScaledVector(restY, 0.027 * recoil)
          }
          if (align === 1 && age > 0 && age < 2.25 && angle < 0) {
            // Leave the bow near the last rest position as the horse
            // carries the shoulder forward, then recover over the next step.
            const rest = axis
              .clone()
              .multiplyScalar(drawLength - arrowLength)
              .sub(arrowRest())
              .applyMatrix4(frame)
              .add(departure)
            grip.lerp(rest, ease(-angle / 0.8) * (1 - ease((age - 0.68) / 1.57)))
          }
          if (s.launch && departure && align === 1) {
            const goal = grip.clone()
            const support = supportGrip(s.launch, age, departure, frame.clone().setPosition(grip), axis, goal)
            // A high arc can keep the nock on the string until W+.84.
            // The wrist recovers independently of the instant of separation.
            const follow =
              !m && s.launch.arrow.end - s.endTick >= 3
                ? ease((age - support.duration) / (2 - support.duration))
                : support.free
            grip.lerp(goal, 1 - follow)
            s.guided = support
          }
          if (s.letDown) {
            // Ease the drawing hand to the undrawn brace height, then
            // lower both arms. The arrow never acquires a flight path.
            const { relax, rest } = s.letDown
            grip.addScaledVector(forward, -0.37 * relax)
              .addScaledVector(across, 0.105 * relax)
              .addScaledVector(restY, -0.28 * relax)
            anchor.lerp(grip.clone().addScaledVector(forward, rest), relax)
          }
          anchor.addScaledVector(forward, -0.055 * ease(age / 1.2))
          for (const side of ['L', 'R']) {
            const weight = s.letDown
              ? (anchorWeight + (1 - anchorWeight) * s.letDown.relax) * (1 - s.letDown.lower)
              : draw * (1 - (side === 'L' ? ease((age - 1) / 2.6) : ease((age - 0.5) / 3.1)))
            if (!weight) continue
            const goal = socket('Hand' + side)
            goal.setPosition(pos(goal).lerp(side === 'L' ? grip : anchor, weight))
            if (side === 'L') {
              goal.compose(pos(goal), rot(goal).slerp(rot(frame), weight), unit)
            }
            // Keep the bow elbow below the arrow as the wrist turns.
            let pole
            if (side === 'L') {
              pole = pos(b.ForearmL.matrixWorld).sub(pos(b.UpperL.matrixWorld)).normalize()
                .lerp(across.clone().negate().addScaledVector(restY, -0.44), weight * 0.9)
            } else if (s.letDown) {
              // Folding in the original draw plane crosses the chest.
              pole = pos(b.ForearmR.matrixWorld).sub(pos(b.UpperR.matrixWorld)).normalize()
                .lerp(across.clone().addScaledVector(restY, -0.55), weight * s.letDown.relax)
            }
            reach(a, 'Upper' + side, 'Forearm' + side, 'Hand' + side, goal, pole)
          }
        }
      }
      if (m && s.acting?.swordPose && state.attack && source.clips['MixCross/upper']) {
        // The grounded follow-through can cross the mane. Keep the weapon
        // on the sword side in saddle space, without changing the seat.
        const grip = socket('HandR').premultiply(root.matrixWorld.clone().invert())
        const point = pos(grip)
        const weight = state.attack * ease((point.x - 0.12) / 0.27)
        point.z += weight * Math.max(0, 0.36 - point.z)
        const axis = restY.clone().transformDirection(grip)
        const safe = axis.clone()
        safe.z += weight * Math.max(0, (0.26 - point.z) / 0.826 - axis.z)
        const turn = new Q().setFromUnitVectors(axis, safe.normalize())
        grip.compose(point, turn.multiply(rot(grip)), unit).premultiply(root.matrixWorld)
        reach(a, 'UpperR', 'ForearmR', 'HandR', grip)
      }
      const linked = k === 1 || (k === 2 && s.acting?.linked)
      function solveGrip(rear) {
        // Project the two sockets as a rigid pair onto the intersection of the
        // arm reach spheres. Never change the spacing to hide overextension.
        const axis = restY.clone().transformDirection(rear)
        const p = pos(rear)
        const offset = axis.multiplyScalar(k === 1 ? offhandSocket : s.acting.gripOffset)
        // Both shoulder centres stay fixed throughout all five projections.
        const left = pos(b.UpperL.matrixWorld).sub(offset)
        const right = pos(b.UpperR.matrixWorld)
        for (let i = 0; i < 5; i++) {
          const dl = p.distanceTo(left)
          if (dl > 0.623) p.lerp(left, 1 - 0.623 / dl)
          const dr = p.distanceTo(right)
          if (dr > 0.623) p.lerp(right, 1 - 0.623 / dr)
        }
        for (const id of ['L', 'R']) {
          const goal = rear.clone().setPosition(id === 'L' ? p.clone().add(offset) : p)
          reach(
            a,
            'Upper' + id,
            'Forearm' + id,
            'Hand' + id,
            goal,
            new V(id === 'R' ? -0.9 : -0.23, -1.25, id === 'L' ? -0.18 : 0.16).transformDirection(base),
          )
        }
      }
      if (linked) solveGrip(socket('HandR'))
      if (sword) guardShield(a, s, sword, reach)
      const human = {
        right: socket('WeaponR'),
        left: socket('WeaponL'),
        shoes,
        body: socket('Pelvis'),
        back: socket('Thorax'),
        state,
      }
      if (s.acting) {
        const inv = s.hands.clone().invert()
        function sync() {
          for (const key of ['right', 'left']) {
            const local = slotMatrix.multiplyMatrices(inv, human[key])
            const { x, y, z } = slotAngles.setFromRotationMatrix(local, 'YZX')
            const slot = s.acting[key]
            slot.p = slotPosition.setFromMatrixPosition(local).toArray()
            slot.r = [z, x, y]
            slot.start = slotPosition.setFromMatrixPosition(b[key === 'right' ? 'UpperR' : 'UpperL'].matrixWorld)
              .applyMatrix4(inv)
              .toArray()
          }
        }
        sync()
        // Feed adjustments from the game's shield contact pass back through
        // the same chain, so the visible weapon never leaves its glove.
        human.contact = (shields) => {
          // Shield avoidance may rotate a free weapon. A couched lance must
          // stay on its line even when the contact target enters range.
          if (lance || state.brace > 0.001) {
            sync()
            return
          }
          let changed = false
          for (const key of linked ? ['right'] : ['right', 'left']) {
            if (key === 'right' && sword?.weight === 1) continue
            const {
              p,
              r: [z, x, y],
            } = s.acting[key]
            const target = new M()
              .makeRotationFromEuler(new T.Euler(x, y, z, 'YZX'))
              .setPosition(...p)
              .premultiply(s.hands)
            if (!target.elements.some((v, i) => Math.abs(v - human[key].elements[i]) > 1e-5)) continue
            if (linked) solveGrip(target)
            else {
              const d = key === 'right' ? 'R' : 'L'
              reach(a, 'Upper' + d, 'Forearm' + d, 'Hand' + d, target)
            }
            changed = true
          }
          if (sword) {
            cutSword(a, s, sword, reach, shields)
            changed = true
          }
          if (changed) {
            human.right = socket('WeaponR')
            human.left = socket('WeaponL')
            sync()
          }
        }
      }
      if (pike) {
        const contact = human.contact
        human.contact = (shields) => {
          contact?.()
          holdPike(a, s, human, pike, reach, shields)
        }
      }
      if (s.joint) guide(a,s,t,human,reach)
      return human
    },
  }
  return pool
}
