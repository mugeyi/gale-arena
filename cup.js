import { limits,cupBytes } from './plan-limits.js'
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { parsePlan, inspectPlan, tournament, replayMatch, prepare } from './arena.js'
const [cmd, file, ...args] = process.argv.slice(2)
function read(f, limit = cupBytes) {
  if (statSync(f).size > limit) throw Error(f + ' 超过文件大小上限')
  return readFileSync(f)
}
function plan(f) {
  return parsePlan(read(f, limits.bytes))
}
function save(path, data) {
  writeFileSync(path, JSON.stringify(data), { flag: 'wx' })
}
try {
  if (cmd === 'check') {
    for (const f of [file, ...args]) console.log(f, await inspectPlan(plan(f)))
  } else {
    const input = JSON.parse(read(file))
    if (cmd === 'run') {
      if (input.spec || !args[0]) throw Error('run 需要赛程文件和新输出文件')
      input.entries.push(...args.slice(1).map(plan))
    } else if (!input.spec || !['verify', 'replay'].includes(cmd))
      throw Error('用法见 ARENA.md · check / run / verify / replay')
    const { jobs } = await prepare(input.spec ?? input)
    console.log(jobs.length + ' 组 · ' + jobs.length * 2 + ' 场')
    const cup = await tournament(input, (n, total) => {
      if (n % 5 === 0 || n === total) console.log(n + '/' + total)
    })
    console.table(
      cup.table.map(({ rank, name, points, win, draw, loss, cost }) => ({
        rank,
        name,
        points,
        win,
        draw,
        loss,
        cost,
      })),
    )
    if (cmd === 'run') save(args[0], cup)
    if (cmd === 'replay') save(args[1], await replayMatch(cup, Number(args[0]) - 1, args[2] === '--swap'))
    if (cmd !== 'run') console.log('逐组复算通过')
  }
} catch (err) {
  console.error(err.message)
  process.exitCode = 1
}
