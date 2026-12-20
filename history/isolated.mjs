// Recreate the pre-integration engine from one immutable tree. This Node-only
// tool is never imported by the viewer, the live engine, or a distributed kit.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { sources } from '../source-inputs.js'

export const revision = '6f1bf2a35adb6b0f2d1f80cbca80493234eeac12'
const git = (...args) => execFileSync('git', args, { windowsHide: true, maxBuffer: 64 << 20 })
const sha = (data) => createHash('sha256').update(data).digest('hex')
const work = resolve('.work')

export function historicalFiles(dir, audit = false) {
  if (dirname(dir) !== work) throw Error('历史复算需要独立工作目录')
  const names = git('ls-tree', '--name-only', '-z', revision).toString().split('\0')
  const files = names.filter((f) =>
    audit
      ? /\.(?:m?js|css|html)$/.test(f) ||
        /^(?:package|cup-small|cup-demo|bow-cup|mount-cup)\.json$/.test(f)
      : /^(?:[\w-]+\.js|package\.json)$/.test(f),
  )
  const input = git('archive', '--format=tar', revision, '--', ...files)
  execFileSync('tar', ['-xf', '-', '-C', dir], { input, windowsHide: true })
  const root = pathToFileURL(dir + sep)
  const engine = sha(JSON.stringify(sources(['cup.js', 'league.js', 'sim.js'], root)))
  if (engine !== 'b0b01af5ae19150135aa1357b0426f0265cf6df82d5fc9480445e1145ececfa6')
    throw Error('历史内核与接入前指纹不符')
  return { root, engine }
}

async function verify(path) {
  if (!path || statSync(path).size > 16777216) throw Error('请选择 16 MB 以内的旧单场或完整赛事')
  const bytes = readFileSync(path)
  const file = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  const cup = file?.spec && /^gale-cup\/[1-4]$/.test(file.spec.format) && Array.isArray(file.rows)
  if (
    !cup &&
    !(
      Number.isInteger(file?.version) &&
      file.version >= 2 &&
      file.version <= 10 &&
      !['trial', 'combatVersion', 'notes', 'spec'].some((k) => Object.hasOwn(file, k))
    )
  )
    throw Error('历史复算仅接收单场 v2–v10 或完整赛事 cup/1–4')
  mkdirSync(work, { recursive: true })
  const dir = mkdtempSync(join(work, 'verify-old-'))
  try {
    const { root, engine } = historicalFiles(dir)
    if (cup) {
      const { tournament } = await import(new URL('arena.js', root))
      await tournament(file)
    } else {
      const { restore } = await import(new URL('replay.js', root))
      restore(file)
    }
    console.log(
      JSON.stringify({
        verified: path,
        version: cup ? file.spec.format : file.version,
        sha256: sha(bytes),
        revision,
        engine,
        node: process.version,
      }),
    )
  } finally {
    if (dirname(dir) === work) rmSync(dir, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  try {
    if (!process.argv[2]) throw Error('用法：npm.cmd run history:verify -- 旧战报或旧赛事.json')
    for (const file of process.argv.slice(2)) await verify(file)
  } catch (err) {
    console.error(err.message)
    process.exitCode = 1
  }
}
