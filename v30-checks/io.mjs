// Exercise byte limits with real CLI parsing and a pre-existing public cup.
// Pass the directory produced by test:v30 -- --kit containing practice/flat-17.json.
import assert from 'node:assert/strict'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { manifest } from '../kit-manifest.mjs'
import { folder, record, read, sha } from './lab.mjs'

const parent = resolve(process.argv[2]),
  cwd = join(parent, 'package')
const dir = folder('io')
console.log(dir)
const file = (f) => resolve(dir, f)
const run = (...args) =>
  spawnSync(process.execPath, ['strategy.js', ...args], {
    cwd,
    windowsHide: true,
    encoding: 'utf8',
  })
const env = JSON.parse(run('doctor').stdout)
assert.equal(env.engine, manifest.engine)
const results = { env }
for (const [kind, size, input] of [
  ['source', 4 * 1024 * 1024, 'route.source.json'],
  ['plan', 2 * 1024 * 1024, 'route.json'],
  ['cup', 64 * 1024 * 1024, 'practice/flat-17.json'],
]) {
  const original = join(parent, input)
  const bytes = readFileSync(original)
  const path = file(kind + '.json')
  writeFileSync(path, Buffer.concat([bytes, Buffer.alloc(size - bytes.length, 32)]), { flag: 'wx' })
  const cli = () =>
    kind === 'source'
      ? run('build', path, file('built.json'))
      : kind === 'plan'
        ? run('check', path)
        : run('review', path, '1', 'a:0', '--summary')
  const pass = cli()
  assert.equal(pass.status, 0, pass.stdout + pass.stderr)
  const out = JSON.parse(pass.stdout)
  if (kind === 'cup') assert.deepEqual(out.hashes, read(original).rows[0].hashes[0])
  else assert.equal((out.info ?? out).id, read(join(parent, 'results.json')).samples[0].info.id)
  appendFileSync(path, ' ')
  const fail = cli()
  assert.equal(fail.status, 1)
  assert.match(fail.stdout + fail.stderr, new RegExp(size / 1048576 + ' MiB'))
  results[kind] = { accepted: size, refused: size + 1, input: sha(bytes) }
  console.log(kind, size, size + 1)
}
record(join(dir, 'results.json'), results)
