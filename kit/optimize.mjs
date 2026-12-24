// Standalone example. Run from a V37 kit root with a NEW results directory.
// Vary one time threshold. Do not tune against the second panel.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'

const [, , destination, previous] = process.argv
if (!destination) throw Error('node optimize.mjs 新目录 [旧练习目录]')
const dir = resolve(destination)
const root = resolve('examples/intercept.source.json')
const read = (path) => JSON.parse(readFileSync(path))
const save = (file, obj) =>
  writeFileSync(join(dir, file), JSON.stringify(obj, null, 2) + '\n', { flag: 'wx' })
const cli = (...argv) =>
  JSON.parse(
    execFileSync(process.execPath, ['strategy.js', ...argv], {
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 32000000,
      env: { ...process.env, GALE_SEED_DIR: join(dir, 'seeds') },
    }),
  )
const settings = { fields: ['standard', 'mounted'], terrain: ['flat', 'slopes'] }
const run = (phase, variants, opponents, seed) => {
  const manifest = phase + '.json'
  save(manifest, { ...settings, candidates: variants, opponents, seeds: [seed], purpose: phase })
  const lab = join(dir, phase)
  const result = cli(
    'compare',
    join(dir, manifest),
    lab,
    '--jobs',
    '4',
    ...(phase === 'practice' && previous ? ['--reuse', previous] : []),
  )
  assert(result.complete)
  const report = cli('report', lab)
  const scores = report.candidates.map(({ name, points, win, draw, loss, parts, id }, i) => ({
    i,
    name,
    id,
    points,
    win,
    draw,
    loss,
    worstField: Math.min(...Object.values(parts.field).map((v) => v.points)),
  }))
  return {
    scores,
    computed: result.computed,
    imported: result.imported,
    changes: report.comparisons.map(({ improved, regressed, unchanged, pairedDelta }) => ({
      improved,
      regressed,
      unchanged,
      pairedDelta,
    })),
  }
}
const original = read(root)
mkdirSync(dir)
const variants = [root]
for (const seconds of [8, 22]) {
  const copy = structuredClone(original)
  copy.name += '-' + seconds
  const line = copy.planner.unit.findIndex((s) => s.includes('time >= 15'))
  assert(line >= 0)
  copy.planner.unit[line] = copy.planner.unit[line].replace('time >= 15', 'time >= ' + seconds)
  const file = 'variant-' + seconds + '.json'
  save(file, copy)
  variants.push(join(dir, file))
}
// Select a challenger using only the practice scores. The original always
// remains the control. Equal points prefer higher floor then earlier order.
const practice = run('practice', variants, [0, 1], 17)
const pick = practice.scores
  .slice(1)
  .sort((a, b) => b.points - a.points || b.worstField - a.worstField || a.i - b.i)[0]
const build = cli('build', variants[pick.i], join(dir, 'challenger.json'))
assert.equal(build.info.id, pick.id)
save('frozen.json', { practice, pick })
const holdout = run('holdout', [root, join(dir, 'challenger.json')], [2, 3], 104729)
assert.equal(holdout.scores[1].id, pick.id)
const seeds = cli('seeds', join(dir, 'seeds')).seeds
const result = { environment: cli('doctor'), practice, pick, holdout, seeds }
save('result.json', result)
console.log(JSON.stringify(result, null, 2))
