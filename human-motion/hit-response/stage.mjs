// Review the final I ruleset in isolation, using the previous bow release rig on the left.
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { snapshot } from '../../combat-lab/serve.mjs'

export const sha = (data) => createHash('sha256').update(data).digest('hex')
const last = '.work/bow-release-6f1bf2a'
export const previous = join(last, 'lab')
export const prior = JSON.parse(readFileSync(join(last, 'source.json')))
export const files = Object.keys(prior.hashes)
const folder = process.env.HIT_OUTPUT || 'hit-response-' + Date.now()
assert(/^hit-response-[a-zA-Z0-9_-]+$/.test(folder))
export const output = join('.work', folder)
export const current = join(output, 'lab')
export const changes = ['company.js', 'art.js', 'pike-grip.js', 'view-motion.js', 'sword-shield.js', 'lance-pose.js', 'lance-keys.js', 'bow-release.js']
export function stage() {
  const { manifest: m, store } = snapshot()
  assert.equal(prior.build, '0fb5a93b3bfd738df69821a4d05b9283d1e64299ccd8aba432b2f67a6b5b2510')
  assert.equal(sha(JSON.stringify(prior.hashes)), prior.build)
  assert.equal(m.engine, prior.engine)
  assert.equal(sha(JSON.stringify(prior.gameFiles)), prior.game)
  if (existsSync(join(output, 'film.json'))) throw Error('Choose a fresh HIT_OUTPUT for this review')
  const hashes = {}
  for (const f of new Set([...files, ...changes])) {
    let bytes
    if (prior.hashes[f]) {
      bytes = readFileSync(join(previous, f))
      assert.equal(sha(bytes), prior.hashes[f], f)
    }
    if (changes.includes(f)) {
      bytes = store.get('/' + f)
      if (!bytes && !prior.hashes[f]) continue
      if (f === 'art.js') {
        // Keep the experimental arrow-height adapter on both sides.
        const line = 'dy = ground(a.x, a.z) + 1 - h'
        assert.equal(bytes.toString().split(line).length, 2)
        bytes = Buffer.from(
          bytes.toString().replace(line, 'dy = (a.flight?.end[1] ?? (ground(a.x, a.z) + 1)) - h'),
        )
      }
    }
    mkdirSync(join(current, f, '..'), { recursive: true })
    writeFileSync(join(current, f), bytes)
    hashes[f] = sha(bytes)
  }
  assert.equal(m.files['human-motion/arsenal/arsenal.glb'], prior.glb)
  const source = {
    node: process.version,
    three: m.three,
    head: m.head,
    engine: m.engine,
    game: m.build,
    previousGame: prior.game,
    previous: prior.build,
    glb: prior.glb,
    build: sha(JSON.stringify(hashes)),
    gameFiles: m.files,
    hashes,
  }
  writeFileSync(join(output, 'source.json'), JSON.stringify(source, null, 2))
  return source
}
if (import.meta.main) console.log(stage().build, output)
