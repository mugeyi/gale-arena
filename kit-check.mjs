import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { name, manifest, spec, sha } from './kit-manifest.mjs'
import { make } from './resume-trial.js'
import { archive } from './replay.js'
import { step } from './sim.js'
import { tournament, inspectPlan, parsePlan } from './arena.js'

const dir = mkdtempSync(join(tmpdir(), 'Gale-CombatV2-'))
const read = (f) => JSON.parse(readFileSync(f))
const local = (f) => read(join(dir, f))
const run = (...args) =>
  execFileSync(process.execPath, args, {
    cwd: dir,
    windowsHide: true,
    encoding: 'utf8',
    stdio: 'pipe',
    env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' },
  })
try {
  assert(!dir.startsWith(resolve('.') + '\\'))
  const shipped = { ...manifest.files, ...manifest.resources }
  const files = [...Object.keys(shipped), 'KIT-MANIFEST.json'].sort()
  const zip = resolve(name)
  const names = execFileSync('tar.exe', ['-tf', zip], { encoding: 'utf8' }).trim().split(/\r?\n/)
  assert.deepEqual(
    names
      .map((f) => f.replaceAll('\\', '/'))
      .filter((f) => !f.endsWith('/'))
      .sort(),
    files,
  )
  execFileSync('tar.exe', ['-xf', zip, '-C', dir])
  const contents = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) =>
    f.isFile(),
  )
  assert.deepEqual(
    contents
      .map((f) =>
        join(f.parentPath, f.name)
          .slice(dir.length + 1)
          .replaceAll('\\', '/'),
      )
      .sort(),
    files,
  )
  assert.deepEqual(local('KIT-MANIFEST.json'), manifest)
  assert.deepEqual(local('package.json'), spec)
  assert.deepEqual(
    [manifest.reportVersion, manifest.combatVersion, manifest.movementVersion],
    [11, 2, 1],
  )
  assert.deepEqual(
    [manifest.format, manifest.api, manifest.rules],
    ['gale-cup/11', 'gale-plan/11', 'gale-m4/4'],
  )
  for (const [f, digest] of Object.entries(shipped))
    assert.equal(sha(readFileSync(join(dir, f))), digest, f)
  assert.deepEqual([manifest.extendedReportVersion, manifest.tacticalReportVersion], [12, 13])
  assert.equal(manifest.plannerReportVersion, 14)
  assert.equal(manifest.coordinationReportVersion, 15)
  assert.equal(manifest.expandedReportVersion, 16)
  assert.equal(manifest.feedbackReportVersion, 17)
  const schedules = []
  for (const f of Object.keys(manifest.resources)) {
    assert(!/^(classic\.js|mount-contact\.js|history\/|combat-lab\/|baseline-)/.test(f), f)
    if (f === 'examples/compare.json') {
      const example = local(f)
      assert.equal(example.purpose, 'practice')
      assert.deepEqual(example.opponents, [0, 1])
      assert.equal(example.candidates.length, 2)
      for (const path of example.candidates) assert(manifest.resources['examples/' + path])
      continue
    }
    if (!f.endsWith('.json') || f.endsWith('.source.json') || Array.isArray(local(f).rules))
      continue
    const { format, api, rules } = local(f)
    assert.deepEqual([format, api, rules], [manifest.format, manifest.api, manifest.rules], f)
    schedules.push(f)
  }
  assert.deepEqual(schedules, ['examples/benchmark.json'])
  // Extra fixtures supplied by the test harness, never shipped as runtime dependencies.
  for (const f of ['cup-v2.json', 'trend.json'])
    writeFileSync(join(dir, f), readFileSync(f), { flag: 'wx' })
  assert.throws(
    () => run('strategy.js', 'cup', 'run', resolve('history/schedules/mount-cup.json'), 'old.json'),
    /历史赛事/,
  )
  assert.throws(
    () =>
      run(
        '--input-type=module',
        '-e',
        "import {restore} from './engine/replay.js'; import {readFileSync} from 'node:fs'; restore(JSON.parse(readFileSync(process.argv[1])))",
        resolve('mounts-v24/replay-17.json'),
      ),
    /历史战报/,
  )
  assert.throws(
    () => run('strategy.js', 'match', '--v24'),
    (e) => e.status === 1 && /仅支持战斗 V2/.test(JSON.parse(e.stdout).error),
  )
  const plans = files.filter(
    (f) => f.endsWith('.json') && !f.endsWith('.source.json') && Array.isArray(local(f).rules),
  )
  for (const [, body] of readFileSync(join(dir, 'STRATEGY.md'), 'utf8').matchAll(
    /```json\r?\n([\s\S]*?)\r?\n```/g,
  )) {
    const p = JSON.parse(body)
    if (!p.name || !p.rules) continue
    const f = 'doc-' + plans.length + '.json'
    writeFileSync(join(dir, f), body)
    plans.push(f)
  }
  const checked = run('strategy.js', 'cup', 'check', ...plans)
  for (const f of plans) {
    const meta = await inspectPlan(parsePlan(readFileSync(join(dir, f))))
    assert(checked.includes(meta.id), f)
  }
  let examples = 0
  for (const [, body] of readFileSync(join(dir, 'TOOLS.md'), 'utf8').matchAll(
    /\x60{3}json\r?\n([\s\S]*?)\x60{3}/g,
  )) {
    const file = 'doc-source-' + examples++
    writeFileSync(join(dir, file + '.source.json'), body, { flag: 'wx' })
    const result = JSON.parse(run('strategy.js', 'build', file + '.source.json', file + '.json'))
    assert.equal((await inspectPlan(local(file + '.json'))).id, result.info.id)
  }
  assert.equal(examples, 2)
  const built = JSON.parse(run('strategy.js', 'build', 'examples/flank.source.json', 'flank.json'))
  const bill = JSON.parse(run('strategy.js', 'check', 'flank.json'))
  assert.equal(built.info.id, bill.id)
  assert.equal(bill.accepted, true)
  assert.equal(bill.v5, false)
  const rows = run('strategy.js', 'trace', '17', 'flank.json', '1', '0', '0', '10')
    .trim()
    .split(/\r?\n/)
    .map((s) => JSON.parse(s))
  assert.equal(rows[1].issued.id, 0)
  assert.equal(rows.at(-1).tick, 10)
  const template = JSON.parse(
    run('strategy.js', 'expand', 'examples/coordination.source.json', 'mine.source.json'),
  )
  const coordination = JSON.parse(run('strategy.js', 'build', 'mine.source.json', 'team.json'))
  assert.deepEqual(template.info, coordination.info)
  assert(coordination.cache.saved > 0)
  const channels = JSON.parse(run('strategy.js', 'check', 'team.json'))
  assert.deepEqual(channels.planner.coordination, ['求援'])
  assert.equal(channels.costs.groups.coordination, 2600)
  const traced = run('strategy.js', 'trace', '17', 'team.json', '1', 'a:0,a:1', '0', '0')
    .trim()
    .split(/\r?\n/)
    .map(JSON.parse)
  assert(traced.some((r) => r.dispatch?.round > 1 && r.selection.preference.reason === 'matched'))
  run('strategy.js', 'match', '17', 'team.json', '1', 'team-match.json')
  assert.equal(local('team-match.json').version, 15)
  const example30 = JSON.parse(run('strategy.js', 'sample', 'route', 'route.source.json'))
  const route = JSON.parse(run('strategy.js', 'build', 'route.source.json', 'my-route.json'))
  assert.deepEqual(route.info, example30.info)
  assert.equal(route.info.budget, 2097152)
  assert.equal(
    JSON.parse(run('strategy.js', 'profile', 'my-route.json', '3')).referenceMatched,
    true,
  )
  run('strategy.js', 'match', '17', 'my-route.json', '1', 'route-match.json')
  assert.equal(local('route-match.json').version, 16)
  const search = JSON.parse(
    run('strategy.js', 'build', 'examples/search.source.json', 'my-search.json'),
  )
  assert.deepEqual(local('my-search.json'), read('p3-checks/search.json'))
  const analysis = JSON.parse(run('strategy.js', 'check', 'my-search.json'))
  assert.equal(analysis.id, search.info.id)
  assert.equal(analysis.planner.cells, 309)
  const order = run('strategy.js', 'trace', '17', 'my-search.json', '1', '27', '120')
    .trim()
    .split(/\r?\n/)
    .map(JSON.parse)[1]
  assert.equal(order.planner.order, 2)
  assert.equal(order.planner.team['@选点'], 152)
  run(
    'strategy.js',
    'cup',
    'run',
    'examples/benchmark.json',
    'planner-cup.json',
    'my-search.json',
    'trend.json',
  )
  run('strategy.js', 'cup', 'verify', 'planner-cup.json')
  run('strategy.js', 'cup', 'replay', 'planner-cup.json', '1', 'planner-match.json')
  assert.equal(local('planner-match.json').version, 14)
  const relief = JSON.parse(
    run('strategy.js', 'build', 'examples/relief.source.json', 'my-relief.json'),
  )
  assert.deepEqual(local('my-relief.json'), read('p2-checks/relief.json'))
  assert.equal(relief.info.id, JSON.parse(run('strategy.js', 'check', 'my-relief.json')).id)
  const orders = run('strategy.js', 'trace', '17', 'my-relief.json', '1', '0', '120')
    .trim()
    .split(/\r?\n/)
    .map(JSON.parse)
  assert.equal(orders[1].signals['前哨'].u0, 4)
  assert.equal(orders[1].layout.cols, 11)
  run('strategy.js', 'match', '17', 'my-relief.json', '1', 'tactical.json')
  const tactical = local('tactical.json')
  assert.equal(tactical.version, 13)
  const cfg = { ...read('cup-v2-small.json'), entries: [read('example.json'), read('trend.json')] }
  run(
    'strategy.js',
    'cup',
    'run',
    'examples/benchmark.json',
    'tiny.json',
    'examples/basic.json',
    'trend.json',
  )
  assert.deepEqual(local('tiny.json'), await tournament(cfg))
  run('strategy.js', 'cup', 'verify', 'tiny.json')
  run('strategy.js', 'cup', 'run', 'cup-v2.json', 'combat.json')
  assert.deepEqual(local('combat.json'), await tournament(read('cup-v2.json')))
  run('strategy.js', 'cup', 'replay', 'combat.json', '1', 'v2.json')
  assert.equal(local('v2.json').version, 11)
  assert.equal(local('v2.json').combatVersion, 2)
  const results = read('combat-checks/movement.json').runs
  for (const { name, side, hash } of results) {
    const b = make(name, side)
    const cut = { 'return-30': 100, merge: 400 }[name] ?? 40
    while (b.tick < cut) step(b)
    writeFileSync(join(dir, 'stop.json'), JSON.stringify(archive(b)))
    const digest = run(
      '--input-type=module',
      '-e',
      `
     import {readFileSync} from 'node:fs'
     import {createHash} from 'node:crypto'
     import {restore,archive} from './engine/replay.js'
     import {finish} from './engine/sim.js'
     const {b}=restore(JSON.parse(readFileSync('stop.json')))
     finish(b)
     console.log(createHash('sha256').update(JSON.stringify(archive(b))).digest('hex'))
   `,
    ).trim()
    assert.equal(digest, hash, name + '/' + side)
  }
  run('strategy.js', 'match', '17', 'examples/basic.json', 'trend.json', 'single.json')
  const { restore } = await import('./replay.js')
  assert.deepEqual(archive(restore(local('single.json')).b), local('single.json'))
  assert.deepEqual(archive(restore(tactical).b), tactical)
  assert.deepEqual(archive(restore(local('route-match.json')).b), local('route-match.json'))
  assert.deepEqual(archive(restore(local('team-match.json')).b), local('team-match.json'))
  console.log('PASS coordination expand, compile, cache, trace and v15', coordination.info.id)
  assert.deepEqual(archive(restore(local('planner-match.json')).b), local('planner-match.json'))
  console.log('PASS planner build, trace, cup and v14', search.info.id)
  console.log('PASS tactics build, trace, v13 match', relief.info.id)
  console.log(
    'PASS',
    spec.version,
    files.length,
    'files,',
    plans.length,
    'plans,',
    schedules.length,
    'V2 schedules, old inputs rejected, paired cup, single match,',
    results.length,
    'continuations',
  )
  console.log('ZIP', sha(readFileSync(zip)), 'engine', manifest.engine)
} finally {
  if (dirname(dir) === tmpdir()) rmSync(dir, { recursive: true, force: true })
}
