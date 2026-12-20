import meshes from './warhorse-data.js'
import { appendMesh } from './soldier.js'
import { Vector3 } from 'three'

// Colour multipliers in linear light for the bay, chestnut and grey masters.
const coats = [
  { 4: [0.68, 0.65, 0.66], 5: [0.78, 0.78, 0.78] },
  { 4: [1.07, 0.91, 0.74], 5: [2.2, 1.46, 1.24] },
  { 4: [2.34, 7.6, 14.6], 5: [6, 8, 9] },
]
export function horsePart(s, name, k) {
  appendMesh(s, 'mount-' + name + '-' + k, meshes[name], 10000, coats[k - 3])
}
export function horse(s, k, near = false) {
  for (const name of ['body', 'hair', 'bridle', 'saddle']) horsePart(s, name + Number(near), k)
}

// Bit rings have full head weight. Rotate their rest positions through the same
// two pivots as the skin, without waiting for the renderer's matrixWorld pass.
export function bitPosition(rig, side) {
  const { chest, head, mesh } = rig
  return new Vector3(1.353, 1.798, side * 0.135)
    .sub(chest.position)
    .sub(head.position)
    .applyQuaternion(head.quaternion)
    .add(head.position)
    .applyQuaternion(chest.quaternion)
    .add(chest.position)
    .applyMatrix4(mesh.matrix)
}
