import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { api, builtin, parsePlan, inspectPlan } from './arena.js'
import { limits, sizeError } from './plan-limits.js'
import { startBattle, step, limit } from './sim.js'
import { compile } from './strategy/compiler.js'
import { diagnose } from './strategy/diagnose.js'

const emit = (row) => console.log(JSON.stringify(row))
function read(file) {
  if (statSync(file).size > limits.bytes) throw Error(sizeError)
  return parsePlan(readFileSync(file))
}
function input(key) {
  return /^(?:0|[1-9]\d*)$/.test(key) && builtin[key] ? builtin[key] : read(key)
}
function integer(s, max) {
  if (!/^\d+$/.test(s) || Number(s) > max) throw Error('需要 0 至 ' + max + ' 的整数')
  return Number(s)
}

async function trace([seed, left, right, unit, from = '0', to = from], slopes) {
  const id = integer(unit, 99),
    start = integer(from, limit - 1),
    end = integer(to, limit - 1)
  if (end < start) throw Error('结束步早于开始步')
  const plans = [input(left), input(right)]
  const ids = await Promise.all(plans.map(async (p) => (await inspectPlan(p)).id))
  const b = startBattle(integer(seed, 4294967295), ...plans, undefined, undefined, slopes)
  emit({ api, seed: b.seed, ids, slopes, id, team: b.units[id].team, from: start, to: end })
  while (b.tick <= end && !b.result) {
    const row = b.tick >= start ? { tick: b.tick, id } : undefined
    const actor = b.units[id]
    const status = actor.hp ? 'alive' : 'dead'
    const offset = b.events.length
    step(b, row)
    if (!row) continue
    if (!row.execution) row.inactive = status === 'dead' ? 'dead' : 'down'
    row.events = b.events.slice(offset).filter((e) => e[2] === id || e[3] === id)
    emit(row)
  }
  if (b.result) emit({ end: b.result })
}

async function main([cmd, ...args]) {
  if (cmd === 'check' && args.length) {
    for (const file of args) {
      try {
        const result = await diagnose(read(file))
        emit({ file, api, bytes: statSync(file).size, ...result })
        if (!result.accepted) process.exitCode = 1
      } catch (e) {
        emit({ file, accepted: false, error: e.message })
        process.exitCode = 1
      }
    }
    return
  }
  if (cmd === 'build' && args.length === 2) {
    const [src, out] = args
    if (statSync(src).size > 1048576) throw Error('源码超过 1 MiB')
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(src)))
    const { plan, ...map } = await compile(data)
    const bytes = Buffer.from(JSON.stringify(plan))
    await inspectPlan(parsePlan(bytes))
    writeFileSync(out, bytes, { flag: 'wx' })
    emit({ file: out, api, bytes: bytes.length, ...map })
    return
  }
  if (cmd === 'trace') {
    const slopes = args.at(-1) === '--slopes'
    if (slopes) args.pop()
    if (args.length >= 4 && args.length <= 6) return trace(args, slopes)
  }
  throw Error(
    '用法  node strategy.js build 源码 新文件 | check 策略... | trace 种子 红方 蓝方 单位ID [起步 [止步]] [--slopes]',
  )
}
if (import.meta.main) {
  try {
    await main(process.argv.slice(2))
  } catch (err) {
    emit({ error: err.message, ...err.bill })
    process.exitCode = 1
  }
}
