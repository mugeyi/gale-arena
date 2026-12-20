import assert from 'node:assert/strict'
import { copyFileSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join, dirname, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { studyInputs, studyKey, leagueKey, sources } from './source-inputs.js'
import { mountRules as version } from './cavalry.js'
import { horseLife as hp } from './mounts.js'
import { destinations } from './wheel-plan.js'

const folder = resolve('.work')
mkdirSync(folder, { recursive: true })
const dir = mkdtempSync(join(folder, 'inputs-'))
const base = pathToFileURL(dir + sep)
const target = '.experiments/v24/league.json'
const modules = [
  'league',
  'ride-parity',
  'mount-study',
  'mount-balance',
  'wheel-trial',
  'bow-study',
]
const inputs = (name, root) =>
  studyInputs(
    name + '.js',
    name === 'bow-study' ? ['sim.js', 'orders.js', 'arena.js', 'cavalry.js'] : [],
    root,
  )
const all = Object.fromEntries(modules.map((n) => [n, inputs(n)]))
const keys = (root) =>
  modules.map((n) =>
    n === 'league' ? leagueKey(target, '', root) : studyKey(inputs(n, root), 'fixture'),
  )
const write = (name, value) => {
  const p = join(dir, '.experiments', name)
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, JSON.stringify(value))
}
function reject(args, pattern) {
  const proc = spawnSync(process.execPath, args, {
    cwd: dir,
    windowsHide: true,
    encoding: 'utf8',
    timeout: 10000,
  })
  assert.equal(proc.status, 1, proc.stderr)
  assert.match(proc.stderr, pattern)
}
try {
  for (const file of new Set(Object.values(all).flatMap((obj) => Object.keys(obj)))) {
    mkdirSync(dirname(join(dir, file)), { recursive: true })
    copyFileSync(file, join(dir, file))
  }
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}')
  const prior = keys(base)
  assert.deepEqual(prior, keys())
  for (const inputs of Object.values(all))
    for (const f of Object.keys(sources(['sim.js', 'replay.js']))) assert(inputs[f], f)
  const node = process.version
  const modes = [
    ['mount-study', 'after', 'v24/', { tag: 'after', version, hp, node }],
    ['mount-balance', 'balance', 'v24/', { tag: 'balance', version, hp, node }],
    [
      'wheel-trial',
      'mini',
      'v24/wheel/',
      { tag: 'mini', version, routes: Object.keys(destinations), node },
    ],
    ['bow-study', 'after', 'bow/', { mode: 'after', mask: version, version: node }],
  ]
  for (const [n, tag, prefix, info] of modes)
    write(prefix + tag + '.json.partial', { info: { ...info, inputs: all[n] }, rows: null })
  const edge = 'test'
  write('v24/parity.json', { edge, fingerprint: studyKey(all['ride-parity'], edge), rows: [] })
  write('v24/league.json', { fingerprint: 'obsolete', all: [] })
  reject(['ride-parity.js', '--check'], /stale Node data/)
  for (const dependency of ['bypass.js', 'replay.js', 'orders.js', 'terrain.js', 'combat-v2/version.js', 'combat-v2/arrows.js']) {
    const path = join(dir, dependency),
      original = readFileSync(path, 'utf8')
    const changed =
      dependency === 'combat-v2/version.js'
        ? original.replace('const movementVersion = 1', 'const movementVersion = 2')
        : original + '\n// cache test\n'
    assert.notEqual(original, changed)
    writeFileSync(path, changed)
    const next = keys(base)
    assert(next.every((k, i) => k !== prior[i]))
    if (dependency === 'bypass.js') {
      for (const [name, tag] of modes)
        reject([name + '.js', tag], /AssertionError[\s\S]*bypass\.js/)
      reject(['ride-parity.js', '--check'], /stale browser data/)
    }
    writeFileSync(path, original)
    assert.deepEqual(keys(base), prior)
    console.log('PASS', dependency, modules.length, 'keys invalidated and restored')
  }
  writeFileSync(join(dir, 'future.js'), 'export const flag=true')
  writeFileSync(
    join(dir, 'bypass.js'),
    readFileSync('bypass.js', 'utf8') + "\nimport './future.js'\n",
  )
  assert(modules.every((n) => inputs(n, base)['future.js']))
  console.log('PASS new transitive dependency, stale study partials and parity rejection')
} finally {
  if (dirname(dir) === folder) rmSync(dir, { recursive: true, force: true })
}
