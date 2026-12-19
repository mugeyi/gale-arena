import { shots } from './shots.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const out = {}
const read = (name) => JSON.parse(fs.readFileSync('.work/mocap/' + name + '.json'))
function motion(rows) {
  const steps = rows
    .slice(1)
    .map((r, i) => Math.hypot(...r.slice(3, 6).map((x, j) => x - rows[i][3 + j])))
  return {
    maxStep: Math.max(...steps),
    maxStepChange: Math.max(...steps.slice(1).map((v, i) => Math.abs(v - steps[i]))),
  }
}
for (const [name, speed, , frames] of shots) {
  const a = read('old' + name),
    b = read('new' + name)
  assert.equal(b.length, frames)
  assert.deepEqual(a, b)
  assert(b.every((r, i) => r[0] === b[0][0] + i / 4))
  out[name] = motion(b)
  if (speed && !name.startsWith('close')) assert.equal(out[name].maxStep, 0)
}
if (fs.existsSync('.work/mocap/first-follow.json')) out.beforeDamping = motion(read('first-follow'))
console.table(out)
fs.writeFileSync('human-motion/mocap/camera.json', JSON.stringify(out, null, 2) + '\n')
