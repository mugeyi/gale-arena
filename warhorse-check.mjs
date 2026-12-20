// Read-only V2 attachment checks. Run with node warhorse-check.mjs.
import assert from 'node:assert/strict'
import * as T from 'three'
import { init, ground } from './sim.js'
import { stepView } from './view-motion.js'
import { soldiers } from './art.js'

const battle = init(17)
const scene = new T.Scene()
const draw = soldiers(scene)
const camera = new T.PerspectiveCamera(40, 1.6, 0.02, 250)
const vector = (...args) => new T.Vector3(...args)
function instance(name, i) {
  const part = scene.getObjectByName(name)
  assert(part?.count > i, name)
  const matrix = new T.Matrix4()
  part.getMatrixAt(i, matrix)
  assert(matrix.elements.every(Number.isFinite))
  return matrix
}

let samples = 0
for (const tick of [0, 60, 85, 145, 220, 288, 307]) {
  while (battle.tick < tick) stepView(battle)
  for (const id of tick < 279 ? [36, 43, 49] : [86]) {
    const u = battle.units[id]
    const units = battle.units.slice()
    units[Symbol.iterator] = function* () {
      yield u
    }
    const y = ground(u.x, u.z) + 1.55
    camera.position.set(u.x, y, u.z + 6)
    camera.lookAt(u.x, y, u.z)
    camera.updateMatrixWorld()
    for (const high of [false, true]) {
      draw({ ...battle, units }, tick, 0, camera, high)
      scene.updateMatrixWorld()
      for (let i = 0; i < 4; i++) instance('hoof', i)
      if (!high) {
        instance('horse' + u.k, 0)
        assert.equal(scene.getObjectByName('stirrup')?.count ?? 0, 0)
        continue
      }
      const horse = scene.children.find(
        (o) => o.visible && o.isSkinnedMesh && o.skeleton.bones[1].position.x > 0.5,
      )
      assert(horse)
      for (let i = 0; i < 2; i++) {
        const side = 2 * i - 1
        const iron = instance('stirrup', i)
        if (u.mounted) assert.deepEqual(iron.elements, instance('shoe', i).elements)
        else assert.notDeepEqual(iron.elements, instance('shoe', i).elements)
        const strap = vector(0, 1, 0).applyMatrix4(instance('stirrupLeather', i))
        assert(strap.distanceTo(vector(0.097, 0.09, 0).applyMatrix4(iron)) < 1e-5)
        const bit = vector(1.353, 1.798, side * 0.135)
          .applyMatrix4(horse.skeleton.boneInverses[2])
          .applyMatrix4(horse.skeleton.bones[2].matrixWorld)
        const line = vector().applyMatrix4(instance('bridleLines', i * 3))
        assert(bit.distanceTo(line) < 1e-5)
        samples++
      }
    }
  }
}
console.log('PASS', samples, 'bit and stirrup pairs, mounted and separated, both levels checked')
