// Acceptance from the actual CLI. Each invocation writes only to a fresh, ignored directory.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, cpSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { manifest, name } from '../kit-manifest.mjs'

const sha = (data) => createHash('sha256').update(data).digest('hex')
const read = (p) => JSON.parse(readFileSync(p))
const bytes = (p) => sha(readFileSync(p))
const kit = process.argv.includes('--kit')
mkdirSync('.experiments', { recursive: true })
const dir = mkdtempSync('.experiments/author-v28-')
console.error('v28', dir)
const path = (f) => resolve(dir, f)
const cwd = kit ? path('kit') : process.cwd()
if (kit) {
  mkdirSync(cwd)
  execFileSync('tar.exe', ['-xf', resolve(name), '-C', cwd])
}
const options = {
  cwd,
  windowsHide: true,
  encoding: 'utf8',
  maxBuffer: 32 * 1024 * 1024,
  env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' },
}
function invoke(...args) {
  const result = spawnSync(process.execPath, ['strategy.js', ...args], options)
  assert.equal(
    result.status,
    0,
    args.join(' ') + ' ' + (result.error ?? result.stderr + result.stdout.slice(-500)),
  )
  return result.stdout
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line))
}
const one = (...args) => {
  const lines = invoke(...args)
  assert.equal(lines.length, 1)
  return lines[0]
}
const failures = []
function refuse(pattern, ...args) {
  const result = spawnSync(process.execPath, ['strategy.js', ...args], options)
  assert.equal(result.status, 1, args.join(' '))
  const error = JSON.parse(result.stdout).error
  assert.match(error, pattern)
  failures.push(pattern.source)
}
function save(file, data) {
  writeFileSync(file, JSON.stringify(data) + '\n', { flag: 'wx' })
  return file
}
const env = one('doctor')
assert.equal(env.engine, manifest.engine)
assert.equal(env.manifest, kit ? bytes(join(cwd, 'KIT-MANIFEST.json')) : null)
const ref = read('v28-checks/reference.json')
assert.equal(bytes('external-v27/Gale-Strategy-Kit-v27-CombatV2-r1.zip'), ref.zip)
const pick = (name, foe, field = 'standard', seed = 17, slopes = false) => {
  const r = ref.cases.find(
    (c) =>
      c.name === name &&
      c.foe === foe &&
      c.field === field &&
      c.seed === seed &&
      c.slopes === slopes,
  )
  assert(r, name + '/' + foe + '/' + field + '/' + seed)
  return r
}
const results = {
  env,
  zip: kit ? bytes(name) : null,
  reference: bytes('v28-checks/reference.json'),
  failures,
}
const example = (n) => 'strategy/' + n + '.json'
const relays = example('relays'),
  base = example('advance')
const batch = path('batch'),
  other = path('other')
