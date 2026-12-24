import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { api, parsePlan, inspectPlan } from '../arena.js'
import { limits, sizeError, sourceBytes, profile } from '../plan-limits.js'
import { parseArgs } from 'node:util'
import { locate } from './origins.js'
import { trace } from './trace.js'
import { evaluate, failures } from './evaluate.js'
import { searchSource } from './searches.js'
import { profilePlan } from './profile.js'
import { environment, integer, entry, digest, check } from './session.js'
import { compare, isComparison } from './compare.js'
import { collect, reserve } from './seeds.js'
import { presets } from '../orders.js'
import { startBattle, finish, report } from '../sim.js'
import { archive } from '../replay.js'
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
  '用法  node strategy.js\n  sample route|match|forecast 新源码 [规模] | profile 策略或源码 [拍数或 full]\n  check 策略... [--brief] | expand 源码 新源码 | build 源码 新文件 [--no-optimize] | doctor [--resources]\n  match 种子 赤方 蓝方 新战报 [--field mounted] [--slopes] | cup check|run|verify|replay ...\n  compare 清单.json 新目录 [--reuse 旧实验目录] [--jobs 2] [--stop-after 3] [--resume]\n  report 实验目录 [--base 0] [--coverage 1] | seeds 记录目录或文件...\n  test 策略 新目录 [--against 0,1] [--fields standard,line] [--terrain flat,slopes] [--seeds 17,19] [--jobs 2] [--stop-after 3] [--resume]\n  resume 自测目录 [--jobs 2] [--stop-after 5]\n  trace 种子 红方 蓝方 选择器 [起步 [止步]] [--field line] [--slopes]\n  review 自测目录或赛事 组号 选择器 [起步 [止步]]\n  failures 自测目录\n  两种跟踪都支持 --outcomes --signals --explain [--radius 3] --swap --summary --task a:0:1，选择器示例 1,29 或 a:guard,b:35'
export async function main([cmd, ...args]) {
  if (cmd === 'seeds' && args.length) return emit(collect(args))
  if (cmd === 'compare' || cmd === 'report') {
    const string = { type: 'string' }
    const { values, positionals: p } = parseArgs({
      args,
      allowPositionals: true,
      options:
        cmd === 'report'
          ? { base: string, coverage: string }
          : { jobs: string, 'stop-after': string, resume: { type: 'boolean' }, reuse: string },
    })
    if (p.length !== (cmd === 'compare' ? 2 : 1)) throw Error(usage)
    return emit(await compare(cmd === 'compare' ? p[0] : null, p.at(-1), values, cmd === 'report'))
  }
  if (cmd === 'match') {
    const { values, positionals: p } = parseArgs({
      args,
      allowPositionals: true,
      options: { field: { type: 'string' }, slopes: { type: 'boolean' } },
    })
    const [seed, red = '0', blue = '1', file] = p
    check(
      p.length >= 1 && p.length <= 4 && Object.hasOwn(presets, values.field),
      'match 需要种子和有效编制 · ' + Object.keys(presets).join(','),
    )
    const n = integer(seed, 0, 4294967295),
      counts = presets[values.field]
    const players = await Promise.all([entry(red), entry(blue)])
    reserve('match', [n])
    const battle = finish(
      startBattle(n, ...players.map((e) => e.plan), counts, counts, !!values.slopes),
    )
    if (file) writeFileSync(file, JSON.stringify(archive(battle)), { flag: 'wx' })
    return emit({
      seed: n,
      field: values.field,
      slopes: !!values.slopes,
      result: battle.result,
      hashes: { state: digest(report(battle)), events: digest(battle.events) },
    })
  }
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
  if (cmd === 'profile' && (args.length === 1 || args.length === 2)) {
    reserve('profile', [17], 'practice')
    return emit(await profilePlan(...args))
  }
  if (cmd === 'check' && args.length) {
    const brief = args.includes('--brief')
    const files = args.filter((a) => a !== '--brief')
    if (!files.length) throw Error(usage)
    for (const file of files) {
      try {
        const plan = read(file)
        const result = await diagnose(plan)
        const {
          accepted,
          id,
          name,
          rules,
          cost,
          budget,
          remaining,
          shared,
          warnings,
          costs: bill,
        } = result
        emit({
          file,
          api,
          bytes: statSync(file).size,
          ...(brief && accepted
            ? {
                accepted,
                id,
                name,
                rules,
                cost,
                budget,
                remaining,
                shared,
                warnings,
                tier: plan.planner?.capacity ?? (plan.planner ? 'planner' : 'standard'),
                byteLimit: profile(plan).bytes,
                groups: bill.groups,
                hotspots: bill.hotspots.slice(0, 3),
              }
            : result),
        })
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
    const text = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(src)),
      data = JSON.parse(text)
    if (cmd === 'expand') {
      const expanded = expandTactics(data)
      const bytes = Buffer.from(JSON.stringify(expanded, null, 2) + '\n')
      if (bytes.length > sourceBytes) throw Error('展开源码超过 4 MiB')
      const { info } = await compile(expanded)
      writeFileSync(out, bytes, { flag: 'wx' })
      emit({ file: out, bytes: bytes.length, info })
      return
    }
    const { plan, ...map } = await compile(data, { text, optimize: args.length === 2 })
    const bytes = Buffer.from(JSON.stringify(plan))
    await inspectPlan(parsePlan(bytes))
    const bill = meterProgram(plan)
    const breakdown = costs(bill)
    for (const row of breakdown.hotspots) row.source = locate(map.sourceMap, row.path)
    for (const split of map.sourceMap.splits)
      for (const group of split.groups) {
        group.cost = bill.items
          .filter((row) => row.path.startsWith('rules[' + group.rule + ']'))
          .reduce((n, row) => n + row.cost, 0)
      }
    const perRule = map.sourceMap.rules.map((source) => ({ source, cost: 0 }))
    for (const item of bill.items) {
      const i = /^rules\[(\d+)\]/.exec(item.path)?.[1]
      if (i !== undefined) perRule[i].cost += item.cost
    }
    writeFileSync(out, bytes, { flag: 'wx' })
    emit({ file: out, api, bytes: bytes.length, ...map, costs: { ...breakdown, perRule } })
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
    if (cmd === 'resume' && isComparison(p[0])) return emit(await compare(null, p[0], values))
    return emit(await evaluate(cmd === 'test' ? p[0] : null, p.at(-1), values))
  }
  if (cmd === 'trace' || cmd === 'review') {
    const bool = { type: 'boolean' }
    const { values, positionals: p } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        explain: bool,
        signals: bool,
        outcomes: bool,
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
