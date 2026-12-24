// Local copies of the published V34 and V35 kits. No private inputs.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { entry, environment } from '../strategy/session.js'
const root = mkdtempSync(resolve('.work/v36-sources-'))
const results = []
for (const [i, folder] of process.argv.slice(2).entries()) {
  const kit = resolve(folder)
  const session = await import(pathToFileURL(join(kit, 'engine/strategy/session.js')))
  const env = session.environment(true)
  assert.equal(parseInt(env.version), 34 + i)
  const rows = []
  for (const name of ['coordination', 'feedback', 'flank', 'intercept', 'relief', 'search']) {
    const file = join(kit, 'examples', name + '.source.json')
    const bytes = readFileSync(file)
    const original = await session.entry('file', bytes)
    const current = await entry('file', bytes)
    assert.deepEqual(current.meta, original.meta)
    assert.deepEqual(current.compiled, original.compiled)
    rows.push({
      name,
      id: current.meta.id,
      cost: current.meta.cost,
      compiled: current.meta.compiled,
    })
  }
  results.push({ env, rows })
}
assert.equal(results.length, 2)
writeFileSync(
  join(root, 'sources.json'),
  JSON.stringify({ env: environment(), results }, null, 2) + '\n',
)
console.log('PASS', root)
