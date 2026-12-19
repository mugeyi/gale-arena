import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { plantFeet } from './footwork.js'
import { gaitWeights } from './horse-clock.js'
import { riderAim, trailSample } from './view-motion.js'
import { ease } from './motion.js'
import { ground } from './sim.js'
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
export async function prepareCompany(bytes, motionBytes) {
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
  for (const c of gltf.animations.concat(motion?.animations ?? [])) {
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
  return { root, clips, palettes, meshes }
}
function create(source, scene, u) {
  const root = clone(source.root)
  root.name = 'Soldier-' + u.id
  root.matrixAutoUpdate = false
  for (const n of source.meshes) {
    const o = root.getObjectByName(n)
    o.geometry = source.palettes[n][u.team]
    if (n !== 'Uniform') o.visible = (n === 'hood1') === (u.k === 2 || u.k === 4)
  }
  const skin = root.getObjectByName('Uniform').skeleton
  const bones = {},
    inv = {}
  skin.bones.forEach((b, i) => {
    bones[b.name] = b
    inv[b.name] = skin.boneInverses[i]
  })
  const mixer = new T.AnimationMixer(root)
  const actions = new Map()
  scene.add(root)
  const socket = (n) => bones[n].matrixWorld.clone().multiply(inv[n]).setPosition(pos(bones[n].matrixWorld))
  return { root, mixer, actions, bones, socket, restore: [] }
}
// Analytic two-link solve using the baked bend plane. Preserve the hand or
// ankle orientation independently of the changes to its parent chain.
function aim(b, from, to) {
  const parent = rot(b.parent.matrixWorld)
  const d = new Q().setFromUnitVectors(from.normalize(), to.normalize())
  b.quaternion.premultiply(parent.clone().invert().multiply(d).multiply(parent))
  b.updateWorldMatrix(false, true)
}
function reach(a, n, j, end, matrix, pole) {
  const b = a.bones,
    base = pos(b[n].matrixWorld),
    mid = pos(b[j].matrixWorld),
    tip = pos(b[end].matrixWorld)
  const l = base.distanceTo(mid),
    r = mid.distanceTo(tip)
  const axis = pos(matrix).sub(base)
  const len = T.MathUtils.clamp(axis.length(), Math.abs(l - r) + 0.001, l + r - 0.0002)
  axis.normalize()
  const x = (l * l + len * len - r * r) / (2 * len)
  const dir = pole ?? mid.clone().sub(base)
  dir.addScaledVector(axis, -dir.dot(axis)).normalize()
  const bend = axis
    .clone()
    .multiplyScalar(x)
    .addScaledVector(dir, Math.sqrt(Math.max(0, l * l - x * x)))
  aim(b[n], mid.sub(base), bend)
  const pivot = pos(b[j].matrixWorld)
  aim(b[j], pos(b[end].matrixWorld).sub(pivot), base.addScaledVector(axis, len).sub(pivot))
  const q = rot(b[end].parent.matrixWorld)
    .invert()
    .multiply(rot(matrix))
    .multiply(rot(a.socket(end)).invert())
    .multiply(rot(b[end].matrixWorld))
  b[end].quaternion.copy(q)
  b[end].updateWorldMatrix(false, true)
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
// A hard stop can traverse the walk/run band in one tick. Ease the archer's
// arms across four fixed steps, independent of render cadence and replay seeks.
function bowCarry(u, t, run) {
  const tick = Math.ceil(t)
  const f = t - tick + 1
  let total = run
  for (let i = 1; i <= 4; i++) {
    const speed = trailSample(u, tick - i)?.speed
    const weight = i === 1 ? f : i === 4 ? 1 - f : 1
    total += weight * (speed === undefined ? run : ease((speed - 1.48) / 0.61))
  }
  return total / 4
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
export function plan(s, t, captured = false) {
  const { k, u, acting, phase, m, velocity, pre, endTick } = s
  const sword = !!acting?.swordPose || k === 5
  const bow = s.bow && !sword
  const age = t - endTick
  // Choose once per simulation event. Seeking cannot advance a random generator.
  const pick = (period, names) => names[(u.id + Math.floor(Math.max(0, endTick) / period)) % names.length]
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
      ? ease(p / (sweep ? 0.22 : 0.16)) * ease((1 - p) / (sweep ? 0.29 : 0.24)) * (acting?.release ?? 1)
      : 0
  const move = ease((velocity - 0.06) / 0.64)
  const run = mocap ? ease((velocity - 1.48) / 0.61) : (s.march?.run ?? ease((velocity - 1.5) / 1.1))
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
          const pace = top && k === 2 && set === 'Bow' ? bowCarry(u, t, run) : run
          for (const gait of ['Walk', 'Run']) {
            const key = set + gait
            add(
              'Mix' + key,
              cycle(q + contacts[key]),
              fraction * w * move * (gait === 'Walk' ? 1 - pace : pace),
              layer,
            )
          }
          const idle = set ? set + 'Idle' : 'Guard'
          const frames = set === 'Great' ? 120 : set ? 305 : 152
          add('Mix' + idle, cycle((t * 3) / frames + u.id * 0.17), fraction * w * (1 - move), layer)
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
export function companyPool(scene, source) {
  const actors = new Map()
  return {
    actors,
    begin() {
      for (const a of actors.values()) a.root.visible = false
    },
    pose(s, t) {
      const { u, m, k, base, actor, rider } = s
      let a = actors.get(u.id)
      if (!a) {
        a = create(source, scene, u)
        actors.set(u.id, a)
      }
      const { root, bones: b, actions, mixer, socket } = a
      root.visible = true
      // Undo post-animation IK before the mixer's unchanged-value shortcut.
      for (const [bone, q] of a.restore) bone.quaternion.copy(q)
      a.restore.length = 0
      const state = plan(s, t, source.clips['MixWalk/base'] ? 'mix' : !!source.clips['CMUWalk/base'])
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
      for (const n of [
        'ThighL',
        'ThighR',
        'CalfL',
        'CalfR',
        'FootL',
        'FootR',
        'UpperL',
        'UpperR',
        'ForearmL',
        'ForearmR',
        'HandL',
        'HandR',
        'Lumbar',
        'Thorax',
      ])
        a.restore.push([b[n], b[n].quaternion.clone()])
      root.matrix.copy(m && actor ? actor.seat : base)
      if (m && actor) {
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
      root.updateMatrixWorld(true)
      const shoes = []
      if (s.fall && !m && t - u.dead < 90) {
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
      } else if (!s.fall) {
        const goals = []
        for (const [side, id] of [
          [-1, 'L'],
          [1, 'R'],
        ]) {
          const foot = socket('Foot' + id)
          const strikeFoot = state.attack * (1 - ease((s.velocity - 0.15) / 1.7))
          const captureWeight =
            state.mocap && source.clips['MixWalk/base']
              ? 1
              : state.mocap
                ? state.move * (1 - state.attack) + (state.action === 'CMUCut' ? state.attack : strikeFoot)
                : 0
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
          goals.push([side, id, target])
        }
        let down = 0
        for (const [, id, goal] of goals) {
          const h = pos(b['Thigh' + id].matrixWorld).sub(pos(goal))
          down = Math.max(down, h.y - Math.sqrt(Math.max(0.29, 0.824 ** 2 - h.x * h.x - h.z * h.z)))
        }
        if (!m && down > 0) {
          root.matrix.elements[13] -= Math.min(down, 0.16)
          root.updateMatrixWorld(true)
        }
        for (const [side, id, target] of goals) {
          const pole = new V(1, 0, side * (m ? 0.64 : 0.09)).transformDirection(root.matrix)
          reach(a, 'Thigh' + id, 'Calf' + id, 'Foot' + id, target, state.mocap ? undefined : pole)
          shoes.push([side, socket('Foot' + id)])
        }
      }
      if (state.brace > 0 && actor) {
        // Keep the butt under the armpit in saddle space. Direction is
        // stabilized against the horse's pitch. Impact only pushes back.
        const grip = socket('HandR')
        const line = new V(0.131 - 0.036 * state.shock, 1.835, 0.413).applyMatrix4(actor.seat)
        const grade = Math.asin(T.MathUtils.clamp(base.elements[1], -1, 1))
        const angle =
          -Math.PI / 2 - grade - 0.104 + T.MathUtils.clamp(grade, -0.045, 0.047) + 0.024 * state.shock
        const level = base
          .clone()
          .multiply(new M().makeRotationY(0.108))
          .multiply(new M().makeRotationZ(angle))
        const target = new M().compose(
          pos(grip).lerp(line, state.brace),
          rot(grip).slerp(rot(level), state.brace),
          unit,
        )
        reach(a, 'UpperR', 'ForearmR', 'HandR', target, new V(-1, -0.92, 0.23).transformDirection(base))
      }
      if (state.bow && state.attack && source.clips['MixNock/upper']) {
        // Bring the string to the cheek only near full draw. Release the
        // constraint immediately after the event to keep the captured recoil.
        const age = t - s.endTick
        const weight = state.attack * ease((age + s.pre * 0.36) / (s.pre * 0.31)) * (1 - ease(age / 1.7))
        if (weight > 0) {
          const sight = k === 4 && u.look !== undefined ? riderAim(u, Math.ceil(t), t - Math.ceil(t) + 1) : 0
          const forward = new V(Math.cos(sight), 0, Math.sin(sight)).transformDirection(base)
          const across = forward.clone().cross(restY)
          const anchor = pos(b.Head.matrixWorld).addScaledVector(across, 0.117).addScaledVector(forward, 0.07)
          const grip = anchor.clone().addScaledVector(forward, 0.73).addScaledVector(across, 0.025)
          grip.y -= 0.035
          for (const side of ['L', 'R']) {
            const goal = socket('Hand' + side)
            goal.setPosition(pos(goal).lerp(side === 'L' ? grip : anchor, weight))
            if (side === 'L') {
              const frame = new M().makeBasis(forward, restY, across)
              goal.compose(pos(goal), rot(goal).slerp(rot(frame), weight), unit)
            }
            reach(a, 'Upper' + side, 'Forearm' + side, 'Hand' + side, goal)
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
        for (let i = 0; i < 5; i++)
          for (const id of ['L', 'R']) {
            const h = pos(b['Upper' + id].matrixWorld)
            if (id === 'L') h.sub(offset)
            const dist = p.distanceTo(h)
            if (dist > 0.623) p.lerp(h, 1 - 0.623 / dist)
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
            const local = inv.clone().multiply(human[key])
            const { x, y, z } = new T.Euler().setFromRotationMatrix(local, 'YZX')
            const slot = s.acting[key]
            slot.p = pos(local).toArray()
            slot.r = [z, x, y]
            slot.start = pos(b[key === 'right' ? 'UpperR' : 'UpperL'].matrixWorld)
              .applyMatrix4(inv)
              .toArray()
          }
        }
        sync()
        // Feed adjustments from the game's shield contact pass back through
        // the same chain, so the visible weapon never leaves its glove.
        human.contact = () => {
          // Shield avoidance may rotate a free weapon. A couched lance must
          // stay on its line even when the contact target enters range.
          if (state.brace > 0.001) {
            sync()
            return
          }
          let changed = false
          for (const key of linked ? ['right'] : ['right', 'left']) {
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
          if (changed) {
            human.right = socket('WeaponR')
            human.left = socket('WeaponL')
            sync()
          }
        }
      }
      return human
    },
  }
}
