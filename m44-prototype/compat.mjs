import { existsSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import * as engine from '../sim.js'
import { step, report } from '../sim.js'
import { restore, archive } from '../replay.js'
import { book, verify, identity, save, read, dir, start } from './common.mjs'
import { tracker, sha } from './observe.mjs'
const m = verify(),
  expected = read('evidence/straight-on.metrics.json'),
  result = {}
function resume(file, label) {
  assert.deepEqual(file.experiment, identity())
  const input = m.labs[0]
  assert.deepEqual(file.input, input)
  book('compat', label, input)
  const b = start(engine, input, true)
  const o = tracker(b, input)
  o.sample()
  function advance() {
    step(b, (r) => o.sample(r))
  }
  while (b.tick < file.state.tick && !b.result) advance()
  assert.equal(sha(b), sha(file.state), 'Replayed state mismatch')
  while (b.tick < input.end && !b.result) advance()
  const trace = o.finish()
  assert.equal(trace.motion, expected.motion)
  assert.equal(sha(b), expected.state)
  assert.equal(sha(report(b)), expected.report)
  return { tick: file.state.tick, motion: trace.motion, state: sha(b) }
}

if (process.argv[2] === 'node') {
  for (const name of ['zero', 'before', 'quiet39', 'rest']) {
    const f = 'evidence/' + name + '.json'
    result[name] = existsSync(dir + f) ? resume(read(f), name) : null
  }
  const bad = read('evidence/rest.json')
  bad.state.mounts[0].D++
  assert.throws(() => resume(bad, 'tamper'), /Replayed state mismatch/)
  result.tamper = 'rejected'
  const file = JSON.parse(readFileSync('rank-before.json')).fixtures.old10
  book('compat', 'old10', file)
  const { b } = restore(file)
  assert.deepEqual(archive(b), file)
  while (!b.result) step(b)
  result.old = { tick: file.tick, end: b.tick, result: b.result, hash: sha(report(b)) }
  const input = m.games.find((x) => x.id === 'F-O1-on-0')
  book('compat', 'repeat', input)
  const battle = start(engine, input, true)
  const tr = tracker(battle, input)
  tr.sample()
  while (!battle.result) step(battle, (r) => tr.sample(r))
  const ref = read('evidence/' + input.id + '.metrics.json')
  assert.equal(sha(battle), ref.state)
  assert.equal(tr.finish().motion, ref.motion)
  result.repeat = { tick: battle.tick, state: sha(battle), motion: ref.motion }
  save('compat.json', result, true)
  console.log(result)
} else if (process.argv[2] === 'web') {
  const { chromium } = createRequire(resolve(process.env.PW_ROOT ?? '.', 'package.json'))('playwright')
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    const host = 'http://127.0.0.1:50144/'
    await page.route('**/*', async (route) => {
      const url = route.request().url(),
        name = url.slice(host.length)
      if (url === host)
        return route.fulfill({ contentType: 'text/html', body: '<meta charset="utf-8"><output></output>' })
      if (!url.startsWith(host) || !Object.hasOwn(m.modules, name)) return route.abort()
      return route.fulfill({ contentType: 'text/javascript', body: readFileSync(name) })
    })
    await page.goto(host)
    await page.evaluate(async () => {
      window.engine = await import('/sim.js')
    })
    const job = m.games.find((x) => x.id === 'F-O1-on-0')
    book('compat', 'browser', job)
    const got = await page.evaluate(
      ({ job, model }) => {
        const { init, step } = window.engine
        const b = init(
          job.seed,
          ...job.plans,
          ...job.counts,
          false,
          false,
          true,
          true,
          job.slopes,
          undefined,
          model,
        )
        const samples = []
        while (!b.result) {
          step(b)
          if (b.tick % 20 === 0) {
            const u = b.units[36],
              m = b.mounts[u.mount]
            const out = document.querySelector('output')
            out.textContent = [b.tick, u.id, m.D, m.q, u.mounted].join(' ')
            samples.push(out.textContent)
          }
        }
        return JSON.stringify({ b, samples })
      },
      { job, model: m.identity.model },
    )
    const { b, samples } = JSON.parse(got),
      ref = read('evidence/' + job.id + '.metrics.json')
    const web = {
      version: browser.version(),
      id: job.id,
      tick: b.tick,
      state: sha(b),
      events: sha(b.events),
      decisions: sha(b.decisions),
      samples,
    }
    save('browser.json', web, true)
    assert.equal(web.state, ref.state)
    console.log(web.version, web.tick, web.state)
  } finally {
    await browser.close()
  }
} else throw Error('node or web')
