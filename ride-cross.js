// Recompute exported reports in both runtimes, including numerical state.
// Find the exact field that differs, without weakening any equality test.
import { chromium } from 'playwright'
import { serve } from './server.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { init, finish, report, step } from './sim.js'
import { presets } from './orders.js'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const server = serve(0)
const browser = await chromium.launch({ channel: 'msedge' })
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const file = process.argv[2] ?? 'initiative-cup'
const cup = JSON.parse(readFileSync('ride-v22/' + file + '.json'))
const entries = cup.spec.entries
function diff(a, b, depth = '', list = []) {
  if (list.length > 8 || a === b) return list
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])]
    for (const k of keys) diff(a[k], b[k], depth + '.' + k, list)
  } else list.push([depth, a, b])
  return list
}
try {
  const p = await browser.newPage()
  await p.route('**/review.html', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<meta charset="UTF-8">' }),
  )
  await p.goto('http://127.0.0.1:' + server.address().port + '/review.html')
  const spec = await p.evaluate(async (spec) => {
    const arena = await import('./arena.js')
    window.sim = await import('./sim.js')
    window.arena = arena
    window.source = await arena.prepare(spec)
    return source
  }, cup.spec)
  assert.deepEqual(spec.players, cup.players)
  assert.deepEqual(spec.spec, cup.spec)
  const rows = []
  let different = 0
  for (const [i, job] of spec.jobs.entries()) {
    const row = await p.evaluate((i) => arena.pair(source.spec, source.jobs[i]), i)
    const original = cup.rows[i]
    rows.push(row)
    if (JSON.stringify(row) !== JSON.stringify(original)) {
      different++
      console.log('DIFF', i, job, JSON.stringify(diff(original, row)).slice(0, 1400))
      if (different <= 2) {
        const args = [job.seed, entries[job.i], entries[job.j], presets[job.field]]
        const node = report(finish(init(...args)))
        const web = await p.evaluate((a) => sim.report(sim.finish(sim.init(...a))), args)
        console.log(
          'raw',
          hash(node) === original.hashes[0].state,
          hash(web) === row.hashes[0].state,
          JSON.stringify(diff(node, web)).slice(0, 1700),
        )
        const state = (b) => [b.tick, b.units, b.groups, b.memory, b.events.length, b.arrows]
        const traces = await p.evaluate((a) => {
          const b = sim.init(...a)
          function hash(s) {
            let n = 0
            for (let i = 0; i < s.length; i++) n = (Math.imul(n, 31) + s.charCodeAt(i)) | 0
            return n
          }
          const logs = []
          while (!b.result) {
            sim.step(b)
            logs.push(
              hash(JSON.stringify([b.tick, b.units, b.groups, b.memory, b.events.length, b.arrows])),
            )
          }
          return logs
        }, args)
        const b = init(...args)
        while (!b.result) {
          step(b)
          const s = JSON.stringify(state(b))
          let n = 0
          for (let i = 0; i < s.length; i++) n = (Math.imul(n, 31) + s.charCodeAt(i)) | 0
          if (n !== traces[b.tick - 1]) {
            const right = await p.evaluate(
              ({ args, t }) => {
                const b = sim.init(...args)
                while (b.tick < t && !b.result) sim.step(b)
                return JSON.stringify([b.tick, b.units, b.groups, b.memory, b.events.length, b.arrows])
              },
              { args, t: b.tick },
            )
            console.log(
              'first step',
              b.tick,
              JSON.stringify(diff(JSON.parse(s), JSON.parse(right))).slice(0, 1600),
            )
            break
          }
        }
      }
    }
    if ((i + 1) % 6 === 0) console.log(i + 1 + ' / ' + spec.jobs.length)
  }
  writeFileSync('ride-v22/' + file + '-browser-rows.json', JSON.stringify(rows))
  assert.equal(different, 0)
  console.log('PASS', rows.length, 'paired reports and hashes match between Edge and Node')
} finally {
  await browser.close()
  server.close()
}
