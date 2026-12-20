// Synthetic dry run for the organizer. No external strategy or formal result.
import assert from 'node:assert/strict'
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { folder, record, read, sha } from './lab.mjs'
import { name } from '../kit-manifest.mjs'

const dir = resolve(folder('seal'))
console.log(dir)
const cwd = join(dir, 'kit')
mkdirSync(cwd)
execFileSync('tar.exe', ['-xf', resolve(name), '-C', cwd], { windowsHide: true })
const evaluator = resolve('external-v30/evaluate.mjs')
const run = (...args) =>
  execFileSync(process.execPath, [evaluator, ...args], {
    cwd,
    windowsHide: true,
    encoding: 'utf8',
    stdio: 'pipe',
  }).trim()
const good = join(dir, 'synthetic.json'),
  bad = join(dir, 'unequal.json')
const input = { independent: true, unseen: true, minutes: [90, 90], excluded: [42, 1001] }
record(good, input)
record(bad, { ...input, minutes: [90, 120] })
const lock = join(dir, 'hold'),
  out = join(dir, 'never')
const seal = (f) => run('seal', lock, f, 'example.json', 'trend.json')
assert.throws(() => seal(bad), /相同的开发时间/)
const checksum = seal(good)
assert.equal(checksum, sha(readFileSync(join(lock, 'lock.json'))))
const data = read(join(lock, 'lock.json'))
assert.equal(new Set(data.seeds).size, 3)
assert(data.seeds.every((n) => ![17, 19, 42, 1001].includes(n)))
assert.throws(() => run('run', lock, '0'.repeat(64), out), /封存指纹/)
writeFileSync(join(lock, 'plan-1.json'), ' ', { flag: 'a' })
assert.throws(() => run('run', lock, checksum, out), /deep-equal|equal/)
writeFileSync(join(cwd, 'sim.js'), ' ', { flag: 'a' })
assert.throws(() => seal(good), /开发包文件不符/)
record(join(dir, 'results.json'), {
  env: data.base.env,
  zip: sha(readFileSync(name)),
  script: data.base.script,
  synthetic: true,
  selected: data.seeds.length,
  excluded: data.excluded,
  rejections: ['unequal', 'lock', 'bytes', 'engine'],
})
console.log('PASS equal time, exclusions, lock, submitted bytes and engine integrity')
