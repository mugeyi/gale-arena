import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { archive } from './replay.js'
import { mountSummary } from './mount-summary.js'
import { mirror } from './arena.js'
import { plans, validate } from './orders.js'
import { readFileSync, writeFileSync, renameSync, unlinkSync, existsSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
let args = process.argv.slice(2)
const prior = args.includes('--v21')
const frozen = args.includes('--v22')
const previous = args.includes('--v23')
const study = prior || frozen || previous || args.includes('--v24')
const studyVersion = prior ? 21 : frozen ? 22 : previous ? 23 : 24
const source = studyVersion === 24 ? '' : 'baseline-v' + studyVersion + '/'
const folder = studyVersion === 24 ? 'mounts-v24' : studyVersion === 23 ? 'bows-v23' : 'ride-v22'
if (study && args.length !== 1) throw Error('请单独选择一个对照版本')
if (study) args = []
const slopes = args.includes('--slopes')
args = args.filter((a) => a !== '--slopes')
const extend = ['--extend-v15', '--extend-v16'].includes(args[0])
const baseline = 'baseline-' + args[0]?.slice(-3)
// Historical extensions must not combine two generations of battle rules.
// Only the explicitly requested baseline study needs the frozen source tree.
const { init, finish, report } = await import('./' + source + 'sim.js')
if (source) assert.deepEqual(plans, (await import('./' + source + 'orders.js')).plans)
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
  const target = prior ? 'ride-v22/league-v21.json' : study ? folder + '/league.json' : 'league.json'
  const checkpoint = target + '.partial'
  let fingerprint
  if (study) {
    mkdirSync(folder, { recursive: true })
    const digest = createHash('sha256').update(process.version).update(target)
    const inputs = ['sim', 'orders', 'conditions', 'local', 'program', 'terrain', 'classic']
    if (!prior) inputs.push('cavalry')
    if (studyVersion === 24) inputs.push('mounts', 'mount-contact', 'mount-summary')
    for (const file of [...inputs.map((f) => source + f), 'league', 'arena'])
      digest.update(readFileSync(file + '.js'))
    fingerprint = digest.digest('hex')
    if (existsSync(checkpoint)) {
      const saved = JSON.parse(readFileSync(checkpoint))
      if (saved.fingerprint === fingerprint) all.push(...saved.all)
    }
  }
  await Promise.all(
    Array.from(
      { length: n },
      (_, index) =>
        new Promise((resolve, reject) => {
          const workerData = pairs
            .filter(([i, j]) => !all.some((p) => p.i === i && p.j === j))
            .filter((_, k) => k % n === index)
          const w = new Worker(new URL(import.meta.url), { workerData, argv: process.argv.slice(2) })
          w.on('message', (data) => {
            all.push(data)
            if (study) {
              writeFileSync(checkpoint + '.new', JSON.stringify({ fingerprint, all }))
              renameSync(checkpoint + '.new', checkpoint)
            }
            console.log(data.i, data.j, data.counts, data.log.map((r) => r.tick).join(','))
          })
          w.on('error', reject)
          w.on('exit', (code) => (code ? reject(Error('worker ' + code)) : resolve()))
        }),
    ),
  )
  assert.equal(all.length, pairs.length)
  if (study) {
    const version = studyVersion
    assert(all.every((p) => p.version === version && p.log.every((game) => game.riders.length === 2)))
    const control = finish(init(1, plans[0], plans[0]))
    assert.equal(all.find((p) => !p.i && !p.j).log[0].tick, control.tick)
  }
  all.sort((a, b) => a.i - b.i || a.j - b.j)
  writeFileSync(target, JSON.stringify(all, null, 2) + '\n')
  if (study && existsSync(checkpoint)) unlinkSync(checkpoint)
}
function hash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}
function stamp(b) {
  const state = report(b)
  return { state: hash(state), events: hash(state.events) }
}
function pair(i, j) {
  let counts = [0, 0, 0],
    log = []
  for (let seed = 1; seed <= 12; seed++) {
    const play = (i, j) =>
      finish(
        extend
          ? init(seed, plans[i], plans[j], undefined, undefined, false, false, true, true, false, 0)
          : init(seed, plans[i], plans[j]),
      )
    let a = play(i, j),
      b = i === j ? a : play(j, i)
    assert.equal(a.result.winner, b.result.winner === -1 ? -1 : 1 - b.result.winner)
    assert.equal(a.tick, b.tick)
    assert.equal(a.result.reason, b.result.reason)
    if (study) {
      assert.equal(a.ruleset ?? 0, prior ? 0 : frozen ? 7 : previous ? 31 : 63)
      mirror(a, b)
    }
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
      ...(study
        ? {
            ...(a.mounts ? { mounts: [0, 1].map((team) => mountSummary(a, team)) } : {}),
            riders: [0, 1].map((team) => {
              const own = a.events.filter(
                (e) => e[1] !== 'end' && a.units[e[2]]?.team === team && a.units[e[2]].k === 3,
              )
              return {
                charges: own.filter((e) => e[1].startsWith('charge')).length,
                draws: own.filter((e) => e[1] === 'sword-ready').length,
                returns: own.filter((e) => e[1] === 'lance-ready').length,
                cuts: own.filter((e) => e[1].startsWith('cut')).length,
              }
            }),
          }
        : {}),
      ...(study && !prior ? { hashes: [stamp(a), stamp(b)] } : {}),
      swap: b.result,
      alive: [0, 1].map((s) => a.units.filter((u) => u.team === s && u.hp).length),
    })
  }
  return { i, j, counts, log, ...(study ? { version: studyVersion } : {}) }
}
