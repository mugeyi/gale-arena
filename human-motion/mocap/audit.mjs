import * as T from 'three'
import { timing } from '../../mocap-timing.js'
import { init, ground } from '../../sim.js'
import { soldiers } from '../../art.js'
import { prepareCompany } from '../../company.js'
import { prepareHorses } from '../../horse-runtime.js'
import { stepView } from '../../view-motion.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const read = (p) => new Uint8Array(fs.readFileSync(p + '.glb')).buffer
const mix = process.argv.includes('--mixamo')
const people = await prepareCompany(read('human-motion/v4/company'), read(mix ? 'human-motion/mixamo/company' : 'human-motion/mocap/sword'))
const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(45, 1.5, 0.01, 300)
const draw = soldiers(
  scene,
  await prepareHorses(read('horse-motion/horse'), read('horse-motion/field')),
  people,
)
const report = {}
const cycles = ['Walk', 'Run', 'BowWalk', 'BowRun', 'GreatWalk', 'GreatRun']
const frames = [65, 42, 71, 52, 81, 36]
const rows = mix ? cycles.map((name, i) => ({ name: 'Mix' + name, right: true, duration: frames[i] / 60 })) : Object.values(timing.clips)
for (const row of rows) {
  const clip = people.clips[row.name + '/base']
  assert(Math.abs(clip.duration - row.duration) < 1e-6)
  if (!row.right) continue
  for (const layer of ['base', 'upper']) {
    for (const tr of people.clips[row.name + '/' + layer].tracks) {
      const size = tr.getValueSize(),
        a = tr.values.slice(0, size),
        b = tr.values.slice(-size)
      const error = Math.min(
        ...[1, -1].map((sign) => Math.max(...a.map((x, i) => Math.abs(x - sign * b[i])))),
      )
      assert(error < 1e-4, row.name + tr.name + ' seam ' + error)
    }
  }
}
const v = (...args) => new T.Vector3(...args)
for (const speed of [1.35, 2.12, 0]) {
  const b = init(17)
  const start = speed ? 12 : 225
  const state = (report[speed || 'cut'] = {
    minGround: 1,
    maxStanceGap: 0,
    maxSlide: 0,
    maxHandStep: 0,
    bladeGap: 1,
    maxGrip: 0,
  })
  let hand,
    feet = {},
    bad = []
  for (let k = 0; k < (speed ? Math.ceil((120 * 4.6) / speed) : 156); k++) {
    const t = start + k / 6
    while (b.tick < Math.ceil(t)) {
      if (speed)
        stepView(b, (state) => {
          state.tick++
          const x = (k) => -34 + (speed * (k - 12)) / 20
          Object.assign(state.units[0], {
            px: x(state.tick - 1),
            x: x(state.tick),
            z: -7.5,
            pz: -7.5,
            a: 0,
            pa: 0,
            vx: speed,
            vz: 0,
            path: (state.tick * speed) / 20,
          })
        })
      else stepView(b)
    }
    const u = b.units[0]
    cam.position.set(u.x, ground(u.x, u.z) + 1, u.z + 4)
    cam.lookAt(u.x, ground(u.x, u.z) + 1, u.z)
    draw(
      {
        ...b,
        units: b.units.map((x) => (x === u ? x : { ...x, hp: 0, dead: -200 })),
        arrows: [],
        mounts: b.mounts.map(() => null),
      },
      t,
      0,
      cam,
      true,
    )
    const root = scene.getObjectByName('Soldier-0')
    const skin = root.getObjectByName('Uniform').skeleton
    function socket(n) {
      const i = skin.bones.findIndex((x) => x.name === n),
        b = skin.bones[i]
      return b.matrixWorld
        .clone()
        .multiply(skin.boneInverses[i])
        .setPosition(v().setFromMatrixPosition(b.matrixWorld))
    }
    const mat = (name) => {
      const a = new T.Matrix4()
      scene.getObjectByName(name).getMatrixAt(0, a)
      return a
    }
    const weapon = mat('gear01'),
      shield = mat('gear0-1fine').invert()
    const right = v().applyMatrix4(socket('HandR'))
    state.maxGrip = Math.max(state.maxGrip, right.distanceTo(v().applyMatrix4(weapon)))
    if (hand) state.maxHandStep = Math.max(state.maxHandStep, hand.distanceTo(right))
    hand = right
    let dist = 1
    for (let i = 0; i < 43; i++) {
      const p = v(0.09 * (i / 42) ** 4, 0.1 + i * 0.019, 0)
        .applyMatrix4(weapon)
        .applyMatrix4(shield)
      dist = Math.min(dist, Math.max(Math.abs(p.x - 0.105) - 0.059, Math.hypot(p.y, p.z) - 0.435))
    }
    if (!speed && t === 236) {
      assert(b.events.some((e) => e[0] === t && e[2] === u.id))
      const forward = v(u.sign * Math.cos(u.a), 0, u.sign * Math.sin(u.a))
      state.bladeAtHit = v(0, 1, 0).transformDirection(weapon).dot(forward)
      assert(state.bladeAtHit > 0.9)
    }
    if (dist < 0) bad.push(+t.toFixed(2))
    if (dist < state.bladeGap) {
      state.bladeGap = dist
      state.closest = t
    }
    for (const side of ['L', 'R']) {
      const foot = socket('Foot' + side)
      const phase = ((t * speed) / 20 / (mix ? 1.66 : timing.stride) + (side === 'L' ? 0.5 : 0)) % 1
      const points = [-0.074, 0.174].map((x) => v(x, -0.082, 0).applyMatrix4(foot))
      const gap = Math.min(...points.map((p) => p.y - ground(p.x, p.z)))
      state.minGround = Math.min(state.minGround, gap)
      if (speed && phase > 0.055 && phase < (speed < 2 ? 0.51 : 0.31)) {
        state.maxStanceGap = Math.max(state.maxStanceGap, gap)
        const idx = points[0].y < points[1].y ? 0 : 1
        const pt = points[idx],
          prev = feet[side]
        if (prev && prev.idx === idx)
          state.maxSlide = Math.max(state.maxSlide, Math.hypot(pt.x - prev.pt.x, pt.z - prev.pt.z))
        else feet[side] = { idx, pt }
      } else feet[side] = null
    }
  }
  console.log(speed, state, bad.length, bad[0], bad.at(-1))
  assert(state.minGround > -0.002 && state.maxStanceGap < 0.014 && state.maxSlide < 0.015)
  assert(state.maxGrip < 0.001 && !bad.length)
}
if (mix) fs.mkdirSync('.work/mix/live', { recursive: true })
fs.writeFileSync(mix ? '.work/mix/live/feet.json' : 'human-motion/mocap/audit.json', JSON.stringify(report, null, 2) + '\n')
