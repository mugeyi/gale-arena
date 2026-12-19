import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { shots } from './shots.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const dir = '.work/chain/'
const load = (n) => JSON.parse(fs.readFileSync(dir + n + '.json'))
const raw = load('raw')
const out = { movies: 0, frames: 0, clips: {} }
const csv = ['clip,frame,tick,phase,stage,joint,x,y,z,qx,qy,qz,qw']
const q = (r) => new T.Quaternion(...r.slice(3)).normalize()
function source(key, t) {
  const range = raw[key],
    at = t * (range.length - 1),
    j = Math.floor(at),
    mix = at - j
  function sample(r) {
    const m = new T.Matrix4().set(...[3, 6, 9].flatMap((i) => [...r.slice(i, i + 3), 0]), 0, 0, 0, 1)
    return new T.Quaternion().setFromRotationMatrix(m)
  }
  return Object.fromEntries(
    Object.entries(range[j]).map(([n, a]) => {
      const b = range[Math.min(range.length - 1, j + 1)][n]
      return [
        n,
        [
          ...a.slice(0, 3).map((v, k) => v + (b[k] - v) * mix),
          ...sample(a).slerp(sample(b), mix).toArray(),
        ],
      ]
    }),
  )
}
const round = (x) => +x.toFixed(6)
const span = (a) => round(Math.max(...a) - Math.min(...a))
for (const { name, move, frames } of shots) {
  const prev = load('old' + name),
    next = load('new' + name)
  assert.equal(next.length, frames)
  assert.equal(prev.length, frames)
  next.forEach((r, i) => {
    assert.equal(r.t, prev[i].t)
    assert.deepEqual(r.cam, prev[i].cam)
  })
  out.movies++
  out.frames += frames
  if (!name.endsWith('angle1')) continue
  const rows = next.map((r, i) => ({ A: source(move, r.q), B: r.B, C: r.C, D: r.D, previous: prev[i].D }))
  const stats = (out.clips[move] = {})
  for (const stage of Object.keys(rows[0])) {
    const samples = rows.map((x) => x[stage])
    const yaw = (r) => (new T.Euler().setFromQuaternion(q(r), 'YXZ').y * 180) / Math.PI
    stats[stage] = {
      hipHeight: span(samples.map((s) => s.Pelvis[1])),
      chestYaw: span(samples.map((s) => yaw(s.Thorax))),
      clavicleYawRelative: span(samples.map((s) => yaw(s.ClavicleR) - yaw(s.Thorax))),
      shieldTravel: span(samples.map((s) => s.HandL[0] - s.Pelvis[0])),
      peakHandStepDeg: round(
        Math.max(
          ...samples.slice(1).map((s, i) => (q(s.HandR).angleTo(q(samples[i].HandR)) * 180) / Math.PI),
        ),
      ),
    }
    samples.forEach((s, i) => {
      for (const [n, r] of Object.entries(s))
        csv.push([move, i, next[i].t, next[i].q, stage, n, ...r].join(','))
    })
  }
  const errors = rows.map(({ C, D }) => Math.hypot(...C.HandR.slice(0, 3).map((v, i) => D.HandR[i] - v)))
  stats.maxHandDifference = round(Math.max(...errors))
  if (move === 'Cut') {
    stats.hitDifference = round(errors[18])
    assert(errors[18] < 0.0001)
  } else assert(stats.maxHandDifference < 0.0001)
}
const gl = await new GLTFLoader().parseAsync(
  new Uint8Array(fs.readFileSync('human-motion/v4/company.glb')).buffer,
  '',
)
const uniform = gl.scene.getObjectByName('Uniform')
const skin = uniform.skeleton,
  { skinIndex: index, skinWeight: weight } = uniform.geometry.attributes
const use = {},
  bones = skin.bones
let worst = 0
for (let i = 0; i < weight.count; i++) {
  let sum = 0
  for (let k = 0; k < 4; k++) {
    const w = weight.getComponent(i, k)
    if (!w) continue
    const n = bones[index.getComponent(i, k)].name
    use[n] = (use[n] ?? 0) + 1
    sum += w
  }
  worst = Math.max(worst, Math.abs(sum - 1))
}
assert(worst < 0.0001)
out.rig = {
  bones: bones.length,
  vertices: weight.count,
  normalizationError: worst,
  weights: use,
  rest: bones.map((b) => [b.name, b.parent.name, ...b.position.toArray(), ...b.quaternion.toArray()]),
}
fs.writeFileSync(dir + 'curves.csv', csv.join('\n') + '\n')
fs.writeFileSync('human-motion/chain/analysis.json', JSON.stringify(out, null, 2) + '\n')
console.log(out.movies, out.frames)
for (const m of Object.values(out.clips)) console.table(m)