const params = [
  '--against',
  '0,1',
  '--fields',
  'standard,line',
  '--terrain',
  'flat',
  '--seeds',
  '17,19',
]
const first = one('test', relays, batch, ...params, '--stop-after', '3', '--jobs', '1')
assert.deepEqual(first.computed, [1, 2, 3])
assert.equal(first.remaining, 5)
assert(!existsSync(join(batch, 'summary.json')))
const snapshots = [1, 2, 3].map((n) => bytes(join(batch, 'pair-' + n + '.json')))
assert.equal(bytes(join(batch, 'input-0.json')), bytes(join(cwd, relays)))
// A crashed worker's scratch file is never a completed match.
save(join(batch, 'pair-4.json.unfinished.partial'), { partial: true })
const resumed = one('resume', batch, '--jobs', '3')
assert.equal(resumed.complete, true)
assert.equal(resumed.reused, 3)
assert.deepEqual(resumed.computed, [4, 5, 6, 7, 8])
assert.deepEqual(
  [1, 2, 3].map((n) => bytes(join(batch, 'pair-' + n + '.json'))),
  snapshots,
)
assert.equal(one('test', relays, batch, ...params, '--resume').reused, 8)
const clean = one('test', relays, other, ...params, '--jobs', '2')
assert.equal(clean.computed.length, 8)
const summary = read(join(batch, 'summary.json'))
assert.deepEqual(summary, read(join(other, 'summary.json')))
assert.equal(summary.battles, 16)
assert.equal(summary.pairs.length, 8)
for (const a of summary.pairs) {
  const original = pick('relays', a.opponent - 1, a.field, a.seed)
  assert.deepEqual(a.hashes, original.hashes)
  assert.equal(a.opponentId, original.ids[1])
  assert.equal(summary.entries[0].id, original.ids[0])
  const row = read(join(batch, a.file)).rows[a.group - 1]
  assert.equal(sha(JSON.stringify(row)), original.row)
}
const withoutDir = ({ dir, ...r }) => r
results.batch = {
  first: withoutDir(first),
  resumed: withoutDir(resumed),
  fresh: withoutDir(clean),
  summary: bytes(join(batch, 'summary.json')),
  pairs: summary.pairs,
}
console.error('PASS 3+5 resume, 8 independent pairs, v27 full rows')
const sourceFile = 'strategy/search.source.json'
const source = one(
  'test',
  sourceFile,
  path('source'),
  '--against',
  base,
  '--terrain',
  'slopes',
  '--fields',
  'bows',
  '--seeds',
  '23',
  '--jobs',
  '1',
)
assert.equal(source.total, 1)
const sourceRun = read(path('source/run.json')).settings
assert.equal(sourceRun.entries[0].source, true)
assert.equal(sourceRun.entries[0].sha256, bytes(join(cwd, sourceFile)))
assert.equal(sourceRun.entries[0].compiled, bytes(path('source/plan-0.json')))
assert.deepEqual(read(path('source/plan-0.json')), read('p3-checks/search.json'))
assert.equal(one('resume', path('source')).reused, 1)
const replay = one('review', batch, '2', 'a:1,b:lord', '--swap', '--summary')
assert.deepEqual(replay.hashes, summary.pairs[1].hashes[1])
assert.equal(replay.selected[0].team, 0)
assert.equal(replay.selected[1].slot, 1)
const fromCup = one('review', join(batch, summary.pairs[0].file), '1', 'a:1', '0', '2', '--summary')
assert.deepEqual(fromCup.expected, summary.pairs[0].hashes[0])
const orig = read(join(cwd, relays))
const renamed = save(path('renamed.json'), { ...orig, name: '只改名' })
const revised = save(path('revised.json'), {
  ...orig,
  rules: [{ ...orig.rules[0], quota: 2 }, orig.rules[1]],
})
assert.equal(one('check', renamed).id, summary.entries[0].id)
refuse(/entries\.0\.name/, 'test', renamed, batch, ...params, '--resume')
const reformatted = save(path('reformatted.json'), orig)
assert.equal(one('check', reformatted).id, summary.entries[0].id)
refuse(/entries\.0\.sha256/, 'test', reformatted, batch, ...params, '--resume')
refuse(/entries/, 'test', revised, batch, ...params, '--resume')
refuse(/seeds/, 'test', relays, batch, ...params.slice(0, -1), '17,21', '--resume')
refuse(/重复策略/, 'test', relays, path('same'), '--against', renamed)
refuse(/未知编制/, 'test', relays, path('bad'), '--fields', 'other')
refuse(/整数/, 'test', relays, path('zero'), '--jobs', '0')
refuse(/EEXIST/, 'test', relays, batch, ...params)
refuse(/任务格式/, 'trace', '17', relays, '1', '0', '--task', 'a:1')
refuse(/无对应单位/, 'trace', '17', relays, '1', 'a:55')
const corrupt = path('corrupt')
cpSync(batch, corrupt, { recursive: true })
const row = read(join(corrupt, 'pair-2.json'))
row.row.winner = 99
writeFileSync(join(corrupt, 'pair-2.json'), JSON.stringify(row))
refuse(/双向组校验失败/, 'resume', corrupt)
writeFileSync(join(corrupt, 'input-0.json'), '{}')
refuse(/原稿指纹不符/, 'resume', corrupt)
const badRun = read(join(corrupt, 'run.json'))
badRun.settings.environment.engine = 'other'
badRun.key = sha(JSON.stringify(badRun.settings))
writeFileSync(join(corrupt, 'run.json'), JSON.stringify(badRun))
refuse(/environment.engine/, 'resume', corrupt)
const badCup = read(join(batch, summary.pairs[0].file))
badCup.rows[0].hashes[0].events = '0'.repeat(64)
refuse(/有序事件指纹/, 'review', save(path('bad-cup.json'), badCup), '1', '1')
const trace = (name, selected, ...args) =>
  invoke('trace', '17', example(name), base, selected, ...args)
const firstTick = (name, sel) => trace(name, sel, '0', '0', '--summary')[0].firstDecision
const stranded = firstTick('stranded', 'a:*')
assert.equal(stranded.commands, 1)
assert.deepEqual(stranded.reasons, { group: 36, 'priority/quota': 13 })
assert.equal(firstTick('stranded', 'a:bow').peak, null)
const [, lost] = trace('stranded', '1')
assert.deepEqual(lost.dispatch, { request: 0, winner: null, reason: 'priority/quota' })
assert.deepEqual(
  [lost.rules[0].position, lost.rules[0].candidates, lost.rules[1].rejected],
  [1, 14, 'order'],
)
assert.deepEqual(lost.execution, {
  ordered: null,
  target: 62,
  override: 'no-command',
  changed: false,
})
const narrow = firstTick('concentrate', 'a:bow'),
  wide = firstTick('spread', 'a:bow')
