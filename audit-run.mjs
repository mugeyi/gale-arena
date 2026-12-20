// Keep generated evidence out of the project and frozen comparison directories.
import { existsSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { historicalFiles } from './history/isolated.mjs'

const suites = {
  m42: ['combat-movement.mjs'],
  legacy: [],
  'legacy-m42': [
    'turn-check.js',
    'passage-check.js',
    'rank-check.mjs',
    'bypass-check.mjs',
    'resume-check.mjs',
  ],
  history: [
    'mount-tracks.js --check',
    'mount-check.js',
    'wheel-check.js',
    'compare-check.js',
    'mount-outcomes.js',
  ],
  wheel: ['wheel-check.js'],
  mount: ['mount-check.js'],
  kit: ['mount-kit.js'],
  core: JSON.parse(readFileSync('package.json')).coreChecks,
}
const mode = process.argv[2]
assert(Object.hasOwn(suites, mode))
const historical = !['m42', 'core'].includes(mode)
const sealed = historical && !mode.startsWith('legacy')
const git = (...args) => execFileSync('git', args, { windowsHide: true })
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')
const folder = resolve('.work')
mkdirSync(folder, { recursive: true })
const dir = mkdtempSync(join(folder, mode + '-'))
try {
  const paths = git('ls-files', '-z', '--cached', '--others', '--exclude-standard')
    .toString()
    .split('\0')
  for (const f of paths) {
    if (
      !/\.(js|mjs|json|md|html|css|zip)$/.test(f) &&
      !(sealed && /^mounts-v24\/.*\.(mp4|jpg|png)$/.test(f))
    )
      continue
    // The Git index may still contain the original names of archived sources.
    if (!existsSync(f) && existsSync(join('history/v1', f))) continue
    const target = join(dir, f)
    mkdirSync(dirname(target), { recursive: true })
    copyFileSync(f, target)
  }
  if (historical) {
    const { engine } = historicalFiles(dir, true)
    console.log('Isolated historical audit', engine, process.version)
    if (mode === 'legacy') suites.legacy = JSON.parse(readFileSync(join(dir, 'package.json'))).coreChecks
  }
  if (sealed) {
    const manifest = JSON.parse(readFileSync('mounts-v24/kit-check.json'))
    assert.equal(sha('Gale-Strategy-Kit.zip'), manifest.kit)
    for (const [file, hash] of Object.entries(manifest.files)) {
      const original = join('mounts-v24/kit', file)
      assert.equal(sha(original), hash, file)
      copyFileSync(original, join(dir, file))
    }
    // These measurement programs are not distributed in the strategy kit.
    // The old audit verifies their original hashes as well as the engine's.
    for (const name of ['mount-study', 'mount-balance', 'wheel-trial', 'ride-parity']) {
      const f = name + '.js'
      writeFileSync(join(dir, f), git('show', 'm42-accepted:' + f))
    }
    writeFileSync(join(dir, '.sealed-v24'), 'read-only evidence checks')
  }
  if (mode === 'legacy-m42') {
    // turn.html loads the normal troops and mounts in the isolated server.
    for (const asset of [
      'human-motion/v4/company.glb',
      'human-motion/mixamo/company.glb',
      'human-motion/riders/riders.glb',
      'human-motion/arsenal/arsenal.glb',
      'horse-motion/horse.glb',
      'horse-motion/field.glb',
    ]) {
      mkdirSync(dirname(join(dir, asset)), { recursive: true })
      copyFileSync(asset, join(dir, asset))
    }
    for (const part of [
      'build/three.module.js',
      'build/three.core.js',
      'examples/jsm/controls/OrbitControls.js',
      'examples/jsm/loaders/GLTFLoader.js',
      'examples/jsm/utils/SkeletonUtils.js',
      'examples/jsm/utils/BufferGeometryUtils.js',
    ]) {
      const f = 'node_modules/three/' + part
      mkdirSync(dirname(join(dir, f)), { recursive: true })
      copyFileSync(f, join(dir, f))
    }
  }
  for (const command of suites[mode]) {
    console.log('Checking', mode, command)
    execFileSync(process.execPath, command.split(' '), {
      cwd: dir,
      windowsHide: true,
      stdio: 'inherit',
    })
    // Downstream checks must still see the original accepted reference.
    if (mode === 'legacy-m42') {
      const file = command.split('-')[0] + '-results.json'
      copyFileSync(file, join(dir, file))
    }
  }
} finally {
  if (dirname(dir) === folder) rmSync(dir, { recursive: true, force: true })
}
