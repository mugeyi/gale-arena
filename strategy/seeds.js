// Opt-in, author-side exclusions. Reserve before simulation so interrupted
// runs cannot silently return a seed to the pool. Never export opponent data.
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const valid = (v) => Number.isInteger(v) && v >= 0 && v < 2 ** 32
const format = 'gale-seeds/1'
export function reserve(command, seeds, purpose = 'development', key) {
  const dir = process.env.GALE_SEED_DIR
  if (!dir) return
  if (!Array.isArray(seeds) || !seeds.length || !seeds.every(valid))
    throw Error('用种记录需要 uint32 种子')
  mkdirSync(dir, { recursive: true })
  const record = {
    format,
    command,
    purpose,
    key,
    seeds,
    utc: new Date().toISOString(),
    node: process.version,
  }
  writeFileSync(join(dir, 'seeds-' + randomUUID() + '.json'), JSON.stringify(record) + '\n', {
    flag: 'wx',
    flush: true,
  })
}
export function collect(paths) {
  const seeds = new Set(),
    sources = []
  for (const path of paths) {
    const folder = statSync(path).isDirectory()
    const files = folder
      ? readdirSync(path)
          .filter((f) => /^seeds-.*\.json$/.test(f))
          .sort()
          .map((f) => join(path, f))
      : [path]
    if (!files.length) throw Error('未找到记录 · ' + path)
    for (const f of files) {
      const obj = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(f)))
      const list = Array.isArray(obj) ? obj : (obj?.seeds ?? obj?.settings?.seeds)
      if (
        !Array.isArray(list) ||
        !list.length ||
        !list.every(valid) ||
        (folder && obj.format !== format)
      )
        throw Error('种子记录无效 · ' + f)
      for (const v of list) seeds.add(v)
      sources.push({
        file: f,
        command: obj.command ?? 'external',
        purpose: obj.purpose ?? obj.settings?.purpose ?? 'unknown',
        count: list.length,
      })
    }
  }
  return {
    format,
    count: seeds.size,
    seeds: [...seeds].sort((a, b) => a - b),
    sources,
    certified: false,
  }
}
