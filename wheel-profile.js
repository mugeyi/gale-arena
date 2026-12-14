// Sample JS stacks while two actual matches play, separately from timing runs.
import { chromium } from 'playwright'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { writeFileSync, existsSync, readFileSync } from 'node:fs'
import { serve } from './server.js'
const folder = 'mounts-v24/control/'
const label = process.argv[2] || 'live'
assert(/^[\w-]+$/.test(label))
const host = serve(0)
await once(host, 'listening')
const url = 'http://127.0.0.1:' + host.address().port + '/'
let browser
try {
  browser = await chromium.launch({
    channel: 'msedge',
    headless: false,
    args: [
      '--enable-gpu',
      '--use-angle=d3d11',
      '--disable-backgrounding-occluded-windows',
      '--disable-features=CalculateNativeWinOcclusion',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
    ],
  })
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  for (const f of ['art.js', 'world.js', 'wheel.js', 'wheel-chart.js']) {
    const path = folder + label + '-' + f
    if (existsSync(path))
      await page.route(url + f, (r) =>
        r.fulfill({ body: readFileSync(path), contentType: 'text/javascript' }),
      )
  }
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Profiler.enable')
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 })
  for (const key of process.argv[3] ? [process.argv[3]] : ['pair', 'single']) {
    const dual = key === 'pair'
    const from = dual ? 162 : 220,
      to = from + 240
    await page.goto(url + (dual ? 'wheel.html#break' : ''))
    if (dual) {
      await page.waitForFunction(() => window.duo?.ready)
      await page.selectOption('#speed', '1')
      await page.locator('#seek').evaluate((e) => {
        e.value = 100
        e.dispatchEvent(new Event('input'))
      })
    } else await page.waitForFunction(() => window.game)
    await page.bringToFront()
    await page.click('#play')
    await page.waitForFunction((t) => (window.duo?.tick ?? game.battle.tick) >= t, from)
    await cdp.send('Profiler.start')
    await page.waitForFunction((t) => (window.duo?.tick ?? game.battle.tick) >= t, to)
    const { profile } = await cdp.send('Profiler.stop')
    await page.click('#play')
    const self = {},
      inc = {},
      modules = {},
      parents = new Map()
    let sum = 0
    const nodes = new Map()
    for (const n of profile.nodes) {
      const f = n.callFrame
      const src = f.url.startsWith(url) ? f.url.slice(url.length).split('/').at(-1) : 'other'
      nodes.set(n.id, { src, name: (f.functionName || '?') + ' ' + src + ':' + (f.lineNumber + 1) })
      for (const id of n.children ?? []) parents.set(id, n.id)
    }
    const add = (a, k, v) => (a[k] = (a[k] || 0) + v)
    for (let i = 0; i < profile.samples.length; i++) {
      const id = profile.samples[i],
        d = profile.timeDeltas[i]
      sum += d
      add(self, nodes.get(id).name, d)
      add(modules, nodes.get(id).src, d)
      const path = new Set()
      for (let at = id; at; at = parents.get(at)) path.add(nodes.get(at).name)
      for (const f of path) add(inc, f, d)
    }
    const top = (v) =>
      Object.entries(v)
        .sort((a, b) => b[1] - a[1])
        .map(([name, n]) => [name, +((n * 100) / sum).toFixed(2)])
    const summary = {
      label,
      key,
      ms: sum / 1000,
      modules: top(modules),
      self: top(self),
      total: top(inc),
    }
    console.log(key, summary.modules.slice(0, 10), summary.self.slice(0, 12), summary.total.slice(0, 17))
    writeFileSync(folder + label + '-' + key + '-profile.json', JSON.stringify(summary, null, 2) + '\n')
    assert.deepEqual(errors, [])
  }
} finally {
  await browser?.close()
  host.close()
}
