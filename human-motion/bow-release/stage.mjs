// Review the final I ruleset in isolation, using the previous sword and shield rig on the left.
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { snapshot } from '../../combat-lab/serve.mjs'

export const sha = (data) => createHash('sha256').update(data).digest('hex')
const last = '.work/sword-shield-6f1bf2a'
export const previous = join(last, 'lab')
export const prior = JSON.parse(readFileSync(join(last, 'source.json')))
export const files = Object.keys(prior.hashes)
const folder = process.env.BOW_OUTPUT || 'bow-release-' + Date.now()
assert(/^bow-release-[a-zA-Z0-9_-]+$/.test(folder))
export const output = join('.work', folder)
export const current = join(output, 'lab')
export const before = join(output, 'before')
export const changes = ['company.js', 'art.js', 'bow-release.js', 'view-motion.js', 'pike-grip.js', 'sword-shield.js', 'lance-pose.js', 'lance-keys.js']
export function stage() {
  const { manifest: m, store } = snapshot()
  assert.equal(prior.build, '0d9d629d6d203be58433cb3533b88f7463d7c6a1fc8b568d790521dbeee54370')
  assert.equal(sha(JSON.stringify(prior.hashes)), prior.build)
  assert.equal(m.engine, prior.engine)
  assert.equal(sha(JSON.stringify(prior.gameFiles)), prior.game)
  if (existsSync(join(output, 'film.json'))) throw Error('Choose a fresh BOW_OUTPUT for this review')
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
  // Restore the unmodified game as well. A rear shot is withheld under
  // rules I, so only the unpatched game can show that release.
  for (const f of [
    ...Object.keys(prior.gameFiles),
    'combat-lab/files.mjs',
    'combat-lab/hook.mjs',
    'node_modules/three/package.json',
  ]) {
    let bytes =
      changes.includes(f) || !prior.gameFiles[f] ? readFileSync(join(previous, f)) : store.get('/' + f)
    if (f === 'art.js')
      bytes = Buffer.from(
        bytes
          .toString()
          .replace('dy = (a.flight?.end[1] ?? (ground(a.x, a.z) + 1)) - h', 'dy = ground(a.x, a.z) + 1 - h'),
      )
    assert.equal(sha(bytes), prior.gameFiles[f] ?? prior.hashes[f], f)
    mkdirSync(join(before, f, '..'), { recursive: true })
    writeFileSync(join(before, f), bytes)
  }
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
