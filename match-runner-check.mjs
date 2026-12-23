import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile } from './strategy/compiler.js'
import { frameSource, applyFrame } from './match-frames.js'
import { matchRunner } from './match-runner.js'
import { startBattle, report, step } from './sim.js'
import { stepView, seekView, trailSample, motionSample } from './view-motion.js'
import { archive, recording } from './replay.js'
import { strideAt } from './horse-clock.js'
import { plans } from './orders.js'

// Exercise the same transfer boundary with a controllable delivery schedule.
const instances = []
class DelayedWorker {
  queue = []
  constructor() { instances.push(this) }
  postMessage({ battle, until }) {
    if (battle) {
      this.battle = structuredClone(battle)
      this.next = frameSource(this.battle)
    }
    while (this.battle.tick < until && !this.battle.result) {
      const row = this.next()
      this.queue.push(structuredClone(row, { transfer: [row.paths.buffer, row.values.buffer] }))
    }
  }
  deliver() {
    for (const data of this.queue.splice(0)) this.onmessage({ data })
  }
  terminate() { this.stopped = true }
}

const runner = matchRunner()
const original = globalThis.Worker
try {
  globalThis.Worker = DelayedWorker
  const direct = startBattle(17)
  const live = structuredClone(direct), tape = recording(live)
  const identities = live.units.slice()
  runner.start(live)
  const source = instances.at(-1)
  while (!direct.result) {
    // Some ticks are supplied synchronously. Late rows must not play twice.
    if (direct.tick % 53 > 2) source.deliver()
    stepView(direct)
    stepView(live, runner.advance)
    tape.save(live)
    if (live.tick % 37 === 0) {
      assert.deepEqual(live.units, direct.units)
      assert.deepEqual(live.mounts, direct.mounts)
      for (const u of live.units) {
        const v = direct.units[u.id]
        assert.equal(u, identities[u.id])
        assert.deepEqual(trailSample(u, live.tick - 1), trailSample(v, direct.tick - 1))
        assert.deepEqual(motionSample(live, u, 0.375), motionSample(direct, v, 0.375))
        assert.equal(strideAt(u, live.tick, 0.375), strideAt(v, direct.tick, 0.375))
      }
    }
  }
  assert(source.stopped)
  assert.equal(source.battle.tick, direct.tick)
  assert.equal(JSON.stringify(archive(live)), JSON.stringify(archive(direct)))
  for (const t of [422, 0, 277, 128]) {
    const cursor = seekView(tape, t)
    const other = structuredClone(cursor)
    runner.start(cursor)
    const previous = instances.at(-1)
    previous.deliver()
    for (let i = 0; i < 4; i++) {
      stepView(cursor, runner.advance)
      step(other)
    }
    assert.deepEqual(report(cursor), report(other))
  }
  const stale = instances.at(-1)
  const custom = startBattle(23, plans[4], plans[5], [0, 20, 0, 0, 0], [20, 0, 0, 0, 0], true)
  const expected = structuredClone(custom)
  runner.start(custom)
  assert(stale.stopped)
  stale.deliver()
  const current = instances.at(-1)
  assert.equal(applyFrame(custom, current.queue[1]), false)
  current.deliver()
  runner.advance(custom)
  current.onerror()
  runner.advance(custom)
  step(expected)
  step(expected)
  assert.deepEqual(custom, expected)

  // Exercise plans whose state extends beyond the original memory registers.
  const entries = await Promise.all(['feedback', 'coordination'].map(async name => {
    const source = JSON.parse(readFileSync('strategy/' + name + '.source.json', 'utf8'))
    return (await compile(source)).plan
  }))
  const planned = startBattle(31, ...entries, [4, 3, 2, 2, 2])
  const baseline = structuredClone(planned)
  assert(planned.credit && planned.tables)
  runner.start(planned)
  while (!baseline.result && baseline.tick < 650) {
    instances.at(-1).deliver()
    runner.advance(planned)
    step(baseline)
    if (baseline.tick % 10 === 1) assert.deepEqual(planned, baseline)
  }
  assert.equal(JSON.stringify(archive(planned)), JSON.stringify(archive(baseline)))
  console.log('PASS', live.tick, 'ticks, motion history, archive, seeks, stale messages and worker failure')
  console.log('PASS', planned.tick, 'ticks with feedback and coordination')
} finally {
  runner.stop()
  if (original === undefined) delete globalThis.Worker
  else globalThis.Worker = original
}
