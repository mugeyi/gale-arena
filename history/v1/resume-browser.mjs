import { chromium } from 'playwright'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { serve } from './server.js'
import { make, encode } from './resume-trial.js'
import { step } from './sim.js'
import { restore } from './replay.js'
const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
const sha = (text) => createHash('sha256').update(text).digest('hex')
const before = read('resume-before.json'),
  current = read('resume-results.json')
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
  const proof = { browser: 'Edge ' + browser.version(), ui: [], runs: [], paths: 0, legacyPaths: 0 }
  await page.goto('http://127.0.0.1:' + server.address().port + '/')
  await page.waitForFunction(() => !!window.game)
  // Exercise the actual file picker, main.js save/download, import and single-step controls.
  async function upload(buffer) {
    await page.click('#settings')
    await page.setInputFiles('#panel #file', {
      name: 'resume.json',
      mimeType: 'application/json',
      buffer,
    })
    await page.waitForFunction(
      () => document.querySelector('#panel .primary')?.textContent === '复算战报',
    )
    await page.click('#panel .primary')
    await page.waitForSelector('#panel', { state: 'hidden' })
    await page.click('#latest')
  }
  async function verify(b) {
    const text = await page.evaluate(async () => {
      const { archive } = await import('./replay.js')
      const a = game.battle
      return JSON.stringify([archive(a), a.groups, a.passes])
    })
    const expected = JSON.stringify([JSON.parse(encode(b)), b.groups, b.passes])
    assert.equal(sha(text), sha(expected), 'UI vs Node at ' + b.tick)
    return sha(text)
  }
  for (const [name, end] of [
    ['pass3', 46],
    ['return-30', 102],
    ['merge', 392],
    ['straight', 46],
  ]) {
    const input = before.samples[name],
      cut = input.tick
    for (const side of [0, 1]) {
      const b = make(name, side)
      while (b.tick < cut - 1) step(b)
      await upload(Buffer.from(encode(b)))
      await page.click('#next')
      step(b)
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')])
      const bytes = readFileSync(await download.path())
      assert.equal(sha(bytes), sha(encode(b)))
      await upload(bytes)
      const imported = await verify(b)
      while (b.tick < end) {
        await page.click('#next')
        step(b)
        await verify(b)
      }
      const row = {
        name,
        side,
        cut,
        end,
        download: sha(bytes),
        imported,
        continued: await verify(b),
      }
      if (!side) {
        const old = restore(input).b
        await upload(Buffer.from(JSON.stringify(input)))
        await verify(old)
        while (old.tick < end) {
          await page.click('#next')
          step(old)
        }
        row.legacy = await verify(old)
      }
      proof.ui.push(row)
      console.log('UI', name, side, 'OK')
    }
  }
  // Independently run the full fixed-step trials inside Edge, including both sides.
  for (const [old, ref] of [
    [false, current],
    [true, before],
  ]) {
    for (const expected of ref.runs) {
      const { name, side } = expected
      const result = await page.evaluate(
        async (args) => {
          const { exercise } = await import('./resume-trial.js')
          return JSON.stringify(await exercise(...args))
        },
        [name, side, old],
      )
      const run = JSON.parse(result)
      assert.deepEqual(run, expected)
      const count = Object.keys(run.cuts).length
      proof[old ? 'legacyPaths' : 'paths'] += count
      proof.runs.push({
        name,
        side,
        old,
        cuts: Object.keys(run.cuts),
        arrival: run.arrival,
        allFieldsMatchNode: true,
        sha256: sha(result),
      })
      console.log(name, side, old ? 'legacy' : 'current', count, 'OK')
    }
  }
  assert.deepEqual(errors, [])
  writeFileSync('resume-web.json', JSON.stringify(proof, null, 2) + '\n')
  console.log(proof.browser, proof.paths, proof.legacyPaths, 'matched')
} finally {
  await browser?.close()
  server.close()
}
