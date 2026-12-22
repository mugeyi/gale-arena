import { readFileSync, mkdirSync, copyFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { sources } from './source-inputs.js'
import {
  extendedReportVersion,
  tacticalReportVersion,
  plannerReportVersion,
  coordinationReportVersion,
  expandedReportVersion,
  feedbackReportVersion,
} from './combat-v2/version.js'
import { currentCup } from './arena.js'
import { startBattle } from './sim.js'
import { archive } from './replay.js'

export const name = 'Gale-Strategy-Kit-v33-CombatV2-r1.zip'
export const spec = {
  name: 'gale-strategy-kit',
  private: true,
  type: 'module',
  version: '33.0.0+combat.2.1',
  engines: { node: '>=24.2.0' },
}
const docs = [
  'STRATEGY.md',
  'ARENA.md',
  'KIT.md',
  'AUTHORING.md',
  'V28.md',
  'V29.md',
  'V30.md',
  'V31.md',
  'V32.md',
  'V33.md',
]
const files = new Set([
  ...docs,
  'strategy/feedback.source.json',
  'strategy/intercept.source.json',
  'strategy/flank.source.json',
  'strategy/relief.source.json',
  'strategy/search.source.json',
  'strategy/coordination.source.json',
  'strategy/sentinel.source.json',
  ...['relays', 'fixed', 'stranded', 'advance', 'spread', 'concentrate'].map(
    (name) => 'strategy/' + name + '.json',
  ),
  ...Object.keys(sources(['strategy.js'])),
  'cup-v2.json',
  'cup-v2-small.json',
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
const demo = archive(startBattle())
export const manifest = {
  name,
  version: spec.version,
  ...currentCup,
  reportVersion: demo.version,
  extendedReportVersion,
  tacticalReportVersion,
  plannerReportVersion,
  coordinationReportVersion,
  expandedReportVersion,
  feedbackReportVersion,
  movementVersion: demo.movementVersion,
  combatVersion: demo.combatVersion,
  engine: sha(JSON.stringify(engine)),
  files: {
    ...engine,
    ...Object.fromEntries([...files].sort().map((f) => [f, sha(readFileSync(f))])),
  },
}
if (import.meta.main) {
  const folder = process.argv[2]
  for (const f of Object.keys(manifest.files)) {
    const dest = join(folder, f)
    mkdirSync(dirname(dest), { recursive: true })
    copyFileSync(f, dest)
  }
  for (const [filename, data] of [
    ['package.json', spec],
    ['KIT-MANIFEST.json', manifest],
  ])
    writeFileSync(join(folder, filename), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
  console.log(name)
}
