import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { archive } from './replay.js'
import { init, finish } from './sim.js'
import { plans, validate } from './orders.js'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
let args = process.argv.slice(2)
const slopes = args.includes('--slopes')
args = args.filter((a) => a !== '--slopes')
const extend = ['--extend-v15', '--extend-v16'].includes(args[0])
const baseline = 'baseline-' + args[0]?.slice(-3)
const read = (x) => {
  if (plans.some((_, i) => String(i) === String(x))) return plans[x]
  const bytes = readFileSync(x)
  if (bytes.length > 32768) throw Error('策略文件不能超过 32 KB')
  return validate(JSON.parse(bytes.toString('utf8')))
}
if (!isMainThread) {
  for (const [i, j] of workerData) parentPort.postMessage(pair(i, j))
} else if (args.length && !extend) {
  let b = finish(
    init(
      +args[0],
      read(args[1] || 0),
      read(args[2] || 1),
      undefined,
      undefined,
      false,
      false,
      true,
      true,
      slopes,
    ),
  )
  console.log(b.result, b.events.length)
  if (args[3]) writeFileSync(args[3], JSON.stringify(archive(b)))
} else {
  if (slopes) throw Error('单局请提供种子')
  const pairs = plans.flatMap((_, i) => plans.slice(i).map((_, k) => [i, i + k]))
  const n = Math.min(6, availableParallelism()),
    all = args.length ? JSON.parse(readFileSync(baseline + '/league.json')) : []
  if (args.length) {
    assert.deepEqual(
      plans.slice(0, baseline.endsWith('16') ? 11 : 10),
      JSON.parse(readFileSync(baseline + '/plans.json')),
    )
    assert.equal(all.length, baseline.endsWith('16') ? 66 : 55)
  }
  await Promise.all(
    Array.from(
      { length: n },
      (_, index) =>
        new Promise((resolve, reject) => {
          const workerData = pairs
            .filter(([i, j]) => !all.some((p) => p.i === i && p.j === j))
            .filter((_, k) => k % n === index)
          const w = new Worker(new URL(import.meta.url), { workerData })
          w.on('message', (data) => all.push(data))
          w.on('error', reject)
          w.on('exit', (code) => (code ? reject(Error('worker ' + code)) : resolve()))
        }),
    ),
  )
  assert.equal(all.length, pairs.length)
  all.sort((a, b) => a.i - b.i || a.j - b.j)
  writeFileSync('league.json', JSON.stringify(all, null, 2))
}
function pair(i, j) {
  let counts = [0, 0, 0],
    log = []
  for (let seed = 1; seed <= 12; seed++) {
    const play = (i, j) => finish(init(seed, plans[i], plans[j]))
    let a = play(i, j),
      b = i === j ? a : play(j, i)
    assert.equal(a.result.winner, b.result.winner === -1 ? -1 : 1 - b.result.winner)
    assert.equal(a.tick, b.tick)
    assert.equal(a.result.reason, b.result.reason)
    counts[a.result.winner + 1]++
    const victim = a.units.find((u) => u.k === 5 && u.dead)
    const final =
      victim &&
      a.events
        .filter((e) => e[3] === victim.id && e[0] === a.tick && e[1] !== 'fire')
        .map((e) => [a.units[e[2]].k, e[1]])
    log.push({
      seed,
      ...a.result,
      final,
      swap: b.result,
      alive: [0, 1].map((s) => a.units.filter((u) => u.team === s && u.hp).length),
    })
  }
  console.log(i, j, counts, log.map((r) => r.tick).join(','))
  return { i, j, counts, log }
}
