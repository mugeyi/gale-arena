// Run at the repository root with the original archive and v4 worktree present.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const installed = 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
const blender = process.env.BLENDER || (fs.existsSync(installed) ? installed : 'blender')
const run = (exe, ...args) => execFileSync(exe, args, { stdio: 'inherit' })
const bpy = (file, ...args) =>
  run(
    blender,
    '-b',
    '--factory-startup',
    '--disable-autoexec',
    '--python-exit-code',
    '1',
    '--python',
    'human-motion/' + file + '.py',
    '--',
    ...args,
  )
const node = (file, ...args) => run(process.execPath, 'human-motion/chain/' + file + '.mjs', ...args)
node('baseline')
bpy('mocap/bake', '--bare')
bpy('chain/trace')
run(
  process.execPath,
  'human-motion/mocap/batch.mjs',
  ...(process.argv.includes('--bake') ? ['--bake'] : []),
)
node('skin')
if (process.argv.includes('--film')) {
  node('render', '--film')
  node('analyze')
  node('film')
  node('review')
}
