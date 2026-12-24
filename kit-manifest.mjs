import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { sources } from './source-inputs.js'
import * as versions from './combat-v2/version.js'
import { currentCup } from './arena.js'
import { startBattle } from './sim.js'
import { archive } from './replay.js'
import { guide, tools } from './kit/guides.mjs'

export const name = 'Gale-Strategy-Kit-v36-CombatV2-r1.zip'
export const spec = {
  name: 'gale-strategy-kit',
  private: true,
  type: 'module',
  version: '36.0.0+combat.2.1',
  engines: { node: '>=24.2.0' },
}
export const sha = (data) => createHash('sha256').update(data).digest('hex')
const json = (data) => JSON.stringify(data, null, 2) + '\n'
const hashes = (files) =>
  Object.fromEntries(
    Object.keys(files)
      .sort()
      .map((f) => [f, sha(files[f])]),
  )
const engine = sources(['cup.js', 'league.js', 'sim.js'])
const runtime = { 'strategy.js': readFileSync('kit/entry.js'), 'package.json': json(spec) }
for (const f of Object.keys({ ...engine, ...sources(['strategy.js']) }))
  runtime['engine/' + f] = readFileSync(f)

const resources = {
  'README.md': readFileSync('KIT.md', 'utf8').replaceAll('](kit/tools.md)', '](TOOLS.md)'),
  'STRATEGY.md': guide,
  'TOOLS.md': tools,
  'examples/basic.json': readFileSync('example.json'),
  'examples/benchmark.json': readFileSync('cup-v2-small.json'),
  'examples/compare.json': readFileSync('kit/compare.json'),
}
for (const key of ['flank', 'relief', 'search', 'feedback', 'coordination', 'intercept', 'first'])
  resources['examples/' + key + '.source.json'] = readFileSync('strategy/' + key + '.source.json')

const demo = archive(startBattle())
export const manifest = {
  name,
  version: spec.version,
  ...currentCup,
  reportVersion: demo.version,
  extendedReportVersion: versions.extendedReportVersion,
  tacticalReportVersion: versions.tacticalReportVersion,
  plannerReportVersion: versions.plannerReportVersion,
  coordinationReportVersion: versions.coordinationReportVersion,
  expandedReportVersion: versions.expandedReportVersion,
  feedbackReportVersion: versions.feedbackReportVersion,
  movementVersion: demo.movementVersion,
  combatVersion: demo.combatVersion,
  engine: sha(JSON.stringify(engine)),
  files: hashes(runtime),
  resources: hashes(resources),
}

export const researchName = name.replace('CombatV2-r1', 'research-r1')
export const researchPins = () => ({
  ...JSON.parse(readFileSync('kit/public-v27.json')),
  ...JSON.parse(readFileSync('kit/public-v30.json')),
})

export function bundle(kind = 'core', archiveDir) {
  if (kind === 'core')
    return { name, files: { ...runtime, ...resources, 'KIT-MANIFEST.json': json(manifest) } }
  const files = {}
  if (kind === 'arena') {
    for (const f of ['cup-demo', 'cup-v2', 'mount-cup', 'bow-cup', 'mount-plan', 'bow-plan'])
      files['arena/' + f + '.json'] = readFileSync(f + '.json')
    files['arena/README.md'] = readFileSync('kit/arena.md')
    files['arena/batch.mjs'] = readFileSync('kit/batch.mjs')
  } else if (kind === 'research') {
    files['research/compare-23.json'] = readFileSync('kit/compare-23.json')
    files['research/v30/REPORT.md'] = readFileSync('kit/v30-report.md')
    files['research/README.md'] = readFileSync('kit/research.md')
    for (const [, f] of readFileSync('STRATEGY.md', 'utf8').matchAll(/\]\(([\w-]+\.json)\)/g))
      files['research/' + f] = readFileSync(f)
    for (const key of [
      'sentinel.source',
      'relays',
      'fixed',
      'stranded',
      'advance',
      'spread',
      'concentrate',
    ])
      files['research/' + key + '.json'] = readFileSync('strategy/' + key + '.json')
    // Only published challenge inputs pinned in the repository. Never scan organizer data.
    for (const [f, digest] of Object.entries(researchPins())) {
      const bytes = readFileSync(join(archiveDir, f))
      if (sha(bytes) !== digest) throw Error('公开资料与原交付不一致 ' + f)
      files['research/' + f] = bytes
    }
  } else throw Error('Unknown bundle ' + kind)
  files[kind + '/SHA256.json'] = json(hashes(files))
  return { name: kind === 'research' ? researchName : name.replace('CombatV2', kind), files }
}

if (import.meta.main) {
  const [, , folder, kind, archiveDir] = process.argv
  const pack = bundle(kind, archiveDir)
  for (const [f, bytes] of Object.entries(pack.files)) {
    const dest = join(folder, f)
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, bytes, { flag: 'wx' })
  }
  console.log(pack.name)
}
