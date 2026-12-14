import { chromium } from 'playwright'
import { serve } from './server.js'
import { once } from 'node:events'
import { mountChapters } from './mount-scenes.js'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const dir = 'mounts-v24/' + (process.argv[2] ?? 'stage')
mkdirSync(dir, { recursive: true })
const server = serve(0)
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  p.on('pageerror', (err) => errors.push(err.message))
  p.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.log(m.text())
    }
  })
  const root = 'http://127.0.0.1:' + server.address().port
  await p.goto(root + '/moves.html#unseat')
  await p.waitForSelector('#roles button', { timeout: 20000 })
  await p.evaluate(() => document.querySelector('#impact').click())
  const grab = async (name, ui = false) => {
    await p.evaluate((ui) => {
      document.body.classList.toggle('clean', !ui)
    }, ui)
    await p.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    )
    await p.screenshot({ path: dir + '/' + name + '.jpg', quality: 91 })
  }
  const items = []
  for (const c of mountChapters()) {
    await p.evaluate((c) => {
      const q = (s) => document.querySelector(s)
      q('#roles [value="' + 6 + '"]').click()
      q('#modes [value="' + c.name + '"]').click()
      q('[data-angle="0"]').click()
      q('#impact').click()
    }, c)
    await grab(c.name + '-ui', true)
    const at = async (n) => {
      await p.waitForFunction((n) => +document.querySelector('#scrub').value === n, n)
    }
    await at(c.before)
    await p.click('#prev')
    await at(c.before - 1)
    await p.click('#next')
    await at(c.before)
    await p.click('#quality')
    await grab(c.name + '-low', true)
    assert.equal(await p.textContent('#quality'), '流畅')
    await at(c.before)
    await p.click('#quality')
    await p.click('#cue')
    await at(c.cueFrame)
    await p.click('#impact')
    await at(c.before)
    const capture = [
      [c.exit - 1, 0],
      [c.exit, 0],
      [c.exit + 4, 0],
      [c.exit + 8, 0],
      [c.exit + 11, 0],
      [c.exit + 15, 0],
      [c.exit + 18, 0],
      [c.exit + 23, 0],
      [c.exit + 27, 0],
      [c.tick, 0],
      [c.tick, 1],
      [c.tick, 3],
      [c.exit + 11, 2],
    ]
    if (c.up) capture.push([c.up, 0], [c.up - 3, 1])
    if (c.name === 'groundbow') capture.push([c.tick - 5, 0], [c.tick - 1, 1])
    for (const [tick, angle] of capture) {
      const key = c.name + '-' + tick + '-' + angle
      if (items.find((i) => i.key === key)) continue
      await p.evaluate(
        ([tick, c, angle]) => {
          document.querySelector('[data-angle="' + angle + '"]').click()
          const range = document.querySelector('#scrub')
          range.value = (tick - c.from) * 6
          range.dispatchEvent(new Event('input'))
        },
        [tick, c, angle],
      )
      await grab(key)
      items.push({ key, tick, angle, role: c.k })
    }
    await p.evaluate(() => document.body.classList.remove('clean'))
    console.log(c.name, 'frames', items.length)
  }
  const sizes = []
  await p.evaluate(() => document.querySelector('#modes [value=sidearm]').click())
  for (const [width, height] of [
    [1920, 1080],
    [1366, 768],
    [1024, 768],
    [860, 580],
    [768, 520],
    [520, 820],
    [390, 844],
    [360, 720],
    [320, 580],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height })
    await grab('compact-' + width, true)
    const fit = await p.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect(),
        style = (s) => getComputedStyle(document.querySelector(s))
      const left = box('.back'),
        right = box('.tools'),
        bar = box('#roles')
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        left: bar.left - left.right,
        right: style('.tools').display === 'none' ? null : right.left - bar.right,
        track: box('.jump').right - innerWidth,
        angles: box('#angles').right - innerWidth,
      }
    })
    sizes.push({ width, ...fit })
  }
  console.log(sizes)
  writeFileSync(
    dir + '/summary.json',
    JSON.stringify({ version: browser.version(), items, sizes, errors }, null, 2) + '\n',
  )
  assert.deepEqual(errors, [])
  assert(
    sizes.every(
      (s) =>
        s.overflow === 0 &&
        s.left >= 0 &&
        (s.right === null || s.right >= 0) &&
        s.track <= 0 &&
        s.angles <= 0,
    ),
  )
  assert(items.length >= 34)
} finally {
  await browser?.close()
  server.close()
}
