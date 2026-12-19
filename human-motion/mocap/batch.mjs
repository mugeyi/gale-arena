// Run at repository root. Blender, Node and FFmpeg must use the same checkout.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const dir = 'human-motion/mocap/'
const installed = 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
const blender = process.env.BLENDER || (fs.existsSync(installed) ? installed : 'blender')
fs.mkdirSync('.work/mocap', { recursive: true })
const run = (bin, ...args) => execFileSync(bin, args, { stdio: 'inherit' })
const bpy = (file) =>
  run(
    blender,
    '-b',
    '--factory-startup',
    '--disable-autoexec',
    '--python-exit-code',
    '1',
    '--python',
    dir + file + '.py',
  )
const node = (file, ...args) => run(process.execPath, dir + file + '.mjs', ...args)
if (process.argv.includes('--bake')) bpy('bake')
bpy('reference')
for (const task of ['reference', 'audit', 'crowd']) node(task)
if (process.argv.includes('--film')) {
  node('capture', '--film')
  node('camera')
  node('film')
}
