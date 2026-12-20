// Run the unchanged historical check in a private directory, then repeat
// with a fifth opponent to increase shot count. Keep all original limits.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { output, sha } from './stage.mjs'
const file = 'bow-look.js'
const src = readFileSync(file, 'utf8')
const fields = 'const fields = [0, 1, 2, 11]'
assert.equal(src.split(fields).length, 2)
const dir = join(output, 'aim')
mkdirSync(join(dir, 'bows-v23'), { recursive: true })
const root = relative(resolve(dir), process.cwd()).replaceAll('\\', '/')
const extended = src
  .replaceAll("from './", "from '" + root + '/')
  .replace(fields, 'const fields = [0, 1, 2, 11, 3]')
  .replace("'bows-v23/look.json'", "'extended.json'")
writeFileSync(join(dir, 'extended.mjs'), extended)
const results = { node: process.version, source: sha(src), expanded: sha(extended) }
for (const [key, script] of [
  ['original', resolve(file)],
  ['extended', 'extended.mjs'],
]) {
  const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' })
  if (r.error) throw r.error
  writeFileSync(join(dir, key + '.log'), r.stdout + '\n' + r.stderr)
  results[key] = r.status
  console.log(key, r.status, r.stdout.slice(-750))
}
writeFileSync(join(dir, 'runs.json'), JSON.stringify(results, null, 2))
if (results.extended) process.exitCode = 1
else if (results.original) process.exitCode = results.original
