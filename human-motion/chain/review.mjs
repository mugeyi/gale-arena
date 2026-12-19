import fs from 'node:fs'
import { shots } from './shots.mjs'
import * as T from 'three'
const dir = '.work/chain/'
const curves = {}
for (const line of fs
  .readFileSync(dir + 'curves.csv', 'utf8')
  .trim()
  .split('\n')
  .slice(1)) {
  const [move, i, t, q, stage, joint, ...raw] = line.split(',')
  const values = raw.map(Number)
  const rot = new T.Euler().setFromQuaternion(new T.Quaternion(...values.slice(3)), 'YXZ')
  const row = ((curves[move] ??= [])[+i] ??= {})
  ;(row[stage] ??= {})[joint] = [
    ...values.slice(0, 3).map((v) => v * 100),
    rot.x * 57.29578,
    rot.y * 57.29578,
    rot.z * 57.29578,
  ].map((v) => +v.toFixed(3))
}
const template = fs.readFileSync('human-motion/chain/review.html', 'utf8')
fs.writeFileSync(
  dir + 'review.html',
  template.replace('/*SHOTS*/', JSON.stringify(shots)).replace('/*CURVES*/', JSON.stringify(curves)),
)
