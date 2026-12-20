// Verify the P3 release against its archived sources, including pre-audio UI bytes.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join, resolve, dirname, sep } from 'node:path'
import { cpSync, readFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'

const revision = 'f5af681e7c09553c442d0cd4b5befdc2362582e8'
const index = JSON.parse(readFileSync('p3-checks/evidence.json'))
const base = resolve('.work')
mkdirSync(base, { recursive: true })
const dir = mkdtempSync(join(base, 'v27-evidence-'))
function copy(file) {
  assert(
    file.startsWith('.experiments/') &&
      resolve(dir, file).startsWith(dir + sep) &&
      !file.includes('..'),
  )
  cpSync(file, join(dir, file), { recursive: true })
}
try {
  const tar = join(dir, 'old.tar')
  const files = new Set([
    'p3-checks/evidence.json',
    'p2-checks/results.json',
    'p3-checks/fixtures.mjs',
    'combat-acceptance/evidence.mjs',
    'source-inputs.js',
    'replay-analysis',
  ])
  for (const file of Object.keys(index.files)) {
    if (file.startsWith('.experiments/')) copy(file)
    else if (file !== index.kit) files.add(file)
  }
  copy(index.logs)
  for (const { dir: folder } of Object.values(index.browser)) {
    copy(folder)
    const saved = JSON.parse(readFileSync(join(folder, 'results.json')))
    for (const file of Object.keys(saved.sources)) files.add(file)
  }
  const zip = join('external-v27', index.kit)
  cpSync(zip, join(dir, index.kit))
  const kit = JSON.parse(execFileSync('tar.exe', ['-xOf', zip, 'KIT-MANIFEST.json']))
  for (const file of Object.keys(kit.files)) files.add(file)
  for (const f of files) assert(/^[\w./-]+$/.test(f) && !f.includes('..'))
  execFileSync('git', ['archive', '--format=tar', '-o', tar, revision, '--', ...files])
  execFileSync('tar.exe', ['-xf', tar, '-C', dir])
  execFileSync(process.execPath, ['p3-checks/verify.mjs'], { cwd: dir, stdio: 'inherit' })
} finally {
  assert.equal(dirname(realpathSync(dir)), realpathSync(base))
  rmSync(dir, { recursive: true, force: true })
}
