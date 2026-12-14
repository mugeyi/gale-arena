import { read, dir, hash, build } from './build.mjs'
import { inspectPlan } from '../arena.js'
import { inputs } from './inputs.mjs'
import { sites } from '../m45-terrain-study/shape.mjs'
import { writeFileSync, readdirSync } from 'node:fs'
import os from 'node:os'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
export const manifestFile = dir + 'manifest.json'
export async function freeze() {
  const graphs = build()
  const rows = inputs()
  assert.equal(rows.length, 38)
  const plans = {}
  for (const row of rows)
    for (const p of row.plans) {
      const info = await inspectPlan(p)
      const bytes = JSON.stringify(p, null, 2) + '\n'
      if (!plans[p.name]) {
        plans[p.name] = { ...info, sha256: hash(bytes) }
        if (process.argv.includes('--seal')) writeFileSync(dir + p.name + '.json', bytes, { flag: 'wx' })
      } else assert.equal(info.id, plans[p.name].id)
    }
  const scripts = Object.fromEntries(
    readdirSync(dir)
      .filter((f) => (f.endsWith('.mjs') && !['review.mjs', 'check.mjs'].includes(f)) || f === 'protocol.md')
      .sort()
      .map((f) => [f, hash(read(dir + f))]),
  )
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const edge = browser.version()
  await browser.close()
  return {
    base: 'da7884fb18edce40f2626a4f820e9846884c4796',
    versions: ['24.0.0', 'gale-plan/5', 'gale-m4/3', 'movementVersion 1'],
    runtime: {
      node: process.version,
      v8: process.versions.v8,
      edge,
      cpu: os.cpus()[0].model,
      system: os.version(),
      arch: os.arch(),
      ram: os.totalmem(),
    },
    algorithm: 'ridge-4096-poly24-um10',
    C1: sites[0],
    graphs,
    scripts,
    plans,
    rows,
  }
}
if (import.meta.main) {
  const m = await freeze()
  if (process.argv.includes('--seal'))
    writeFileSync(manifestFile, JSON.stringify(m, null, 2) + '\n', { flag: 'wx' })
  else assert.equal(hash(m), hash(JSON.parse(read(manifestFile))))
  console.log(hash(m), m.runtime)
}
