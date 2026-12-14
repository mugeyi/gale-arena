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

const dir = mkdtempSync(join(tmpdir(), 'Gale-M42-'))
const read = (f) => JSON.parse(readFileSync(f))
const local = (f) => read(join(dir, f))
const run = (...args) =>
  execFileSync(process.execPath, args, {
    cwd: dir,
    windowsHide: true,
    encoding: 'utf8',
    env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' },
  })
try {
  assert(!dir.startsWith(resolve('.') + '\\'))
  const files = [...Object.keys(manifest.files), 'KIT-MANIFEST.json', 'package.json'].sort()
  const zip = resolve(name)
  const names = execFileSync('tar.exe', ['-tf', zip], { encoding: 'utf8' }).trim().split(/\r?\n/)
  assert.deepEqual(names.sort(), files)
  execFileSync('tar.exe', ['-xf', zip, '-C', dir])
  assert.deepEqual(readdirSync(dir).sort(), files)
  assert.deepEqual(local('KIT-MANIFEST.json'), manifest)
  assert.deepEqual(local('package.json'), spec)
  assert.equal(manifest.movementVersion, 1)
  for (const [f, digest] of Object.entries(manifest.files))
    assert.equal(sha(readFileSync(join(dir, f))), digest, f)
  for (const f of Object.keys(read('mounts-v24/kit-check.json').files)) assert(manifest.files[f], f)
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
  const results = read('resume-results.json').runs
  for (const { name, side, baseline } of results) {
    const b = make(name, side)
    const cut = { 'return-30': 100, merge: 390 }[name] ?? 40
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
    assert.equal(digest, baseline.archive, name + '/' + side)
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
    'plans, paired cup, single match,',
    results.length,
    'continuations',
  )
  console.log('ZIP', sha(readFileSync(zip)), 'engine', manifest.engine)
} finally {
  if (dirname(dir) === tmpdir()) rmSync(dir, { recursive: true, force: true })
}
