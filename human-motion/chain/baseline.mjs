// Keep the pre-rework player isolated in the review page only.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const dir = '.work/chain/'
fs.mkdirSync(dir, { recursive: true })
for (const file of ['company.js', 'mocap-timing.js', 'human-motion/mocap/sword.glb']) {
  const bytes = execFileSync('git', ['show', '51070bb:' + file], { maxBuffer: 8000000 })
  fs.writeFileSync(dir + file.split('/').pop(), bytes)
}
