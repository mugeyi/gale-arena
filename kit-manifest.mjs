import { readFileSync, copyFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { sources } from './source-inputs.js'
import { api, format, rules } from './arena.js'
import { init } from './sim.js'
import { archive } from './replay.js'

export const name = 'Gale-Strategy-Kit-v24-M42-r1.zip'
export const spec = {
  name: 'gale-strategy-kit',
  private: true,
  type: 'module',
  version: '24.0.0+m42.1',
  engines: { node: '>=24.2.0' },
}
const docs = ['STRATEGY.md', 'ARENA.md', 'KIT.md']
const files = new Set([
  ...docs,
  'cup-small.json',
  'cup-demo.json',
  'example.json',
  'mount-cup.json',
  'bow-cup.json',
])
for (const doc of docs) {
  for (const [, file] of readFileSync(doc, 'utf8').matchAll(/\]\(([\w-]+\.json)\)/g))
    files.add(file)
}
export const sha = (data) => createHash('sha256').update(data).digest('hex')
const engine = sources(['cup.js', 'league.js', 'sim.js'])
const demo = archive(init())
export const manifest = {
  name,
  version: spec.version,
  api,
  format,
  rules,
  reportVersion: demo.version,
  movementVersion: demo.movementVersion,
  engine: sha(JSON.stringify(engine)),
  files: {
    ...engine,
    ...Object.fromEntries([...files].sort().map((f) => [f, sha(readFileSync(f))])),
  },
}
if (import.meta.main) {
  const folder = process.argv[2]
  for (const f of Object.keys(manifest.files)) copyFileSync(f, join(folder, f))
  for (const [filename, data] of [
    ['package.json', spec],
    ['KIT-MANIFEST.json', manifest],
  ])
    writeFileSync(join(folder, filename), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
  console.log(name)
}
