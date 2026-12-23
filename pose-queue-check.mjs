import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { Bone, Group, Matrix4 } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { prepareCompany } from './company.js'
import { prepareHorses, horsePool } from './horse-runtime.js'
import { ground } from './sim.js'
import { poseQueue } from './pose-queue.js'
import { deferEuler } from './pose-sampler.js'

// Reading Euler angles must restore both directions of Three's binding.
const bone = new Bone(), reference = new Bone()
deferEuler([bone])
for (const b of [bone, reference]) b.rotateZ(0.2).rotateY(0.4)
const retained = bone.rotation
assert.deepEqual(retained.toArray(), reference.rotation.toArray())
for (const b of [bone, reference]) b.rotateX(-0.7)
assert.deepEqual(retained.toArray(), reference.rotation.toArray())
retained.y = reference.rotation.y = -0.3
assert.deepEqual(bone.quaternion.toArray(), reference.quaternion.toArray())

// Deliver the real worker's messages under test control. Map the browser's
// root-relative Three.js import to the same installed build under Node.
const browserPath = '/node_modules/three/build/three.core.js'
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === browserPath) return { url: new URL('.' + browserPath, import.meta.url).href, shortCircuit: true }
    return next(specifier, context)
  },
})
const globals = ['Worker', 'self', 'crossOriginIsolated', 'navigator']
const saved = globals.map(key => Object.getOwnPropertyDescriptor(globalThis, key))
const pending = []
class ControlledWorker {
  postMessage(message) { pending.push(structuredClone(message)) }
}
const drain = () => {
  for (const data of pending.splice(0)) self.onmessage({ data })
}
const asset = path => new Uint8Array(readFileSync(path + '.glb')).buffer
try {
  globalThis.self = {}
  globalThis.Worker = ControlledWorker
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { hardwareConcurrency: 8 } })
  globalThis.crossOriginIsolated = false
  assert.equal(poseQueue(), null)
  globalThis.crossOriginIsolated = true
  await import('./pose-worker.js')
  const queue = poseQueue()
  const people = await prepareCompany(...['v4/company', 'mixamo/company', 'riders/riders', 'arsenal/arsenal']
    .map(path => asset('human-motion/' + path)))
  function bind() {
    const root = clone(people.root)
    const bones = root.getObjectByName('Uniform').skeleton.bones
    return { bones, sample: people.bindLayers(Object.fromEntries(bones.map(b => [b.name, b]))) }
  }
  const a = bind(), b = bind()
  const names = Object.keys(people.clips).filter(key => key.endsWith('/base')).map(key => key.slice(0, -5))
  assert(queue.begin())
  const jobs = Array.from({ length: 17 }, (_, i) =>
    a.sample.queue(queue, [[names[i] + '/base', i / 17, 1]]))
  drain()
  assert(jobs[15].read([]))
  assert.equal(jobs[16].read([]), false)
  queue.flush()
  drain()
  assert(jobs[16].read([]))
  for (let i = 0; i < names.length; i++) {
    assert(queue.begin())
    const rows = []
    for (const layer of ['base', 'upper']) {
      rows.push([names[i] + '/' + layer, i / names.length, 0.41])
      rows.push([names[(i + 3) % names.length] + '/' + layer, 1, 0.32])
    }
    const job = a.sample.queue(queue, rows)
    queue.flush()
    assert.equal(job.read([]), false)
    if (i === 0) {
      assert.equal(queue.begin(), false)
      drain()
      assert.equal(job.read([]), false)
    } else {
      drain()
      assert(job.read([]))
    }
    a.sample(rows, job)
    b.sample(rows)
    for (let j = 0; j < a.bones.length; j++) {
      assert.deepEqual(a.bones[j].position.toArray(), b.bones[j].position.toArray())
      assert.deepEqual(a.bones[j].quaternion.toArray(), b.bones[j].quaternion.toArray())
    }
  }
  const mounts = await prepareHorses(asset('horse-motion/horse'), asset('horse-motion/field'))
  const pools = [horsePool(new Group(), mounts, ground), horsePool(new Group(), mounts, ground)]
  const rider = { id: 9, k: 3, team: 0 }
  for (let i = 0; i < 180; i++) {
    const base = new Matrix4().makeRotationY(i / 35).setPosition(2, 0, i / 15)
    const gait = [7 * Math.abs(Math.sin(i / 9)), i / 4, i / 19, i % 27 ? 0 : 0.35]
    assert(queue.begin())
    for (const pool of pools) pool.begin()
    pools[0].queue(queue, rider, ...gait, i / 37)
    queue.flush()
    if (i % 3) drain()
    const pair = pools.map(pool => pool.pose(rider, base, ...gait, 1, i % 2 === 0, i / 37))
    drain()
    assert.deepEqual(pair[0].seat.elements, pair[1].seat.elements)
    for (const key in pair[0].bones)
      assert.deepEqual(pair[0].bones[key].matrixWorld.elements, pair[1].bones[key].matrixWorld.elements)
  }
  console.log('PASS', names.length, 'layer pairs, 180 mount poses, delayed delivery and fallback')
} finally {
  hooks.deregister()
  globals.forEach((key, i) => {
    if (saved[i]) Object.defineProperty(globalThis, key, saved[i])
    else delete globalThis[key]
  })
}