assert.deepEqual([narrow.peak, narrow.aboveLimit, wide.peak, wide.aboveLimit], [10, 8, 1, 0])
const [, bow] = trace('concentrate', 'a:35')
assert.deepEqual(
  [bow.selection.candidates, bow.selection.before, bow.selection.tier, bow.selection.registered],
  [1, 9, 8, 10],
)
results.first = { stranded, lost: lost.dispatch, narrow, wide, bow: bow.selection }
const shot = []
for (const swap of [false, true]) {
  const id = swap ? 79 : 29,
    target = swap ? 36 : 86
  const frames = trace('spread', 'a:29,a:35,b:lord', '170', '208', ...(swap ? ['--swap'] : []))
  const at = (t) => frames.find((row) => row.tick === t && row.id === id)
  assert.equal(at(170).issued.target, target + 1)
  assert.equal(at(173).execution.target, target + 1)
  assert.equal(at(173).execution.override, null)
  assert.equal(at(173).started.target, target)
  for (const [tick, code] of [
    [173, 'lane'],
    [173, 'prepare'],
    [185, 'aim'],
    [187, 'release'],
    [208, 'wide'],
  ]) {
    const n = at(tick).notes.find((row) => row.code === code)
    assert.equal(n.tick, tick + 1)
    assert.equal(n.target, target)
    if (code !== 'lane') assert.deepEqual(n.shot, [id, 174, 188])
    shot.push({ swap, pre: tick, ...n })
  }
  assert.deepEqual(at(187).events, [[188, 'fire', id, target]])
  // Simultaneous selection also keeps the other author's orientation.
  assert.equal(frames[0].selected.find((u) => u.role === 'lord').team, swap ? 0 : 1)
}
results.shot = shot
const bad = save(path('bad.json'), {
  name: 'bad',
  rules: [{ group: '*', mode: 'attack', if: ['and', 1, 1, 1] }],
})
refuse(/rules\[0\].*and 需要 2 个参数，收到 3/, 'check', bad)
const sourceData = {
  source: 'gale-source/2',
  name: '错例',
  rules: [{ group: '*', mode: 'attack' }],
}
const conflict = save(path('conflict.json'), {
  ...sourceData,
  planner: { team: ['@x = 1;'], unit: ['@x = 2;'] },
})
refuse(/planner.unit\[0\].*@x.*planner.team\[0\]/, 'build', conflict, path('no.json'))
const badMod = save(path('module.json'), {
  ...sourceData,
  rules: [{ use: '演示' }],
  modules: { 演示: [{ ...sourceData.rules[0], if: '=and(1,2,3)' }] },
})
refuse(/and 需要 2.*modules.演示\[0\]/, 'build', badMod, path('no.json'))
assert(!existsSync(path('no.json')))
const bounds = save(path('bounds.json'), {
  ...sourceData,
  planner: { tables: [['表', 1]], team: ['表[3]=2; @x=表[-1];'] },
})
const [, info] = invoke('trace', '17', bounds, '1', '0')
assert.deepEqual(
  info.planner.bounds.map((x) => [x.op, x.index]),
  [
    ['put', 3],
    ['get', -1],
  ],
)
assert.deepEqual(
  [info.planner.invalidReads, info.planner.outOfBounds, info.planner.team['@x']],
  [1, 1, 0],
)
assert.equal(one('check', relays).shadowing, 'dynamic-order')
console.error('PASS dispatch, claims, swapped shot, diagnostic controls')

results.traces = []
for (const refCase of ref.cases.filter((c) => c.foe === 'advance')) {
  const { name, seed, field, slopes } = refCase
  for (const swap of [false, true]) {
    const task = ['relays', 'fixed'].includes(name)
    const data = one(
      'trace',
      String(seed),
      example(name),
      base,
      swap ? 'a:1' : 'a:1,a:bow,b:lord',
      '--summary',
      '--field',
      field,
      ...(slopes ? ['--slopes'] : []),
      ...(swap ? ['--swap'] : []),
      ...(task ? ['--task', 'a:0:1'] : []),
    )
    assert.deepEqual(data.hashes, refCase.hashes[+swap])
    if (task) {
      assert.equal(data.task.beats, 240)
      assert.equal(data.task.vacant, name === 'fixed' ? 171 : 0)
      assert.equal(data.task.longest, data.task.vacant)
      if (name === 'fixed') assert.equal(data.task.intervals[0].from, 690)
    }
    results.traces.push({
      name,
      field,
      swap,
      seed,
      slopes,
      hashes: data.hashes,
      post: data.post,
      task: data.task ? { vacant: data.task.vacant, intervals: data.task.intervals } : null,
    })
  }
  console.error('PASS', name, field, slopes)
}
save(path('results.json'), results)
console.log(
  JSON.stringify({
    dir,
    env,
    sha256: bytes(path('results.json')),
    verified: results.traces.length,
    refusals: failures.length,
    computed: [first.computed.length, resumed.computed.length, clean.computed.length],
  }),
)
