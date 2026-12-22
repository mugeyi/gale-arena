// Exercise the registration validator with fixtures only, never launch a ranked run.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { builtin } from '../arena.js'
import { sha } from '../strategy/session.js'
mkdirSync('.experiments', { recursive: true })
const dir = mkdtempSync(resolve('.experiments/v33-fixture-'))
const cwd = join(dir, 'kit'),
  script = resolve('external-v33/evaluate.mjs')
mkdirSync(cwd)
const zip = resolve('Gale-Strategy-Kit-v33-CombatV2-r1.zip')
assert.ok(readFileSync(script, 'utf8').includes(sha(readFileSync(zip))))
execFileSync('tar.exe', ['-xf', zip, '-C', cwd])
function output(name, value) {
  const file = join(dir, name + '.json')
  writeFileSync(file, JSON.stringify(value))
  return file
}
function cmd(args, negative) {
  const r = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' })
  if (negative) {
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, negative)
    return
  }
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
const plans = builtin.slice(0, 5).map((p, i) => output('fixture' + i, p))
const info = {
  fixtureOnly: true,
  independent: true,
  unseen: true,
  minutes: [90, 90, 90, 90, 90],
  excluded: [33, 9999],
}
const reg = output('fixture', info),
  dest = join(dir, 'mock')
cmd(['seal', dest, reg, ...plans.slice(1)], /5 至 16/)
cmd(['seal', dest, output('unequal', { ...info, minutes: [90, 90, 60, 90, 90] }), ...plans], /相同/)
cmd(['seal', dest, output('known', { ...info, unseen: false }), ...plans], /未见/)
const hash = cmd(['seal', dest, reg, ...plans])
cmd(['check', dest, 'invalid'], /封存指纹/)
const checked = JSON.parse(cmd(['check', dest, hash]))
assert.deepEqual(checked, { players: 5, fields: 6, terrain: 2, seeds: 6, pairs: 720 })
const lock = JSON.parse(readFileSync(join(dest, 'lock.json')))
assert.ok(info.excluded.every((n) => lock.excluded.includes(n) && !lock.seeds.includes(n)))
writeFileSync(join(dest, 'plan-1.json'), JSON.stringify(builtin[6]))
cmd(['check', dest, hash], /AssertionError/)
console.log('PASS mock only, no ranked games', checked, dir)
