// A public, portable tournament with no experimental state. The first two
// entrants differ only in kit preferences. The last two differ only in the
// order issued to people who have lost their mount.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { format, api, rules, tournament } from './arena.js'
import { plans, presets } from './orders.js'
import { adapt } from './mount-plans.js'
import { kitPlan } from './riding-display.js'
const base = plans[1]
const prefs = { lance: 'preferPrimary', bow: 'preferSidearm' }
const mixed = kitPlan(base, prefs)
const attack = kitPlan(adapt(mixed, 'attack'), prefs)
const defense = kitPlan(adapt(mixed, 'hold'), prefs)
mixed.name = '双翼·换装偏好'
attack.name = '双翼·步行接敌'
defense.name = '双翼·步行护卫'
const withoutPreferences = (p) => p.rules.map(({ kitPolicy, kitByRole, ...r }) => r)
assert.deepEqual(withoutPreferences(mixed), base.rules)
const check = structuredClone(defense)
check.rules[0].mode = 'attack'
assert.deepEqual(check.rules, attack.rules)
const entries = [base, mixed, attack, defense]
const event = {
  format,
  api,
  rules,
  entries,
  seeds: [5147, 19121, 45013, 54011],
  fields: Object.keys(presets),
  slopes: true,
}
const folder = 'mounts-v24/plans/'
mkdirSync(folder, { recursive: true })
const save = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
for (const [i, name] of ['standard', 'preference', 'advance', 'guard'].entries())
  save(folder + name + '.json', entries[i])
save(folder + 'schedule.json', event)
const every = (n, total) => {
  if (n % 6 === 0) console.log(n + '/' + total)
}
const result = await tournament(event, every)
const path = 'mounts-v24/choices.json'
writeFileSync(path, JSON.stringify(result) + '\n')
assert.deepEqual(JSON.parse(readFileSync(path)), result)
for (const [i, j] of [
  [0, 1],
  [2, 3],
]) {
  const rows = result.rows.filter((r) => r.i === i && r.j === j)
  console.log(
    base.name,
    i,
    j,
    [0, -1, 1].map((w) => rows.filter((r) => r.winner === w).length),
  )
}
console.log('PASS', result.rows.length, 'mirrored pairs')
