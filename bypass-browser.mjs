import { chromium } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { run } from './bypass-trial.js'
import { report } from './sim.js'
import { serve } from './server.js'
import { once } from 'node:events'
const reference = JSON.parse(readFileSync('bypass-results.json', 'utf8')).cases
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const server = serve(0)
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({
    channel: 'msedge',
    args: ['--enable-gpu', '--use-angle=d3d11'],
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  const proof = { browser: 'Edge ' + browser.version(), screens: [], runs: [] }
  await page.goto('http://127.0.0.1:' + server.address().port + '/bypass.html')
  await page.waitForFunction(() => !!window.bypassSnapshot)
  await page.screenshot({ path: 'bypass-side.jpg', quality: 90 })
  await page.click('#play')
  await page.waitForFunction(() => +document.querySelector('#time').value >= 79)
  await page.click('#play')
  await page.click('#back')
  await page.click('#next')
  for (const side of [0, 1]) {
    if (side) await page.selectOption('#team', { index: side })
    const frames = [true, false].map((flag) => run('pass3', side, flag, null, true).tape)
    for (const t of [0, 1, 12, 40, 45, 57, 74, 94, 150, 600, 2399, 83, 2399]) {
      if ([0, 57, 83].includes(t))
        await page.locator('#time').evaluate((el, n) => {
          el.value = n
          el.dispatchEvent(new Event('input'))
        }, t)
      else await page.click('[data-t="' + t + '"]')
      const states = await page.evaluate(() => window.bypassSnapshot())
      assert.deepEqual(
        states.map(sha),
        frames.map((f) => sha(report(f.seek(t)))),
      )
      proof.screens.push([side, t, ...states.map(sha)])
      if (!side && t === 150) await page.screenshot({ path: 'bypass-arrival.jpg', quality: 90 })
      if (!side && t === 40) {
        for (const id of ['follow', 'wall', 'all']) {
          const el = page.locator('[data-view="' + id + '"]')
          await el.click()
          assert.equal(await el.getAttribute('aria-pressed'), 'true')
          if (id === 'wall') await page.screenshot({ path: 'bypass-wall.jpg', quality: 90 })
        }
      }
    }
    assert.deepEqual(await page.locator('.stable').allTextContents(), ['未到位', '第 150 步'])
  }
  console.log('PASS visible replays', proof.screens.length)
  for (const [name, pair] of Object.entries(reference)) {
    for (const side of [0, 1]) {
      const paths = await page.evaluate(
        async ([name, side]) => {
          const { run } = await import('./bypass-trial.js')
          const { state } = await import('./rank-trial.js')
          const { report, step } = await import('./sim.js')
          const hash = async (text) =>
            Array.from(
              new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
              (x) => x.toString(16).padStart(2, '0'),
            ).join('')
          const out = []
          for (const flag of [true, false]) {
            const path = []
            const save = (b) => path.push(JSON.stringify([state(b, side), state(b, 1 - side)]))
            const { b } = run(name, side, flag, save)
            const windowHash = await hash(JSON.stringify(report(b)))
            step(b)
            save(b)
            out.push([await hash(path.join('')), windowHash, await hash(JSON.stringify(report(b)))])
          }
          return out
        },
        [name, side],
      )
      assert.deepEqual(
        paths,
        [pair.before, pair.current].map((r) => [
          r.path,
          side ? r.blueHash : r.hash,
          side ? r.blueTerminal : r.terminal,
        ]),
        name + ' ' + side,
      )
      proof.runs.push([name, side, paths])
    }
    console.log('PASS', name)
  }
  assert.deepEqual(errors, [])
  writeFileSync('bypass-web.json', JSON.stringify(proof, null, 2) + '\n')
  console.log(proof.browser, proof.runs.length * 2, 'runs passed')
} finally {
  await browser?.close()
  server.close()
}
