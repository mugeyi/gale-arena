import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { environment, sha } from '../strategy/session.js'
import { manifest, name } from '../kit-manifest.mjs'
const evidence = JSON.parse(readFileSync(new URL('./evidence.json', import.meta.url)))
const { root, env, zip, performance } = evidence
const now = environment()
for (const key of ['engine', 'tools', 'protocol']) {
  assert.deepEqual(now[key], root[key])
  assert.deepEqual(now[key], env[key])
}
assert.equal(root.version, now.version)
assert.equal(env.version, manifest.version)
assert.equal(env.engine, manifest.engine)
assert.equal(env.manifest, sha(JSON.stringify(manifest, null, 2) + '\n'))
assert.deepEqual(performance.now, root)
assert.equal(performance.previous.state, performance.normal.state)
if (process.argv.includes('--local')) assert.equal(sha(readFileSync(name)), zip)
console.log('PASS v32 release identity', now.engine)
