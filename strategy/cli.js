import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { api, parsePlan, inspectPlan } from '../arena.js'
import { limits, sizeError, sourceBytes } from '../plan-limits.js'
import { parseArgs } from 'node:util'
import { trace } from './trace.js'
import { evaluate, failures } from './evaluate.js'
import { searchSource } from './searches.js'
import { profilePlan } from './profile.js'
import { environment, integer } from './session.js'
import { expandTactics } from './tactics.js'
import { compile } from './compiler.js'
import { meterProgram } from '../program.js'
import { costs, diagnose } from './diagnose.js'

const emit = (row) => console.log(JSON.stringify(row))
function read(file) {
  if (statSync(file).size > limits.bytes) throw Error(sizeError)
  return parsePlan(readFileSync(file))
}
const usage =
  '用法  node strategy.js\n  sample route|match|forecast 新源码 [规模] | profile 策略或源码 [拍数或 full]\n  check 策略... | expand 源码 新源码 | build 源码 新文件 [--no-optimize] | doctor [--resources]\n  match 种子 赤方 蓝方 新战报 [--slopes] | cup check|run|verify|replay ...\n  test 策略 新目录 [--against 0,1] [--fields standard,line] [--terrain flat,slopes] [--seeds 17,19] [--jobs 2] [--stop-after 3] [--resume]\n  resume 自测目录 [--jobs 2] [--stop-after 5]\n  trace 种子 红方 蓝方 选择器 [起步 [止步]] [--field line] [--slopes]\n  review 自测目录或赛事 组号 选择器 [起步 [止步]]\n  failures 自测目录\n  两种跟踪都支持 --explain [--radius 3] --swap --summary --task a:0:1，选择器示例 1,29 或 a:guard,b:35'
export async function main([cmd, ...args]) {
  if (cmd === 'sample' && (args.length === 2 || args.length === 3)) {
    const [task, out, n] = args
    const size =
      n === undefined
        ? new Map([
            ['route', 128],
            ['match', 32],
            ['forecast', 1400],
          ]).get(task)
        : integer(n, 1, 8192)
    const src = searchSource(task, size)
    src.planner.capacity = 'expanded'
    const { info } = await compile(src)
    writeFileSync(out, JSON.stringify(src, null, 2) + '\n', { flag: 'wx' })
    return emit({ file: out, task, size, info })
  }
  if (cmd === 'profile' && (args.length === 1 || args.length === 2))
    return emit(await profilePlan(...args))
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
  if (
    (cmd === 'expand' && args.length === 2) ||
    (cmd === 'build' && (args.length === 2 || (args.length === 3 && args[2] === '--no-optimize')))
  ) {
    const [src, out] = args
    if (statSync(src).size > sourceBytes) throw Error('源码超过 4 MiB')
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(src)))
    if (cmd === 'expand') {
      const expanded = expandTactics(data)
      const bytes = Buffer.from(JSON.stringify(expanded, null, 2) + '\n')
      if (bytes.length > sourceBytes) throw Error('展开源码超过 4 MiB')
      const { info } = await compile(expanded)
      writeFileSync(out, bytes, { flag: 'wx' })
      emit({ file: out, bytes: bytes.length, info })
      return
    }
    const { plan, ...map } = await compile(data, { optimize: args.length === 2 })
    const bytes = Buffer.from(JSON.stringify(plan))
    await inspectPlan(parsePlan(bytes))
    writeFileSync(out, bytes, { flag: 'wx' })
    emit({ file: out, api, bytes: bytes.length, ...map, costs: costs(meterProgram(plan)) })
    return
  }

  if (cmd === 'failures' && args.length === 1) return emit(await failures(args[0]))
  if (cmd === 'doctor' && (!args.length || (args.length === 1 && args[0] === '--resources')))
    return emit(environment(args.length === 1))
  if (cmd === 'test' || cmd === 'resume') {
    const string = { type: 'string' }
    const { values, positionals: p } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        jobs: string,
        'stop-after': string,
        ...(cmd === 'test'
          ? {
              against: { type: 'string', multiple: true },
              fields: string,
              terrain: string,
              seeds: string,
              resume: { type: 'boolean' },
            }
          : {}),
      },
    })
    if (p.length !== (cmd === 'test' ? 2 : 1)) throw Error(usage)
    return emit(await evaluate(cmd === 'test' ? p[0] : null, p.at(-1), values))
  }
  if (cmd === 'trace' || cmd === 'review') {
    const bool = { type: 'boolean' }
    const { values, positionals: p } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        explain: bool,
        radius: { type: 'string' },
        summary: bool,
        swap: bool,
        task: { type: 'string' },
        ...(cmd === 'trace' ? { field: { type: 'string' }, slopes: bool } : {}),
      },
    })
    const n = cmd === 'trace' ? 4 : 3
    if (p.length < n || p.length > n + 2) throw Error(usage)
    return trace(p, values, cmd === 'review', emit)
  }
  if (cmd === 'help' || cmd === '--help' || !cmd) return console.log(usage)
  throw Error(usage)
}
