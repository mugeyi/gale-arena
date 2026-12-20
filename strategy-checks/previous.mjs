// Verify the r2 migration with its recorded sources, not the upgraded tools.
// The old checker, input hashes, captured results and ZIP remain untouched.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, realpathSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'

const head = '1a219db47dac25970d49053cdbccc67cfa897dbb'
const read = (f) => JSON.parse(readFileSync(f))
const index = read('combat-checks/evidence.json')
const work = resolve('.work')
mkdirSync(work, { recursive: true })
const dir = mkdtempSync(join(work, 'r2-evidence-'))
const copy = (name) => {
  assert(!name.includes('..') && resolve(dir, name).startsWith(dir + sep))
  cpSync(name, join(dir, name), { recursive: true })
}
try {
  const files = new Set([
    ...Object.keys(index.files),
    'combat-checks/evidence.json',
    'combat-acceptance/evidence.mjs',
    'source-inputs.js',
    'package.json',
  ])
  const kit = JSON.parse(execFileSync('tar.exe', ['-xOf', index.kit, 'KIT-MANIFEST.json']))
  for (const f of Object.keys(kit.files)) files.add(f)
  for (const { dir: path } of Object.values(index.results)) {
    const r = read(join(path, 'results.json'))
    for (const f of Object.keys(r.sources ?? {})) files.add(f)
    copy(path)
  }
  copy(index.logs)
  copy(index.kit)
  for (const f of read(join(index.logs, 'isolation.json')).old) copy(f.verified)
  for (const f of files)
    if (f.endsWith('.zip')) {
      copy(f)
      files.delete(f)
    }
  copy('strategy-audit')
  const paths = [...files].filter((f) => !f.startsWith('.experiments/'))
  assert(paths.every((f) => /^[\w./-]+$/.test(f) && !f.includes('..')))
  const tar = join(dir, 'sources.tar')
  execFileSync('git', ['archive', '--format=tar', '-o', tar, head, '--', ...paths])
  execFileSync('tar.exe', ['-xf', tar, '-C', dir])
  execFileSync(process.execPath, ['combat-checks/verify.mjs'], { cwd: dir, stdio: 'inherit' })
  const audit = JSON.parse(
    execFileSync(process.execPath, ['strategy-audit/check.mjs'], { cwd: dir, encoding: 'utf8' }),
  )
  const baseline = read('strategy-audit/evidence.json')
  assert.equal(audit.meta.engine, baseline.meta.engine)
  for (const key of ['census', 'limits', 'hoist', 'wallAhead'])
    assert.deepEqual(audit[key], baseline[key])
  console.log('PASS baseline author audit', audit.census.inputs, 'inputs')
} finally {
  assert.equal(dirname(realpathSync(dir)), realpathSync(work))
  rmSync(dir, { recursive: true, force: true })
}
