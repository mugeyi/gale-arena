import { existsSync as hasSeal } from 'node:fs'
if (!hasSeal('.sealed-v24')) throw Error('Historical audit: node audit-run.mjs kit')
// Exercise only the files in a real extraction of the distribution.
import { readFileSync, writeFileSync, readdirSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const dir = resolve(process.argv[2] ?? 'mounts-v24/kit')
const temp = mkdtempSync('mounts-v24/kit-run-')
const hex = (b) => createHash('sha256').update(b).digest('hex')
const spec = JSON.parse(readFileSync(join(dir, 'package.json')))
assert.equal(spec.version, '24.0.0')
assert(!spec.dependencies)
const files = {}
for (const entry of readdirSync(dir, { withFileTypes: true })) {
  const f = entry.name
  if (!entry.isFile() || f === 'package.json') continue
  const data = readFileSync(join(dir, f))
  assert.equal(hex(data), hex(readFileSync(f)), f)
  files[f] = hex(data)
  if (f.endsWith('.js')) {
    for (const [, path] of data.toString().matchAll(/(?:from\s*|import\s*\(\s*)['"]([^'"]+)['"]/g)) {
      assert(
        path.startsWith('./') || path.startsWith('node:') || path.startsWith('baseline-'),
        f + ' dependency: ' + path,
      )
    }
  }
}
const md = readFileSync(join(dir, 'STRATEGY.md'), 'utf8')
const names = [],
  plans = []
for (const [, body] of md.matchAll(/```json\n([\s\S]*?)\n```/g)) {
  const example = JSON.parse(body)
  if (!example.rules || !example.name) continue
  const path = resolve(temp, 'example-' + plans.length + '.json')
  writeFileSync(path, body)
  names.push(example.name)
  plans.push(path)
}
assert(names.includes('步行护卫'))
const cli = (script, ...args) => {
  const out = execFileSync(process.execPath, [script, ...args], {
    cwd: dir,
    windowsHide: true,
    encoding: 'utf8',
  })
  console.log(out.slice(-360))
  return out
}
cli('cup.js', 'check', 'mount-plan.json', 'bow-plan.json', 'ride-plan.json', 'wheel-plan.json', ...plans)
const cup = resolve(temp, 'kit-cup.json')
const rep = resolve(temp, 'kit-replay.json')
const mine = resolve(temp, 'kit-guard.json')
cli('cup.js', 'run', 'mount-cup.json', cup, 'mount-plan.json')
cli('cup.js', 'verify', cup)
cli('cup.js', 'replay', cup, '1', rep, '--swap')
for (const [path, src] of [
  [cup, 'sample'],
  [rep, 'sample-game'],
])
  assert.deepEqual(
    JSON.parse(readFileSync(path)),
    JSON.parse(readFileSync('mounts-v24/' + src + '.json')),
  )
cli('league.js', '17', plans[names.indexOf('步行护卫')], '1', mine)
const archive = JSON.parse(readFileSync(mine))
assert.equal(archive.version, 10)
assert.equal(archive.units.length, 100)
assert.equal(archive.mounts.length, 28)
const record = {
  node: process.version,
  kit: hex(readFileSync('Gale-Strategy-Kit.zip')),
  files,
  names,
  results: [cup, rep, mine].map((p) => hex(readFileSync(p))),
  sample: archive.result,
}
const expected = JSON.parse(readFileSync('mounts-v24/kit-check.json'))
assert.deepEqual(record, { ...expected, node: process.version })
console.log(
  'PASS',
  Object.keys(files).length,
  'independent files',
  names.length,
  'complete strategies, paired reports, replay and example match',
)
