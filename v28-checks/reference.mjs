// Generate controls only from the published v27 r1 ZIP. No current simulation imports.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const sha = (data) => createHash('sha256').update(data).digest('hex')
const zip = 'external-v27/Gale-Strategy-Kit-v27-CombatV2-r1.zip'
const digest = sha(readFileSync(zip))
assert.equal(digest, '085812ce7f22d8e29d898e0628d17648fb5ddc20a302ed06fa9e8b284d7684fe')
const dir = resolve(process.argv[2])
mkdirSync(dir)
execFileSync('tar.exe', ['-xf', zip, '-C', dir])
const manifest = JSON.parse(readFileSync(join(dir, 'KIT-MANIFEST.json')))
for (const [f, d] of Object.entries(manifest.files))
  assert.equal(sha(readFileSync(join(dir, f))), d, f)
const { currentCup, tournament, builtin } = await import(pathToFileURL(join(dir, 'arena.js')).href)
const plan = (name) => JSON.parse(readFileSync('strategy/' + name + '.json'))
const result = {
  zip: digest,
  engine: manifest.engine,
  node: process.version,
  platform: process.platform,
  arch: process.arch,
  cases: [],
}
async function record(name, foe, fields, seeds, slopes = false) {
  const opponent = typeof foe === 'number' ? builtin[foe] : plan(foe)
  const { players, rows } = await tournament({
    ...currentCup,
    entries: [plan(name), opponent],
    fields,
    seeds,
    slopes,
  })
  for (const row of rows) {
    const { field, seed, winner, tick, reason, hashes } = row
    result.cases.push({
      name,
      foe,
      ids: players.map((x) => x.id),
      field,
      seed,
      slopes,
      winner,
      tick,
      reason,
      hashes,
      row: sha(JSON.stringify(row)),
    })
  }
  console.log(name, foe, rows.length)
}
for (const foe of [0, 1]) await record('relays', foe, ['standard', 'line', 'mixed'], [17, 19])
for (const name of ['stranded', 'spread', 'concentrate', 'fixed', 'relays'])
  await record(name, 'advance', ['standard'], [17])
await record('spread', 'advance', ['bows'], [23], true)
writeFileSync(process.argv[3], JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
