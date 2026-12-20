// From the repository root. Keep the experiment's kernel, phase map and clip selection untouched.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { snapshot } from '../../combat-lab/serve.mjs'
export const lab = '.work/combat-final-1797681934208'
export const raw = '.experiments/closing-motion-1797681984761/poses.json'
export const sha = (b) => createHash('sha256').update(b).digest('hex')
export const previous = '.work/short-grip-review-6f1bf2a'
const folder = process.env.GRIP_OUTPUT || 'short-grip-' + Date.now()
assert(/^short-grip-[\w.-]+$/.test(folder), 'GRIP_OUTPUT must be a short-grip-* folder name')
export const output = join('.work', folder)
assert.notEqual(join(output).toLowerCase(), join(previous).toLowerCase())
assert.notEqual(folder.toLowerCase(), 'short-grip-shield-6f1bf2a', 'Preserve the sword comparison baseline')
export const current = join(output, 'lab')
export const source = JSON.parse(readFileSync(join(lab, 'trial.json')))
export function lastReview() {
  const last = JSON.parse(readFileSync(join(previous, 'source.json')))
  assert.equal(last.build, '2cd5682a2a05c2c4363b873c2859729c88b799c0a8cea64a8541214928ad5997')
  assert.equal(sha(JSON.stringify(last.hashes)), last.build)
  for (const [path, hash] of Object.entries(last.hashes))
    assert.equal(sha(readFileSync(join(previous, 'lab', path))), hash, path)
  return last
}
export const changes = [
  'art.js',
  'company.js',
  'view-motion.js',
  'armour.js',
  'combat-lab/actors.js',
  'pike-grip.js',
  'pike-hands.js',
  'sword-shield.js',
  'bow-release.js',
  'lance-pose.js',
  'lance-keys.js',
]
export function stage() {
  const { manifest } = snapshot()
  assert.equal(manifest.engine, source.base.engine)
  const comparison = Object.keys(manifest.files).filter((k) => manifest.files[k] !== source.base.files[k])
  assert(
    comparison.every((k) => changes.includes(k)),
    'Review changes outside the comparison: ' + comparison,
  )
  const hashes = {}
  const save = (path, bytes) => {
    mkdirSync(join(current, path, '..'), { recursive: true })
    hashes[path] = sha(bytes)
    writeFileSync(join(current, path), bytes)
  }
  for (const [path, h] of Object.entries(source.files)) {
    const bytes = readFileSync(join(lab, path))
    assert.equal(sha(bytes), h, path)
    save(path, bytes)
  }
  for (const path of changes) {
    let bytes = readFileSync(path)
    if (path === 'art.js') {
      const expr = 'dy = ground(a.x, a.z) + 1 - h'
      assert.equal(bytes.toString().split(expr).length, 2)
      bytes = bytes.toString().replace(expr, 'dy = (a.flight?.end[1] ?? (ground(a.x, a.z) + 1)) - h')
    }
    save(path, bytes)
  }
  const identity = {
    node: process.version,
    engine: source.base.engine,
    sealed: source.build,
    original: source.base.build,
    game: manifest.build,
    head: manifest.head,
    three: manifest.three,
    gameFiles: Object.fromEntries(changes.map((k) => [k, manifest.files[k]])),
    glb: hashes['human-motion/arsenal/arsenal.glb'],
    build: sha(JSON.stringify(hashes)),
    hashes,
  }
  assert.equal(sha(readFileSync('human-motion/arsenal/arsenal.glb')), identity.glb)
  writeFileSync(join(output, 'source.json'), JSON.stringify(identity, null, 2))
  return identity
}
if (import.meta.main) console.log(stage().build)
