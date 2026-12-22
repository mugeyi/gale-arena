import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { environment, sha } from '../strategy/session.js'
import { manifest, name } from '../kit-manifest.mjs'

const e = JSON.parse(readFileSync(new URL('./evidence.json', import.meta.url)))
const current = environment()
assert.equal(e.root.version, current.version)
assert.deepEqual(e.root.protocol, current.protocol)
assert.equal(e.root.engine, current.engine)
assert.equal(e.root.tools, current.tools)
assert.equal(e.kit.tools, current.tools)
assert.equal(e.kit.version, manifest.version)
assert.equal(e.kit.engine, manifest.engine)
assert.equal(e.cross.before.engine, manifest.engine)
assert.equal(e.kit.manifest, sha(JSON.stringify(manifest, null, 2) + '\n'))
if (process.argv.includes('--local')) assert.equal(e.zip, sha(readFileSync(name)))
console.log('PASS v31 release identity', current.engine)
