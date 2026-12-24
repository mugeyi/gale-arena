// Run alone on the same host. Each process loads the same modules and runs
// four real pairs. This measures controller overhead, not combat throughput at scale.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { digest } from '../strategy/session.js'
const [, , base, mode, path] = process.argv
const kit = resolve(base)
if (mode) {
  const load = (f) => import(pathToFileURL(join(kit, 'engine', 'strategy', f + '.js')).href)
  const { compare } = await load('compare'),
    { evaluate } = await load('evaluate')
  process.chdir(kit)
  const specs = {
    candidates: ['examples/basic.json', 'examples/intercept.source.json'].map((f) => join(kit, f)),
    opponents: [0, 1],
    fields: ['standard'],
    terrain: ['flat'],
    seeds: [17],
  }
  const opts = { jobs: '2' }
  writeFileSync(path + '.json', JSON.stringify(specs))
  const start = performance.now()
  const results = []
  if (mode === 'compare') {
    const x = await compare(path + '.json', path, opts)
    assert(x.complete && x.computed === 4)
    results.push(join(path, 'batch-1'), join(path, 'batch-2'))
  } else {
    for (const [i, p] of specs.candidates.entries()) {
      const folder = path + '-' + i
      const x = await evaluate(p, folder, { jobs: '2', against: ['0,1'] })
      assert(x.complete && x.computed.length === 2)
      results.push(folder)
    }
  }
  const ms = performance.now() - start
  let bytes = 0
  const rows = results.map((dir) => {
    for (const f of readdirSync(dir)) bytes += statSync(join(dir, f)).size
    return JSON.parse(readFileSync(join(dir, 'summary.json'))).pairs
  })
  if (mode === 'compare')
    for (const f of readdirSync(path)) {
      const info = statSync(join(path, f))
      if (info.isFile()) bytes += info.size
    }
  console.log(
    JSON.stringify({
      mode,
      ms,
      maxRssKiB: process.resourceUsage().maxRSS,
      bytes,
      hash: digest(rows),
    }),
  )
} else {
  const dir = mkdtempSync(resolve('.work/timing35-')),
    rows = []
  for (let i = 0; i < 3; i++) {
    for (const which of i % 2 ? ['compare', 'manual'] : ['manual', 'compare']) {
      const sample = JSON.parse(
        execFileSync(process.execPath, [process.argv[1], kit, which, join(dir, which + i)], {
          encoding: 'utf8',
          windowsHide: true,
        }),
      )
      rows.push(sample)
      console.log(sample.mode, sample.ms)
    }
  }
  assert.equal(new Set(rows.map((r) => r.hash)).size, 1)
  const median = (m) =>
    rows
      .filter((r) => r.mode === m)
      .map((r) => r.ms)
      .sort((a, b) => a - b)[1]
  const overhead = median('compare') / median('manual') - 1
  const env = JSON.parse(
    execFileSync(process.execPath, ['strategy.js', 'doctor', '--resources'], {
      cwd: kit,
      encoding: 'utf8',
      windowsHide: true,
    }),
  )
  writeFileSync(
    join(dir, 'timing.json'),
    JSON.stringify(
      {
        env,
        pairsPerRun: 4,
        jobs: 2,
        rows,
        medianManualMs: median('manual'),
        medianCompareMs: median('compare'),
        overhead,
      },
      null,
      2,
    ) + '\n',
  )
  console.log('TIMING', dir, overhead)
}
