// Regression for the mounted match that exposed a rounding boundary in v22.
// Hash each complete tick, including interpolation state, not only the terminal report.
import { chromium } from 'playwright'
import { serve } from './server.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { plans, presets } from './orders.js'
import assert from 'node:assert/strict'
import { once } from 'node:events'
const cli = process.argv.slice(2)
const input = cli.length
  ? [+cli[0], plans[cli[1]], plans[cli[2]], presets[cli[3] ?? 'standard']]
  : [1, plans[1], JSON.parse(readFileSync('ride-initiative.json')), presets.mounted]
assert(
  input.every((x) => x !== undefined),
  'seed redIndex blueIndex [preset]',
)
// Playwright serializes this same function and evaluates it in the page.
async function trace({ input, until }) {
  const { init, step, report } = await import('./sim.js')
  const b = init(...input)
  const exact = init(1, undefined, undefined, [0, 0, 0, 1, 0])
  exact.tick = 183
  const u = exact.units[0]
  Object.assign(u, {
    a: 0.2668088,
    speed: 3.2725,
    cmd: { mode: 'move', x: u.x + 10, z: u.z - 3, face: -0.1, pace: 5 },
  })
  step(exact)
  if (u.a !== 0.1375326) throw Error('rounded angle at the half-grid boundary')
  const encoder = new TextEncoder()
  const hash = async (value) => {
    const sum = await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify(value)))
    return Array.from(new Uint8Array(sum), (v) => v.toString(16).padStart(2, '0')).join('')
  }
  const ticks = []
  while (!b.result) {
    step(b)
    if (until !== undefined) {
      if (b.tick === until) return JSON.stringify(b)
    } else ticks.push(await hash(b))
  }
  return {
    ticks,
    angle: u.a,
    state: await hash(report(b)),
    events: await hash(b.events),
    result: b.result,
  }
}
function diff(a, b, label = 'battle') {
  if (a === b) return
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const hit = diff(a[k], b[k], label + '.' + k)
      if (hit) return hit
    }
  } else return [label, a, b]
}
const server = serve(0)
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ channel: 'msedge', args: ['--disable-renderer-backgrounding'] })
  const p = await browser.newPage()
  await p.route('**/dev.html', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<meta charset="utf-8">' }),
  )
  await p.goto('http://127.0.0.1:' + server.address().port + '/dev.html')
  const [node, web] = await Promise.all([trace({ input }), p.evaluate(trace, { input })])
  const k = node.ticks.findIndex((s, i) => s !== web.ticks[i])
  if (k >= 0) {
    const args = { input, until: k + 1 }
    const [a, b] = await Promise.all([trace(args), p.evaluate(trace, args)])
    console.error('First differing tick', k + 1, diff(JSON.parse(a), JSON.parse(b)))
    throw Error('Step hashes differ')
  }
  assert.deepEqual(node, web)
  if (!cli.length)
    writeFileSync(
      'ride-v22/lockstep.json',
      JSON.stringify(
        {
          node: process.version,
          edge: browser.version(),
          seed: input[0],
          plans: input.slice(1, 3).map((p) => p.name),
          preset: 'mounted',
          ...node,
        },
        null,
        2,
      ) + '\n',
    )
  console.log('PASS Node and Edge, every tick', node.ticks.length, node.result)
} finally {
  await browser?.close()
  server.close()
}
