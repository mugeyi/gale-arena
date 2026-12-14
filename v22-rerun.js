// Previous npm study commands must not mix current inputs with frozen output.
// Run the original command list inside a new local directory. The archived
// evidence and the application both remain untouched.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
const scripts = JSON.parse(readFileSync('baseline-v22/package.json')).scripts
const command = process.argv[2]
if (
  !/^ride-(study|league|lockstep|rosters|cross|contrasts|pace|queues|initiative|film|verify|bench|close|parity|import)$/.test(
    command,
  )
)
  throw Error('Unknown archive command')
mkdirSync('mounts-v24', { recursive: true })
const dir = mkdtempSync('mounts-v24/check-v22-')
console.log('Independent v22 rerun in', dir)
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
folder('baseline-v22', /\.(js|json|css|html)$/, '')
folder('baseline-v21', /\.(js|json)$/)
folder('ride-v22/experiments/pre-lane', /\.js$/)
folder('ride-v22', /\.json$/)
folder('research', /^speed-v2[12]\.json$/)
if (
  ['ride-film', 'ride-bench', 'ride-close', 'ride-verify', 'ride-import', 'ride-parity'].includes(command)
) {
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
