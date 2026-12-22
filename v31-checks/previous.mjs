// Public, synthetic match. Keep previous packages and records immutable.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const dir = mkdtempSync(resolve('.experiments/v31-cross-'))
console.log(dir)
function unpack(version) {
  const folder = join(dir, version)
  mkdirSync(folder)
  execFileSync('tar.exe', [
    '-xf',
    resolve('Gale-Strategy-Kit-v' + version + '-CombatV2-r1.zip'),
    '-C',
    folder,
  ])
  return (file) => import(pathToFileURL(join(folder, file + '.js')))
}
const old = unpack('30'),
  current = unpack('31')
const before = (await old('strategy/session')).environment()
const after = (await current('strategy/session')).environment()
assert.equal(before.engine, after.engine)
assert.notEqual(before.tools, after.tools)
const { compile } = await old('strategy/compiler')
const { currentCup, tournament } = await old('arena')
const source = (unit) => ({
  source: 'gale-source/2',
  name: '分支',
  rules: [{ group: '*', mode: 'attack', target: 'lord', ignore: 0 }],
  planner: { capacity: 'expanded', unit },
})
const a = await compile(
  source('if(me.role==0){order(0);}else{if(me.role==1){order(0);}else{order(0);}}'),
)
const b = await (
  await current('strategy/compiler')
).compile(source('if(me.role==0){order(0);}else if(me.role==1){order(0);}else{order(0);}'))
assert.deepEqual(a.plan, b.plan)
assert.deepEqual(a.info, b.info)
const opponent = {
  name: '对照',
  rules: [{ group: '*', mode: 'attack' }],
  planner: { unit: [['order', -1]] },
}
const cup = await tournament({
  ...currentCup,
  entries: [a.plan, opponent],
  seeds: [17],
  fields: ['standard'],
  slopes: true,
})
const file = join(dir, 'v30.json')
writeFileSync(file, JSON.stringify(cup))
const { trace } = await current('strategy/trace')
for (const swap of [false, true]) {
  let result
  await trace(
    [file, '1', 'a:*,b:*'],
    { summary: true, explain: true, swap },
    true,
    (row) => (result = row),
  )
  assert.deepEqual(result.hashes, cup.rows[0].hashes[Number(swap)])
  assert.ok(result.analysis.coverage[Number(swap)][0].wins > 0)
}
writeFileSync(
  join(dir, 'cross.json'),
  JSON.stringify({ before, after, hashes: cup.rows[0].hashes }, null, 2),
)
console.log('PASS v30 expanded cup, equivalent branch, v31 both directions')
