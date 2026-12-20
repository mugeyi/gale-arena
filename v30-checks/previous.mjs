// Validate the archived v29 ledger with its own compiler, inputs and tool hashes.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { join, dirname, resolve, sep } from 'node:path'
import { createHash } from 'node:crypto'

const revision = '059654f9895ef9c5b40b7dafab7bc6c09e40dec8'
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')
const ledger = JSON.parse(readFileSync('v29-checks/evidence.json'))
const zip = 'Gale-Strategy-Kit-v29-CombatV2-r1.zip'
assert.equal(sha(zip), ledger.run.zip)
const base = resolve('.work')
mkdirSync(base, { recursive: true })
const dir = mkdtempSync(join(base, 'v29-evidence-'))
try {
  const tar = join(dir, 'sources.tar')
  execFileSync(
    'git',
    [
      'archive',
      '--format=tar',
      '-o',
      tar,
      revision,
      '--',
      'kit-manifest.mjs',
      'v29-checks',
      ...ledger.inputs.map((x) => x.file),
    ],
    { windowsHide: true },
  )
  execFileSync('tar.exe', ['-xf', tar, '-C', dir], { windowsHide: true })
  assert.equal(sha(join(dir, 'v29-checks/evidence.json')), sha('v29-checks/evidence.json'))
  execFileSync('tar.exe', ['-xf', resolve(zip), '-C', dir], { windowsHide: true })
  cpSync(zip, join(dir, zip))
  cpSync(
    'Gale-Strategy-Kit-v28-CombatV2-r1.zip',
    join(dir, 'Gale-Strategy-Kit-v28-CombatV2-r1.zip'),
  )
  function copy(file) {
    assert(
      file.startsWith('.experiments/') &&
        !file.includes('..') &&
        resolve(dir, file).startsWith(dir + sep),
    )
    cpSync(file, join(dir, file))
  }
  for (const { file } of [...ledger.logs, ...Object.values(ledger.outputs)]) copy(file)
  for (const key of ['browser', 'duo', 'cup']) {
    const file = ledger.outputs[key].file
    const data = JSON.parse(readFileSync(file))
    const names = data.shots ? Object.keys(data.shots) : data.checks.map((c) => c.name)
    for (const name of names) {
      assert(/^[\w-]+$/.test(name))
      copy(file.replace('results.json', name + '.png'))
    }
  }
  execFileSync(process.execPath, ['v29-checks/verify.mjs', '--local'], {
    cwd: dir,
    stdio: 'inherit',
    windowsHide: true,
  })
} finally {
  assert.equal(dirname(realpathSync(dir)), realpathSync(base))
  rmSync(dir, { recursive: true, force: true })
}
