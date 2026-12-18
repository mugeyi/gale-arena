// Blender reference meshes use the exact game grip origins.
import { Sculpt, gear } from '../../art.js'
import { bowMesh } from '../../bow-mesh.js'
import { cavalryBlade } from '../../vesture.js'
import fs from 'node:fs'
const props = {}
for (const [name, k, side] of [
  ['Dao', 0, 1],
  ['Shield', 0, -1],
  ['Pike', 1, 1],
  ['Bow', 2, -1],
  ['Lance', 3, 1],
  ['Sabre', 3, 1],
  ['HorseBow', 4, -1],
]) {
  const s = new Sculpt(true)
  if (name === 'Sabre') cavalryBlade(s)
  else if (k === 2 || k === 4) bowMesh(s, k, true)
  else gear(s, k, side, true)
  props[name] = { p: s.p, i: s.i, c: s.c, bone: side === 1 ? 'Weapon.R' : 'Weapon.L' }
}
fs.mkdirSync('.work/human4', { recursive: true })
fs.writeFileSync('.work/human4/props.json', JSON.stringify(props))
