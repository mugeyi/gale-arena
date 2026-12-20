import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { startBattle, finish } from './sim.js'
import { currentCup, mirror } from './arena.js'
import { archive } from './replay.js'
import { leagueKey } from './source-inputs.js'
import { plans, validate } from './orders.js'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const flags = process.argv.slice(2)
const slopes = flags.includes('--slopes')
const args = flags.filter((a) => a !== '--slopes')
if (args.some((a) => a.startsWith('--')))
  throw Error('仅支持战斗 V2，旧版实验请在隔离环境运行。单局可用 --slopes。')
if (args.length && (!/^\d+$/.test(args[0]) || +args[0] > 4294967295 || args.length > 4))
  throw Error('用法：node league.js 种子 [赤方策略] [蓝方策略] [新战报路径] [--slopes]')
const read = (x) => {
  if (plans.some((_, i) => String(i) === String(x))) return plans[x]
  const bytes = readFileSync(x)
  if (bytes.length > 32768) throw Error('策略文件不能超过 32 KB')
  return validate(JSON.parse(bytes.toString('utf8')))
}
if (!isMainThread) {
  for (const [i, j] of workerData) parentPort.postMessage(pair(i, j))
} else if (args.length) {
  let b = finish(
    startBattle(+args[0], read(args[1] || 0), read(args[2] || 1), undefined, undefined, slopes),
  )
  console.log(b.result, b.events.length)
  if (args[3]) writeFileSync(args[3], JSON.stringify(archive(b)), { flag: 'wx' })
} else {
  if (slopes) throw Error('单局请提供种子')
  const pairs = plans.flatMap((_, i) => plans.slice(i).map((_, k) => [i, i + k]))
  const n = Math.min(6, availableParallelism())
  const all = []
  const folder = '.experiments/combat-v2'
  mkdirSync(folder, { recursive: true })
  const target = folder + '/local-league.json'
  const fingerprint = leagueKey(target)
  await Promise.all(
    Array.from(
      { length: n },
      (_, index) =>
        new Promise((resolve, reject) => {
          const workerData = pairs.filter((_, k) => k % n === index)
          const w = new Worker(new URL(import.meta.url), { workerData, argv: process.argv.slice(2) })
          w.on('message', (data) => {
            all.push(data)
            console.log(data.i, data.j, data.counts, data.log.map((r) => r.tick).join(','))
          })
          w.on('error', reject)
          w.on('exit', (code) => (code ? reject(Error('worker ' + code)) : resolve()))
        }),
    ),
  )
  assert.equal(all.length, pairs.length)
  all.sort((a, b) => a.i - b.i || a.j - b.j)
  assert.equal(fingerprint, leagueKey(target), 'inputs changed during study')
  writeFileSync(target, JSON.stringify({ rules: currentCup.rules, fingerprint, all }, null, 2) + '\n')
}
function pair(i, j) {
  let counts = [0, 0, 0],
    log = []
  for (let seed = 1; seed <= 12; seed++) {
    const play = (i, j) => finish(startBattle(seed, plans[i], plans[j]))
    const a = play(i, j),
      b = i === j ? a : play(j, i)
    mirror(a, b)
    counts[a.result.winner + 1]++
    const victim = a.units.find((u) => u.k === 5 && u.dead)
    const final =
      victim &&
      a.events
        .filter((e) => e[3] === victim.id && e[0] === a.tick && e[4] > 0)
        .map((e) => [a.units[e[2]].k, e[1]])
    log.push({
      seed,
      ...a.result,
      final,
      swap: b.result,
      alive: [0, 1].map((s) => a.units.filter((u) => u.team === s && u.hp).length),
    })
  }
  return { i, j, counts, log }
}
