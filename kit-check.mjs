import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { name, manifest, spec, sha } from './kit-manifest.mjs'
import { make } from './resume-trial.js'
import { archive } from './replay.js'
import { step } from './sim.js'
import { tournament, inspectPlan, parsePlan } from './arena.js'

const dir = mkdtempSync(join(tmpdir(), 'Gale-CombatV2-'))
const read = (f) => JSON.parse(readFileSync(f))
const local = (f) => read(join(dir, f))
const run = (...args) =>
  execFileSync(process.execPath, args, {
    cwd: dir,
    windowsHide: true,
    encoding: 'utf8',
    stdio: 'pipe',
    env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' },
  })
try {
  assert(!dir.startsWith(resolve('.') + '\\'))
  const files = [...Object.keys(manifest.files), 'KIT-MANIFEST.json', 'package.json'].sort()
  const zip = resolve(name)
  const names = execFileSync('tar.exe', ['-tf', zip], { encoding: 'utf8' }).trim().split(/\r?\n/)
  assert.deepEqual(
    names
      .map((f) => f.replaceAll('\\', '/'))
      .filter((f) => !f.endsWith('/'))
      .sort(),
    files,
  )
  execFileSync('tar.exe', ['-xf', zip, '-C', dir])
  const contents = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  assert.deepEqual(
    contents
      .map((f) =>
        join(f.parentPath, f.name)
          .slice(dir.length + 1)
          .replaceAll('\\', '/'),
      )
      .sort(),
    files,
  )
  assert.deepEqual(local('KIT-MANIFEST.json'), manifest)
  assert.deepEqual(local('package.json'), spec)
  assert.deepEqual([manifest.reportVersion, manifest.combatVersion, manifest.movementVersion], [11, 2, 1])
  assert.deepEqual([manifest.format, manifest.api, manifest.rules], ['gale-cup/5', 'gale-plan/5', 'gale-m4/4'])
  for (const [f, digest] of Object.entries(manifest.files))
    assert.equal(sha(readFileSync(join(dir, f))), digest, f)
  const schedules = []
  for (const f of Object.keys(manifest.files)) {
    assert(!/^(classic\.js|mount-contact\.js|history\/|combat-lab\/|baseline-)/.test(f), f)
    if (!f.endsWith('.json') || Array.isArray(local(f).rules)) continue
    const { format, api, rules } = local(f)
    assert.deepEqual([format, api, rules], [manifest.format, manifest.api, manifest.rules], f)
    schedules.push(f)
  }
  assert.equal(schedules.length, 6)
  assert.throws(() => run('cup.js', 'run', resolve('history/schedules/mount-cup.json'), 'old.json'), /历史赛事/)
  assert.throws(() => run('--input-type=module', '-e',
    "import {restore} from './replay.js'; import {readFileSync} from 'node:fs'; restore(JSON.parse(readFileSync(process.argv[1])))",
    resolve('mounts-v24/replay-17.json')), /历史战报/)
  assert.throws(() => run('league.js', '--v24'), /仅支持战斗 V2/)
  const plans = files.filter((f) => f.endsWith('.json') && Array.isArray(local(f).rules))
  for (const [, body] of readFileSync(join(dir, 'STRATEGY.md'), 'utf8').matchAll(
    /```json\r?\n([\s\S]*?)\r?\n```/g,
  )) {
    const p = JSON.parse(body)
    if (!p.name || !p.rules) continue
    const f = 'doc-' + plans.length + '.json'
    writeFileSync(join(dir, f), body)
    plans.push(f)
  }
  const checked = run('cup.js', 'check', ...plans)
  for (const f of plans) {
    const meta = await inspectPlan(parsePlan(readFileSync(join(dir, f))))
    assert(checked.includes(meta.id), f)
  }
  const cfg = { ...read('cup-small.json'), entries: [read('example.json'), read('trend.json')] }
  run('cup.js', 'run', 'cup-small.json', 'tiny.json', 'example.json', 'trend.json')
  assert.deepEqual(local('tiny.json'), await tournament(cfg))
  run('cup.js', 'verify', 'tiny.json')
  run('cup.js', 'run', 'cup-v2.json', 'combat.json')
  assert.deepEqual(local('combat.json'), await tournament(read('cup-v2.json')))
  run('cup.js', 'replay', 'combat.json', '1', 'v2.json')
  assert.equal(local('v2.json').version, 11)
  assert.equal(local('v2.json').combatVersion, 2)
  const results = read('combat-checks/movement.json').runs
  for (const { name, side, hash } of results) {
    const b = make(name, side)
    const cut = { 'return-30': 100, merge: 400 }[name] ?? 40
    while (b.tick < cut) step(b)
    writeFileSync(join(dir, 'stop.json'), JSON.stringify(archive(b)))
    const digest = run(
      '--input-type=module',
      '-e',
      `
     import {readFileSync} from 'node:fs'
     import {createHash} from 'node:crypto'
     import {restore,archive} from './replay.js'
     import {finish} from './sim.js'
     const {b}=restore(JSON.parse(readFileSync('stop.json')))
     finish(b)
     console.log(createHash('sha256').update(JSON.stringify(archive(b))).digest('hex'))
   `,
    ).trim()
    assert.equal(digest, hash, name + '/' + side)
  }
  run('league.js', '17', 'example.json', 'trend.json', 'single.json')
  const { restore } = await import('./replay.js')
  assert.deepEqual(archive(restore(local('single.json')).b), local('single.json'))
  console.log(
    'PASS',
    spec.version,
    files.length,
    'files,',
    plans.length,
    'plans,', schedules.length, 'V2 schedules, old inputs rejected, paired cup, single match,',
    results.length,
    'continuations',
  )
  console.log('ZIP', sha(readFileSync(zip)), 'engine', manifest.engine)
} finally {
  if (dirname(dir) === tmpdir()) rmSync(dir, { recursive: true, force: true })
}
