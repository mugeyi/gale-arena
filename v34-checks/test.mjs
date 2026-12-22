import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  readdirSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { bundle, sha, manifest } from '../kit-manifest.mjs'
import { environment } from '../strategy/session.js'
import { tournament } from '../arena.js'
import { archive, restore } from '../replay.js'

const dir = mkdtempSync(resolve('.work/v34-'))
const json = (f) => JSON.parse(readFileSync(join(dir, f)))
const invoke = (...args) =>
  execFileSync(process.execPath, args, {
    cwd: dir,
    windowsHide: true,
    stdio: 'pipe',
    encoding: 'utf8',
    env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' },
  })
const cli = (...args) => invoke('strategy.js', ...args)
const result = (...args) => JSON.parse(cli(...args))
const root = environment()
const evidence = { root, packages: {}, matches: [] }
function extract(kind, pack) {
  const zip = resolve(pack.name)
  const list = execFileSync('tar.exe', ['-tf', zip], { encoding: 'utf8' })
    .trim()
    .split(/\r?\n/)
    .map((f) => f.replaceAll('\\', '/'))
  assert.deepEqual(list.sort(), Object.keys(pack.files).sort())
  execFileSync('tar.exe', ['-xf', zip, '-C', dir])
  for (const [f, bytes] of Object.entries(pack.files))
    assert.equal(sha(readFileSync(join(dir, f))), sha(bytes), f)
  evidence.packages[kind] = {
    name: pack.name,
    files: list.length,
    bytes: readFileSync(zip).length,
    sha256: sha(readFileSync(zip)),
  }
  console.log('PASS', kind, list.length, 'files')
}
extract('core', bundle())
assert.deepEqual(readdirSync(dir).sort(), [
  'KIT-MANIFEST.json',
  'README.md',
  'STRATEGY.md',
  'TOOLS.md',
  'engine',
  'examples',
  'package.json',
  'strategy.js',
])
for (const f of ['README.md', 'STRATEGY.md', 'TOOLS.md']) {
  const doc = readFileSync(join(dir, f), 'utf8')
  for (const [, link] of doc.matchAll(/\]\(([^)]+)\)/g)) {
    const [target, section] = link.split('#')
    assert(manifest.resources[target], link)
    if (section)
      assert(
        readFileSync(join(dir, target), 'utf8')
          .toLowerCase()
          .replaceAll(' ', '-')
          .includes('#-' + section),
        link,
      )
  }
  for (const [ref] of doc.matchAll(/examples\/[\w.-]+\.json/g)) assert(manifest.resources[ref], ref)
}
const env = result('doctor', '--resources')
evidence.env = env
for (const k of ['engine', 'tools', 'protocol']) assert.deepEqual(env[k], root[k])
assert.equal(env.engine, JSON.parse(readFileSync('v33-checks/evidence.json')).root.engine)
assert.match(cli('help'), /match .*cup/)
for (const f of Object.keys(manifest.resources).filter((f) => f.endsWith('.source.json'))) {
  const out = f.split('/')[1].replace('.source', '')
  assert.equal(result('build', f, out).info.id, result('check', out).id)
}
const failed = (pattern, ...args) =>
  assert.throws(
    () => cli(...args),
    (e) => e.status === 1 && pattern.test(JSON.parse(e.stdout).error),
  )
failed(/EEXIST/, 'build', 'examples/intercept.source.json', 'intercept.json')
failed(/种子/, 'match')
const start = result(
  'test',
  'intercept.json',
  'trial',
  '--against',
  '0,1,2',
  '--seeds',
  '17',
  '--stop-after',
  '1',
)
assert.equal(start.remaining, 2)
mkdirSync(join(dir, 'saved'))
for (const f of ['README.md', 'STRATEGY.md', 'TOOLS.md', 'examples'])
  renameSync(join(dir, f), join(dir, 'saved', f))
assert.deepEqual(result('doctor'), env)
failed(/ENOENT/, 'doctor', '--resources')
const resumed = result('resume', 'trial', '--jobs', '2')
assert(resumed.complete && resumed.reused === 1 && resumed.computed.length === 2)
assert.equal(result('resume', 'trial').reused, 3)
assert.equal(result('failures', 'trial').total, 3)
assert(
  cli('review', 'trial', '1', 'a:lord', '0', '10', '--explain').trim().split(/\r?\n/).length > 1,
)
for (const { file, sha256 } of json('trial/summary.json').reports) {
  const cup = json('trial/' + file)
  assert.deepEqual(cup, await tournament(cup.spec))
  assert.equal(sha(readFileSync(join(dir, 'trial', file))), sha256)
  evidence.matches.push({ file, sha256 })
}
assert.equal(evidence.matches.length, 3)
cli('match', '17', 'feedback.json', '1', 'single.json')
assert.equal(json('single.json').version, 17)
assert.deepEqual(archive(restore(json('single.json')).b), json('single.json'))
for (const f of readdirSync(join(dir, 'saved'))) renameSync(join(dir, 'saved', f), join(dir, f))
for (const f of [
  'engine/strategy/contact.js',
  'engine/combat-v2/path-data.js',
  'strategy.js',
  'examples/basic.json',
]) {
  const path = join(dir, f)
  const original = readFileSync(path)
  writeFileSync(path, Buffer.concat([original, Buffer.from('\n')]))
  if (f.startsWith('examples/')) {
    assert.deepEqual(result('doctor'), env)
    failed(/开发包文件不符/, 'doctor', '--resources')
  } else failed(/清单不符|开发包文件不符|内核不符/, 'doctor')
  writeFileSync(path, original)
}
assert.deepEqual(result('doctor', '--resources'), env)
console.log(
  'PASS independent resources, tamper rejection, workers, resume, review, 3 paired cups and v17',
)
if (process.argv.includes('--extras')) {
  extract('arena', bundle('arena'))
  // Reconstruct the expected research archive from its pinned public inputs, after validating paths.
  const name = manifest.name.replace('CombatV2', 'research')
  const pins = JSON.parse(readFileSync('kit/public-v27.json'))
  for (const f of Object.keys(pins)) {
    const path = join(dir, 'published', f)
    mkdirSync(resolve(path, '..'), { recursive: true })
    writeFileSync(
      path,
      execFileSync('tar.exe', ['-xOf', resolve(name), 'research/' + f], { maxBuffer: 16000000 }),
    )
  }
  extract('research', bundle('research', join(dir, 'published')))
  for (const k of ['arena', 'research'])
    for (const [f, h] of Object.entries(json(k + '/SHA256.json')))
      assert.equal(sha(readFileSync(join(dir, f))), h)
  const plans = Object.keys(pins)
    .filter((f) => f.startsWith('v27/plans/'))
    .map((f) => 'research/' + f)
  assert.equal(plans.length, 6)
  assert(
    cli('check', ...plans)
      .trim()
      .split(/\r?\n/)
      .map(JSON.parse)
      .every((p) => p.accepted),
  )
  const trial = JSON.parse(invoke('arena/batch.mjs', 'examples/basic.json', 'practice', '17', '1'))
  assert.equal(trial.remaining, 23)
  assert.deepEqual(result('doctor', '--resources'), env)
  console.log('PASS public V27 inputs, batch schedule and optional packs')
}
const path = join(dir, 'evidence.json')
writeFileSync(path, JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx' })
console.log('PASS V34', path)
