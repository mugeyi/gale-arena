// Previous npm study commands must not mix current inputs with frozen output.
// Run the original command list inside a new local directory. The archived
// evidence and the application both remain untouched.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
const scripts = JSON.parse(readFileSync('baseline-v23/package.json')).scripts
const command = process.argv[2]
if (!/^bow-(test|stage|study|league|verify|audit|bench|film)$/.test(command))
  throw Error('Unknown archive command')
mkdirSync('mounts-v24', { recursive: true })
const dir = mkdtempSync('mounts-v24/check-v23-')
console.log('Independent v23 rerun in', dir)
const copy = (from, to = from) => {
  const dest = join(dir, to)
  mkdirSync(dirname(dest), { recursive: true })
  copyFileSync(from, dest)
}
const folder = (name, pattern, target = name) => {
  for (const f of readdirSync(name, { withFileTypes: true })) {
    if (f.isFile() && pattern.test(f.name)) copy(join(name, f.name), join(target, f.name))
  }
}
folder('baseline-v23', /\.(js|json|css|html)$/, '')
folder('baseline-v21', /\.(js|json)$/)
folder('baseline-v22', /\.(js|json)$/)
folder('ride-v22', /\.json$/)
folder('bows-v23', /\.json$/)
folder('research', /^speed-v2[12]\.json$/)
if (['bow-verify', 'bow-bench', 'bow-stage', 'bow-film'].includes(command)) {
  for (const rel of [
    'package.json',
    'LICENSE',
    'build/three.module.js',
    'build/three.core.js',
    'examples/jsm/controls/OrbitControls.js',
  ])
    copy('node_modules/three/' + rel)
}
for (const line of scripts[command].split(' && ')) {
  const [exe, script, ...args] = line.split(' ')
  if (exe !== 'node' || !/^([a-z-]+)\.js$/.test(script)) throw Error('Unexpected historical script')
  const result = spawnSync(process.execPath, [script, ...args, ...process.argv.slice(3)], {
    cwd: dir,
    stdio: 'inherit',
    windowsHide: true,
  })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
