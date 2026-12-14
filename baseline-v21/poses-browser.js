import { chromium } from 'playwright'
import { serve } from './server.js'
import { clips } from './pose-scenes.js'
import { writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const server = serve(0)
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
const errors = [],
  results = [],
  sizes = []
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.goto('http://127.0.0.1:' + server.address().port + '/moves.html')
  await p.waitForFunction(() => document.querySelector('#chapter').textContent.length > 0)
  const time = () => p.locator('#scrub').inputValue().then(Number)
  const set = async (f) => {
    await p.locator('#scrub').evaluate((el, f) => {
      el.value = f
      el.dispatchEvent(new Event('input'))
    }, f)
    await repaint()
  }
  const repaint = () =>
    p.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  const capture = async (name) => {
    await repaint()
    const img = await p.screenshot({ path: 'poses-v21/stage-' + name + '.jpg', quality: 91 })
    return createHash('sha256').update(img).digest('hex')
  }
  for (const k of [1, 3, 0]) {
    await p.click('#roles button[value="' + k + '"]')
    for (const c of clips.filter((c) => c.k === k && c.id === undefined)) {
      await p.click('#modes button[value="' + c.name + '"]')
      await p.click('#impact')
      await repaint()
      assert.equal(await time(), 144)
      assert.equal(await p.textContent('#timing'), '接触时刻')
      assert.equal(await p.textContent('#chapter'), c.title)
      assert(p.url().endsWith('#' + c.name))
      const hashes = new Set()
      for (const quality of ['精细', '流畅']) {
        assert.equal(await p.textContent('#quality'), quality)
        for (const angle of [0, 1, 2]) {
          await p.click('[data-angle="' + angle + '"]')
          const h = await capture(c.name + '-' + (quality === '精细' ? 'high' : 'low') + angle)
          hashes.add(h)
        }
        await p.click('#quality')
      }
      assert.equal(hashes.size, 6)
      await p.keyboard.press('ArrowRight')
      await repaint()
      assert.equal(await time(), 145)
      await p.keyboard.press('ArrowLeft')
      await repaint()
      assert.equal(await time(), 144)
      await set(95)
      await p.click('#next')
      await repaint()
      assert.equal(await time(), 96)
      await p.click('#prev')
      await repaint()
      assert.equal(await time(), 95)
      results.push({ clip: c.name, screenshots: hashes.size, event: await p.textContent('#event') })
      console.log(c.name, hashes.size)
    }
  }
  await p.click('[data-angle="0"]')
  await p.click('#impact')
  await p.click('#modes button[value="shield"]')
  await p.waitForTimeout(155)
  assert.equal(await time(), 144)
  assert.equal(await p.textContent('#timing'), '接触时刻')
  await p.click('#modes button[value="open"]')
  await repaint()
  assert.equal(await time(), 144)
  await p.keyboard.press('h')
  const initial = await capture('orbit-start')
  await p.mouse.move(600, 385)
  await p.mouse.down()
  await p.mouse.move(759, 362, { steps: 12 })
  await p.mouse.up()
  await p.waitForTimeout(340)
  assert.notEqual(await capture('rotated'), initial)
  await p.mouse.wheel(0, -320)
  await p.waitForTimeout(220)
  assert.notEqual(await capture('zoomed'), initial)
  await p.keyboard.press('h')
  for (const v of ['.25', '.5', '1']) {
    await p.click('[data-rate="' + v + '"]')
    await set(60)
    await p.keyboard.press('Space')
    await p.waitForTimeout(520)
    await p.keyboard.press('Space')
    const n = await time()
    assert(Math.abs(n - 60 - 120 * Number(v) * 0.52) < 13)
    await p.waitForTimeout(120)
    assert.equal(n, await time())
  }
  await p.click('#restart')
  await p.waitForFunction(() => +document.querySelector('#scrub').value > 251)
  await p.waitForFunction(() => +document.querySelector('#scrub').value < 40)
  await p.click('#impact')
  for (const [width, height] of [
    [1920, 1080],
    [1280, 720],
    [1024, 640],
    [850, 500],
    [740, 400],
    [390, 844],
    [320, 568],
  ]) {
    await p.setViewportSize({ width, height })
    await p.click('[data-angle="0"]')
    await capture(width)
    sizes.push([width, height])
    const clipped = await p.locator('button,a').evaluateAll((els) =>
      els
        .filter((e) => {
          const r = e.getBoundingClientRect()
          if (!r.width) return false
          return (
            r.left < -0.2 ||
            r.right > innerWidth + 0.2 ||
            r.top < -0.2 ||
            r.bottom > innerHeight + 0.2 ||
            !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
          )
        })
        .map((e) => e.outerHTML.slice(0, 60)),
    )
    assert.deepEqual(clipped, [], width + ' viewport ' + clipped)
  }
  await p.setViewportSize({ width: 1280, height: 720 })
  await p.click('.tools a')
  await p.waitForFunction(() => !!window.game)
  await p.click('#help')
  const opened = p.waitForEvent('popup')
  await p.click('#panel a[href="moves.html"]')
  const child = await opened
  await child.waitForSelector('#impact')
  await child.close()
  assert.deepEqual(errors, [])
  writeFileSync(
    'poses-v21/browser.json',
    JSON.stringify({ edge: browser.version(), results, sizes, errors }, null, 2),
  )
  console.log('PASS stage playback, scrubbing, orbit, rate, loop, navigation and layout')
} finally {
  await browser.close()
  server.close()
}
