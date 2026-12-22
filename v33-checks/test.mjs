import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
mkdirSync('.experiments', { recursive: true })
const dir = mkdtempSync(resolve('.experiments/v33-check-'))
console.log(dir)
const zip = (n) => resolve('Gale-Strategy-Kit-v' + n + '-CombatV2-r1.zip')
function extract(n) {
  const path = join(dir, String(n))
  mkdirSync(path)
  execFileSync('tar.exe', ['-xf', zip(n), '-C', path])
  return path
}
const kit = process.argv.includes('--kit'),
  cwd = kit ? extract(33) : process.cwd()
const load = (root) => (file) => import(pathToFileURL(join(root, file + '.js')))
const current = load(cwd),
  previous = load(extract(32))
const { environment, sha, digest } = await current('strategy/session')
const { compile } = await current('strategy/compiler')
const { trace } = await current('strategy/trace')
const { contactLog } = await current('strategy/contact')
const { presets } = await current('orders')
const { startBattle, step, report } = await current('sim')
const { archive, restore } = await current('replay')
const { inspectPlan, mirror } = await current('arena')
const old = await previous('sim')
const env = environment(),
  before = (await previous('strategy/session')).environment()
assert.equal(before.engine, '781657c2c9f2c2fead4d17715b8d64581967393da0b360392085c641a192a0c8')
assert.deepEqual(before.protocol, env.protocol)
const src = JSON.parse(readFileSync(join(cwd, 'strategy/intercept.source.json')))
const { plan, info } = await compile(src)
assert.deepEqual((await (await previous('strategy/compiler')).compile(src)).plan, plan)
assert.deepEqual(await (await previous('arena')).inspectPlan(plan), info)
const bad = structuredClone(plan)
bad.rules[1].trialRadius = 3
await assert.rejects(inspectPlan(bad))
const output = {
  env,
  before,
  zip: kit ? sha(readFileSync(zip(33))) : null,
  info,
  openings: [],
  games: [],
}
const actors = [
  { team: 0, x: 0, z: 0 },
  { team: 1, x: 4, z: 0, id: 1 },
]
const c = contactLog(actors, 0, 3),
  actor = {}
for (let t = 0; t <= 12; t++) {
  actors[1].x = t === 0 || t === 9 || t === 12 ? 4 : 3
  const e = c.sample(actors[0])
  e.reason = t === 10 ? 'started' : 'move'
  e.actionTarget = 1
  c.observe({ tick: t, id: 0, engagement: e }, actor)
}
assert.deepEqual(
  [actor.contact.entries, actor.contact.between, actor.contact.starts, actor.contact.steps],
  [2, 1, 1, 10],
)
const clipped = contactLog(actors, 2, 3),
  partial = {}
for (const tick of [2, 3])
  clipped.observe({ id: 0, tick, engagement: { lordDistance: tick + 1, reason: 'move' } }, partial)
assert.equal(partial.contact.between, 0)
for (const radius of ['0', 'NaN', '61'])
  await assert.rejects(
    trace([], { summary: true, radius }, false, () => {}),
    /半径/,
  )
const fast = { name: '直取', rules: [{ group: '*', mode: 'attack', ignore: 0, target: 'lord' }] }
const target = join(dir, 'fast.json'),
  input = join(dir, 'intercept.json')
writeFileSync(target, JSON.stringify(fast))
writeFileSync(input, JSON.stringify(plan))
for (const counts of Object.values(presets))
  for (const slopes of [false, true]) {
    const args = [19, plan, fast, counts, counts, slopes]
    const a = startBattle(...args),
      b = old.startBattle(...args)
    while (a.tick < 21) {
      step(a)
      old.step(b)
    }
    assert.equal(digest(report(a)), digest(old.report(b)))
    output.openings.push(digest(report(a)))
  }
console.log('PASS twelve openings, V32 compiler, controls and interval clipping')
const games = []
for (const swap of [false, true]) {
  const args = [17, ...(swap ? [fast, plan] : [plan, fast])]
  const b = old.finish(old.startBattle(...args))
  const expected = old.report(b)
  const hashes = { state: digest(expected), events: digest(expected.events) }
  let result
  await trace(
    ['17', input, target, 'a:*,b:*'],
    { summary: true, swap, radius: '3' },
    false,
    (r) => (result = r),
  )
  assert.deepEqual(result.hashes, hashes)
  const contacts = Object.values(result.analysis.actors).map((x) => x.contact)
  assert.ok(contacts.some((x) => x.steps))
  assert.ok(contacts.every((x) => Object.values(x.reasons).reduce((s, n) => s + n, 0) === x.steps))
  const untraced = startBattle(...args)
  while (!untraced.result) step(untraced)
  games.push(untraced)
  assert.equal(digest(report(untraced)), hashes.state)
  output.games.push({ hashes, tick: b.tick, close: contacts.filter((c) => c.steps).length })
  if (!swap) {
    const save = (await previous('replay')).archive(b)
    assert.equal(digest(archive(restore(save).b)), digest(save))
  }
}
mirror(...games)
const rows = execFileSync(
  process.execPath,
  [
    'strategy.js',
    'trace',
    '17',
    input,
    target,
    'a:lance',
    '0',
    '1',
    '--explain',
    '--radius',
    '2.5',
  ],
  { cwd, encoding: 'utf8', maxBuffer: 4 << 20 },
)
  .trim()
  .split('\n')
  .map((x) => JSON.parse(x))
assert.equal(rows.at(-1).analysis.radius, 2.5)
assert.ok(
  rows
    .slice(1, -1)
    .some((r) => r.engagement.reason === 'move' && Number.isFinite(r.engagement.error)),
)
writeFileSync(join(dir, 'evidence.json'), JSON.stringify(output, null, 2))
console.log('PASS full V32, traced and untraced V33, archive, mirror and CLI', output.games)
