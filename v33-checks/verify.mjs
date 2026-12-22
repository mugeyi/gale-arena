import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { environment, sha } from '../strategy/session.js'
import { name, manifest } from '../kit-manifest.mjs'
const { root, env, zip, practice } = JSON.parse(
  readFileSync(new URL('./evidence.json', import.meta.url)),
)
const actual = environment()
for (const k of ['protocol', 'tools', 'engine']) {
  assert.deepEqual(root[k], actual[k])
  assert.deepEqual(root[k], env[k])
}
assert.equal(root.version, actual.version)
assert.equal(env.version, manifest.version)
assert.equal(env.manifest, sha(JSON.stringify(manifest, null, 2) + '\n'))
assert.equal(practice.script, sha(readFileSync('external-v33/evaluate.mjs')))
if (process.argv.includes('--local')) assert.equal(zip, sha(readFileSync(name)))
console.log('PASS V33 release identity', env.manifest)
