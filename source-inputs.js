// Node-only, shared by the distribution and experiment checkpoints.
// Follow local ES module edges without evaluating a CLI or starting a worker.
// Computed imports (league and bow-study) must supply their roots explicitly.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { posix } from 'node:path'

export function sources(entries, root = new URL('./', import.meta.url)) {
  const found = new Map()
  function visit(file) {
    if (found.has(file)) return
    if (!/^(?:[\w-]+\/)*[\w-]+\.m?js$/.test(file)) throw Error('Invalid module path: ' + file)
    const bytes = readFileSync(new URL(file, root))
    found.set(file, createHash('sha256').update(bytes).digest('hex'))
    for (const [, spec] of bytes
      .toString()
      .matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)['"](\.[^'"]+\.m?js)['"]/g)) {
      visit(posix.join(posix.dirname(file), spec))
    }
  }
  entries.forEach(visit)
  return Object.fromEntries([...found].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
}

export function studyInputs(entry, extra = [], root) {
  // replay.js also contains the movement version. Include it for pure simulation runs.
  return sources([entry, 'replay.js', ...extra], root)
}

export function studyKey(inputs, ...context) {
  return createHash('sha256')
    .update(JSON.stringify([process.version, context, inputs]))
    .digest('hex')
}

export function leagueKey(target, source = '', root) {
  return studyKey(studyInputs('league.js', [source + 'sim.js', source + 'orders.js'], root), target)
}
