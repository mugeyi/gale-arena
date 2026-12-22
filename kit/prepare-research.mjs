import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const [, , prior, event, out] = process.argv
if (!out) throw Error('node kit/prepare-research.mjs V27资料父目录 V30赛事目录 新输出目录')
const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url)))
const checked = (base, path, hash) => {
  const data = readFileSync(join(base, path))
  assert.equal(createHash('sha256').update(data).digest('hex'), hash, path)
  return data
}
mkdirSync(out)
function save(path, bytes) {
  const file = join(out, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, bytes, { flag: 'wx' })
}
for (const [f, hash] of Object.entries(read('public-v27.json'))) save(f, checked(prior, f, hash))
const inputs = read('v30-inputs.json')
const source = (f) => checked(event, f, inputs[f])
const authors = ['DeepSeek', 'Gemini', 'Grok', 'Muse', 'Codex']
authors.forEach((author, i) =>
  save('v30/plans/' + author + '.json', source('sealed/plan-' + (i + 1) + '.json')),
)

const table = source('TABLES.md').toString()
const seeds = table.match(/^\| 参赛方 \| (\d+) \| (\d+) \| (\d+) \|/m).slice(1)
assert.equal(new Set(seeds).size, 3)
for (const f of Object.keys(inputs).filter((f) => f.endsWith('.md'))) {
  let text = source(f)
    .toString()
    .replace(/\[([^\]]+)\]\(dev-[^)]+\)/g, '$1（原档）')
  seeds.forEach((seed, i) => {
    text = text.replaceAll(seed, 'S' + (i + 1))
  })
  save('v30/' + f, text)
}

// The pinned source is a flat CSV with no quoted fields. R follows the official CASES.md order.
const [header, ...rows] = source('matches.csv').toString().trim().split(/\r?\n/)
assert(header.startsWith('file,group,seed,field,slopes,p,o,side,pts,'))
const records = rows
  .map((line) => {
    const [file, group, seed, field, slopes, ...rest] = line.split(',')
    assert.equal(rest.length, 35)
    const s = seeds.indexOf(seed)
    assert(s >= 0 && +group >= 1 && +group <= 60)
    assert.equal(file, (slopes === 'true' ? 'slopes-' : 'flat-') + seed + '.json')
    const r = (2 * s + Number(slopes === 'true')) * 60 + Number(group) - 1
    return [r, group, 'S' + (s + 1), field, slopes, ...rest]
  })
  .sort((a, b) => a[0] - b[0] || a[7] - b[7])
assert.equal(records.length, 720)
records.forEach(([r, , , , , p, o, side], i) => {
  assert.equal(r, Math.floor(i / 2))
  assert.equal(Number(side), i % 2)
  assert.equal(records[i ^ 1][5], o)
  assert(authors.includes(p))
})
for (const author of authors) {
  const scores = records.filter((row) => row[5] === author).map((row) => Number(row[8]))
  const counts = [3, 1, 0].map((p) => scores.filter((score) => score === p).length)
  const points = scores.reduce((a, b) => a + b, 0)
  assert.equal(scores.length, 144)
  const line = table.split('\n').find((row) => row.startsWith('| ' + author + ' |'))
  assert(line.includes('| ' + counts.join('/') + ' | ' + points + ' |'), author)
}
save(
  'v30/matches.csv',
  [
    header.replace('file,group,seed,', 'R,group,draw,'),
    ...records.map((row) => row.join(',')),
  ].join('\n') + '\n',
)
