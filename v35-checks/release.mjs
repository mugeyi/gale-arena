// Assemble only the three public, verified archives. Never scan an experiment directory for submissions.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
} from 'node:fs'
import { name, researchName, bundle, sha, manifest, researchPins } from '../kit-manifest.mjs'
import { environment } from '../strategy/session.js'

mkdirSync('.work', { recursive: true })
const version = manifest.version.split('.')[0]
const stage = mkdtempSync(resolve('.work/release' + version + '-')),
  folder = 'Gale-V' + version + '-AI-Challenge',
  dir = join(stage, folder)
mkdirSync(dir)
const read = (f) => JSON.parse(readFileSync(join(dir, f)))
const tar = (...args) => execFileSync('tar.exe', args, { encoding: 'utf8', windowsHide: true })
const kits = { core: name, arena: name.replace('CombatV2', 'arena'), research: researchName }
const packages = {},
  seen = new Set()
for (const [kind, file] of Object.entries(kits)) {
  const paths = tar('-tf', file)
    .trim()
    .split(/\r?\n/)
    .map((p) => p.replaceAll('\\', '/'))
  for (const p of paths) {
    assert(/^(?:[\w-]+\/)*[\w.-]+$/.test(p) && !p.includes('..') && !seen.has(p), p)
    seen.add(p)
  }
  tar('-xf', file, '-C', dir)
  const { files } = bundle(kind, join(dir, 'research'))
  assert.deepEqual(paths.sort(), Object.keys(files).sort())
  for (const [f, bytes] of Object.entries(files))
    assert.equal(sha(readFileSync(join(dir, f))), sha(bytes), f)
  if (kind !== 'core')
    for (const [f, h] of Object.entries(read(kind + '/SHA256.json')))
      assert.equal(sha(readFileSync(join(dir, f))), h, f)
  packages[kind] = { file, files: paths.length, sha256: sha(readFileSync(file)) }
}
assert.deepEqual(read('KIT-MANIFEST.json'), manifest)
assert.equal(Object.keys(researchPins()).filter((p) => p.includes('/plans/')).length, 11)
const cli = (cwd, ...args) =>
  JSON.parse(
    execFileSync(process.execPath, ['strategy.js', ...args], {
      cwd,
      windowsHide: true,
      encoding: 'utf8',
    }),
  )
const check = (cwd) => cli(cwd, 'doctor', '--resources')
const env = check(dir)
assert.equal(env.tools, environment().tools)
const full = name.replace('CombatV2', 'Complete')
const build = join(stage, full)
tar('-acf', build, '-C', stage, folder)
const unpacked = join(stage, 'extracted')
mkdirSync(unpacked)
tar('-xf', build, '-C', unpacked)
const dest = join(unpacked, folder)
assert.deepEqual(check(dest), env)
for (const f of seen)
  assert.equal(sha(readFileSync(join(dest, f))), sha(readFileSync(join(dir, f))))
assert.equal(
  readdirSync(dest, { recursive: true, withFileTypes: true }).filter((r) => r.isFile()).length,
  seen.size,
)
assert.deepEqual(
  cli(dest, 'check', 'examples/basic.json', '--brief'),
  cli(dir, 'check', 'examples/basic.json', '--brief'),
)
if (!existsSync(full)) writeFileSync(full, readFileSync(build), { flag: 'wx' })
else {
  const replay = join(stage, 'published')
  mkdirSync(replay)
  tar('-xf', full, '-C', replay)
  const members = tar('-tf', full)
    .trim()
    .split(/\r?\n/)
    .filter((p) => !p.endsWith('/'))
  assert.deepEqual(members.sort(), [...seen].map((p) => folder + '/' + p).sort())
  for (const f of seen)
    assert.equal(sha(readFileSync(join(replay, folder, f))), sha(readFileSync(join(dir, f))))
}
packages.full = { file: full, files: seen.size, sha256: sha(readFileSync(full)) }
const evidence = { env, packages }
writeFileSync(join(stage, 'release.json'), JSON.stringify(evidence, null, 2) + '\n')
console.log('PASS', stage, JSON.stringify(packages))
