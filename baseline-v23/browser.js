import { chromium } from 'playwright'
import { serve } from './server.js'
import { init, finish, report } from './sim.js'
import { plans } from './orders.js'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const server = serve(0),
  hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const v21 = process.argv.includes('--v21')
const headed = process.argv.includes('--headed')
const browser = await chromium.launch({
  channel: 'msedge',
  headless: !headed,
  args: ['--enable-gpu', '--use-angle=d3d11'],
})
try {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  let errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.goto('http://127.0.0.1:' + server.address().port)
  await p.waitForFunction(() => !!window.game)
  const info = await p.evaluate(() => {
    let gl = game.view.renderer.getContext()
    return {
      gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
    }
  })
  info.edge = browser.version()
  info.headed = headed
  console.log(info)
  let runs = []
  function low(frames) {
    const worst = frames
      .map((f) => f[0])
      .sort((a, b) => b - a)
      .slice(0, Math.ceil(frames.length * 0.01))
    return (1000 * worst.length) / worst.reduce((s, x) => s + x, 0)
  }
  function diagnostic(rows) {
    return {
      visibleFrames: rows.filter((x) => x[4] === 'visible').length,
      focusedFrames: rows.filter((x) => x[5]).length,
      drawMs: rows.reduce((a, f) => a + f[3], 0) / rows.length,
      intervalsOver100ms: rows.filter((x) => x[0] > 100).length,
    }
  }
  async function run(i, j, pause, speed) {
    await p.click('#reset')
    await p.selectOption('.red select', String(i))
    await p.selectOption('.blue select', String(j))
    await p.locator('#rates button').nth(speed).click()
    await p.waitForTimeout(900)
    await p.evaluate(() => {
      if (!window.sync) {
        const gl = game.view.renderer.getContext(),
          pixel = new Uint8Array(4)
        const orig = game.view.draw
        window.sync = true
        game.view.draw = (...args) => {
          const start = performance.now()
          orig(...args)
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
          const now = performance.now()
          window.samples.push([
            now - window.lastDraw,
            game.battle.tick,
            game.battle.units.filter((u) => u.hp).length,
            now - start,
            document.visibilityState,
            document.hasFocus(),
          ])
          window.lastDraw = now
        }
      }
      window.samples = []
      window.lastDraw = performance.now()
    })
    if (v21 || process.argv.includes('--m35'))
      await p.evaluate(() => {
        window.switches = []
        const auto = game.view.auto
        if (!auto.monitored) {
          auto.monitored = true
          const enable = auto.enable
          auto.enable = (on) => {
            window.switches.push([on, game.battle.tick, new Error().stack])
            enable(on)
          }
        }
      })
    await p.click('#play')
    if (pause) {
      await p.waitForFunction(() => game.battle.tick >= 36)
      await p.keyboard.press('Space')
      const t = await p.evaluate(() => game.battle.tick)
      await p.waitForTimeout(450)
      assert.equal(await p.evaluate(() => game.battle.tick), t)
      await p.locator('#rates button').nth(3).click()
      await p.click('#play')
    }
    if (!pause && speed === 1) {
      await p.waitForFunction(() => game.battle.tick >= 343)
      await p.click('#director')
      console.log(
        'director click',
        await p.evaluate(() => [game.view.auto.active, game.battle.tick, document.activeElement.id]),
        errors,
      )
      await p.waitForFunction(() => game.battle.tick >= 485)
      assert(
        await p.evaluate(() => game.view.auto.active),
        JSON.stringify([errors, await p.evaluate(() => window.switches)]),
      )
      if (i === 0 && runs.length === 0)
        await p.screenshot({
          path: v21
            ? 'poses-v21/director.jpg'
            : process.argv.includes('--m35')
              ? 'director-m35.jpg'
              : process.argv.includes('--m3')
                ? 'director-m3.jpg'
                : 'director-m1.jpg',
          quality: 94,
        })
      await p.click('#home')
      await p.locator('#rates button').nth(3).click()
    }
    await p.waitForFunction(() => game.battle.result, null, { timeout: 135000 })
    const actual = await p.evaluate(() => game.report())
    const expected = report(finish(init(17, plans[i], plans[j])))
    const frames = await p.evaluate(() => window.samples)
    let quality = await p.textContent('#quality')
    const sample = frames.filter((f) => f[1] >= 234 && f[1] < 334)
    let ms = sample.reduce((a, f) => a + f[0], 0) / sample.length
    const result = {
      i,
      j,
      pause,
      speed,
      quality,
      events: actual.events.length,
      eventsHash: hash(actual.events),
      stateHash: hash(actual),
      result: actual.result,
      frames: sample.length,
      low1: low(sample),
      firstEvent: actual.events[0][0],
      avgMs: ms,
      fps: 1000 / ms,
      p95: [...sample].map((f) => f[0]).sort((a, b) => a - b)[Math.floor(sample.length * 0.95)],
      alive: [sample[0][2], sample.at(-1)[2]],
    }
    if (v21) Object.assign(result, diagnostic(sample))
    const full = sample.filter((f) => f[2] === 100)
    if (full.length) {
      const ms100 = full.reduce((a, f) => a + f[0], 0) / full.length
      Object.assign(result, { ms100, fps100: 1000 / ms100, frames100: full.length, low100: low(full) })
    }
    if (!pause && speed === 1) {
      const tracking = frames.filter((f) => f[1] >= 370 && f[1] < 475)
      const avgMs = tracking.reduce((s, f) => s + f[0], 0) / tracking.length
      result.tracking = {
        frames: tracking.length,
        ...(v21 ? diagnostic(tracking) : {}),
        low1: low(tracking),
        avgMs,
        fps: 1000 / avgMs,
        p95: tracking.map((f) => f[0]).sort((a, b) => a - b)[Math.floor(tracking.length * 0.95)],
        alive: [tracking[0][2], tracking.at(-1)[2]],
      }
    }
    console.log(result)
    assert.equal(hash(actual.events), hash(expected.events))
    if (hash(expected) !== hash(actual)) {
      for (let u of expected.units)
        for (let k of Object.keys(u))
          if (hash([u[k]]) !== hash([actual.units[u.id][k]]))
            throw Error([u.id, k, u[k], actual.units[u.id][k]].join(' '))
    }
    assert.equal(hash(actual), hash(expected))
    runs.push(result)
    if (pause) {
      await p.click('#replay')
      await p.locator('#scrub').evaluate((el) => {
        el.value = 250
        el.dispatchEvent(new Event('input'))
      })
      await p.click('#back')
      assert.equal(await p.evaluate(() => game.battle.tick), 249)
      await p.click('#next')
      await p.locator('#groups0 button').first().click()
      await p.locator('#groups0 button').first().click()
      await p.screenshot({ path: v21 ? 'poses-v21/game-replay.jpg' : 'review.jpg', quality: 89 })
      const waitFile = p.waitForEvent('download')
      await p.click('#save')
      const file = await waitFile
      const saved = JSON.parse(readFileSync(await file.path(), 'utf8'))
      assert.equal(hash(saved.events), hash(expected.events))
      await p.click('#latest')
      assert.deepEqual(await p.evaluate(() => game.report()), expected)
      await p.click('#inspect')
    }
  }
  if (!process.argv.includes('--verify') || process.argv.includes('--performance')) {
    await run(0, 1, false, 1)
    await p.click('#quality')
    await run(0, 1, false, 1)
  }
  if (process.argv.includes('--performance')) {
    assert.deepEqual(errors, [])
    writeFileSync(
      v21
        ? 'performance-v21.json'
        : process.argv.includes('--m35')
          ? 'performance-m35.json'
          : process.argv.includes('--m3')
            ? 'performance-m3.json'
            : 'performance-m1.json',
      JSON.stringify({ info, runs }, null, 2),
    )
  } else {
    await run(0, 1, true, 1)
    await run(1, 0, false, 3)
    await run(3, 1, false, 3)
    await run(1, 1, false, 3)
    await run(0, 2, false, 3)
    await p.click('#reset')
    await p.click('#settings')
    await p.fill('#seed', '41')
    for (let k = 0; k < 5; k++) await p.fill('#u0' + k, '1')
    await p.click('#copy')
    await p.setInputFiles('#file', 'example.json')
    await p.click('#panel .primary')
    await p.waitForFunction(() => game.battle.seed === 41)
    assert.equal(await p.textContent('#b'), '6')
    await p.click('#play')
    await p.waitForFunction(() => game.battle.result, null, { timeout: 45000 })
    const custom = report(
      finish(init(41, JSON.parse(readFileSync('example.json', 'utf8')), plans[2], [1, 1, 1, 1, 1])),
    )
    assert.deepEqual(await p.evaluate(() => game.report()), custom)
    info.importTest = custom.result
    assert.deepEqual(errors, [])
    writeFileSync(
      v21 ? 'poses-v21/battles.json' : headed ? 'edge-window.json' : 'browser-results.json',
      JSON.stringify({ info, runs }, null, 2),
    )
  }
} finally {
  await browser.close()
  server.close()
}
