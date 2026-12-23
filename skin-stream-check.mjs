import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Group, Matrix4 } from 'three'
import { prepareHorses, horsePool } from './horse-runtime.js'
import { ground } from './sim.js'
import { skinStream } from './skin-stream.js'

const source = await prepareHorses(
  ...['horse', 'field'].map(name => new Uint8Array(readFileSync('horse-motion/' + name + '.glb')).buffer),
)
assert(source.bindGaits)
const optimized = horsePool(new Group(), source, ground)
const reference = horsePool(new Group(), { ...source, bindGaits: null }, ground)
const rider = { id: 33, k: 3, team: 1 }
const pose = (pool, i) => {
  const speed = i % 13 === 0 ? 0 : 7 * Math.abs(Math.sin(i * 0.173))
  const base = new Matrix4().makeRotationY(i * 0.19).setPosition(i / 4, 0.6, -3)
  return pool.pose(rider, base, speed, i / 7, i / 31, i % 17 === 0 ? 0.54 : 0, 1, i % 2 === 0, i / 49)
}
for (let i = 0; i < 350; i++) {
  const a = pose(optimized, i), b = pose(reference, i)
  a.mesh.skeleton.update()
  b.mesh.skeleton.update()
  assert.deepEqual(a.mesh.skeleton.boneMatrices, b.mesh.skeleton.boneMatrices, 'gait ' + i)
  assert.deepEqual(a.seat.elements, b.seat.elements)
}
console.log('PASS 350 gait transitions, hoof corrections, falls and saddle poses')

// Run the actual worker handler with delivery controlled by the test. A
// delayed job must neither leak an old pose nor race reuse of its input.
const messages = []
const globals = ['Worker', 'self', 'crossOriginIsolated', 'navigator']
const saved = globals.map(key => Object.getOwnPropertyDescriptor(globalThis, key))
class DelayedWorker {
  postMessage(message, transfer = []) {
    messages.push(structuredClone(message, { transfer }))
  }
}
try {
  globalThis.self = {}
  globalThis.Worker = DelayedWorker
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { hardwareConcurrency: 8 } })
  globalThis.crossOriginIsolated = false
  assert.equal(skinStream(), null)
  globalThis.crossOriginIsolated = true
  await import('./skin-worker.js')
  const drain = () => {
    for (const data of messages.splice(0)) self.onmessage({ data })
  }
  const stream = skinStream()
  const skeleton = pose(optimized, 0).mesh.skeleton
  stream.begin()
  stream.submit(skeleton)
  stream.flush()
  assert(!stream.read(skeleton))
  stream.begin()
  pose(optimized, 1)
  stream.submit(skeleton)
  drain()
  assert(!stream.read(skeleton))
  for (let i = 2; i <= 100; i++) {
    stream.begin()
    pose(optimized, i)
    stream.submit(skeleton)
    stream.flush()
    drain()
    assert(stream.read(skeleton))
    const result = skeleton.boneMatrices.slice()
    skeleton.update()
    assert.deepEqual(result, skeleton.boneMatrices)
  }
  console.log('PASS late frames, isolation fallback and 99 worker palettes')
} finally {
  globals.forEach((key, i) => {
    if (saved[i]) Object.defineProperty(globalThis, key, saved[i])
    else delete globalThis[key]
  })
}
