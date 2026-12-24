// Local author inputs. A file hash identifies the exact bytes (including formatting).
// The arena ID identifies a program, independent of its name and serialization.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { sources } from '../source-inputs.js'
import { builtin, currentCup, inspectPlan, parsePlan } from '../arena.js'
import { sourceBytes } from '../plan-limits.js'
import { compile } from './compiler.js'

export const sha = (data) => createHash('sha256').update(data).digest('hex')
export const digest = (value) => sha(JSON.stringify(value))
export const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
export function check(ok, msg) {
  if (!ok) throw Error(msg)
}
export function integer(text, min, max) {
  check(
    /^\d+$/.test(text) && Number(text) >= min && Number(text) <= max,
    '需要 ' + min + ' 至 ' + max + ' 的整数，收到 ' + text,
  )
  return Number(text)
}

export function environment(resources = false) {
  const modules = new URL('../', import.meta.url)
  const packaged =
    modules.pathname.endsWith('/engine/') &&
    (existsSync(new URL('../KIT-MANIFEST.json', modules)) ||
      !existsSync(new URL('package.json', modules)))
  const root = packaged ? new URL('../', modules) : modules
  const path = new URL('KIT-MANIFEST.json', root)
  const engine = digest(sources(['cup.js', 'league.js', 'sim.js']))
  const tools = sources(['strategy.js'])
  const pkg = read(new URL('package.json', root))
  let manifest = null
  if (packaged) {
    check(existsSync(path) && pkg.name === 'gale-strategy-kit', '缺少开发包清单或包标识')
    const kit = read(path)
    check(kit.files['strategy.js'] && kit.files['package.json'], '缺少开发包入口')
    for (const [f, h] of Object.entries(tools))
      check(kit.files['engine/' + f] === h, '工具清单不符 · ' + f)
    check(kit.engine === engine && kit.version === pkg.version, '开发包版本或内核不符')
    if (resources) check(kit.resources?.['README.md'], '缺少资料清单')
    const entries = Object.entries(kit.files)
    if (resources) entries.push(...Object.entries(kit.resources))
    for (const [f, h] of entries) {
      check(
        /^(?:[\w-]+\/)*[\w.-]+$/.test(f) &&
          !f.includes('..') &&
          sha(readFileSync(new URL(f, root))) === h,
        '开发包文件不符 · ' + f,
      )
    }
    manifest = sha(readFileSync(path))
  } else check(!resources && pkg.name !== 'gale-strategy-kit', '需要独立开发包')
  return {
    version: pkg.version,
    protocol: currentCup,
    engine,
    tools: digest(tools),
    manifest,
    node: process.version,
    platform: process.platform,
    arch: process.arch,
  }
}

export async function entry(path, bytes) {
  const index = /^(0|[1-9]\d*)$/.test(path) ? integer(path, 0, builtin.length - 1) : null
  if (!bytes) {
    if (index !== null) bytes = Buffer.from(JSON.stringify(builtin[index]))
    else {
      check(statSync(path).size <= sourceBytes, '策略源码超过 4 MiB')
      bytes = readFileSync(path)
    }
  }
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  const source = data?.source !== undefined
  const built = source ? await compile(data, { text: new TextDecoder().decode(bytes) }) : null
  const compiled = source ? Buffer.from(JSON.stringify(built.plan)) : bytes
  const plan = parsePlan(compiled)
  const meta = {
    ...(await inspectPlan(plan)),
    builtin: index,
    source,
    sha256: sha(bytes),
    compiled: sha(compiled),
  }
  if (index !== null) check(meta.sha256 === digest(builtin[index]), '内置策略不符 · ' + index)
  return { plan, bytes, compiled, meta, sourceMap: built?.sourceMap }
}
