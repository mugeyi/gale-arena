import { chromium } from 'playwright'
import { serve } from './server.js'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { restore } from './replay.js'
import { report } from './sim.js'
const v21 = process.argv.includes('--v21')
const background = process.argv.includes('--headless')
const server = serve(0)
const browser = await chromium.launch({
  channel: 'msedge',
  headless: background,
  args: ['--enable-gpu', '--use-angle=d3d11'],
})
try {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  if (v21 && !background) await p.bringToFront()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.goto('http://127.0.0.1:' + server.address().port)
  await p.click('#settings')
  await p.selectOption('#slopes', '1')
  await p.fill('#seed', '901')
  await p.click('#panel .primary')
  await p.selectOption('.red select', '11')
  await p.selectOption('.blue select', '0')
  const data = await p.evaluate(() => {
    const v = game.view,
      gl = v.renderer.getContext(),
      draw = v.draw,
      pixel = new Uint8Array(4)
    window.samples = []
    let previous = performance.now()
    v.draw = (...a) => {
      const begin = performance.now()
      draw(...a)
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      const t = performance.now(),
        b = game.battle
      samples.push([
        b.tick,
        t - previous,
        b.units.filter((u) => u.hp).length,
        v.renderer.info.render.triangles,
        t - begin,
        document.visibilityState,
        document.hasFocus(),
      ])
      previous = t
    }
    return {
      gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
    }
  })
  await p.click('#lens')
  await p.click('#play')
  const until = async (t) => {
    await p.waitForFunction((n) => game.battle.tick >= n || game.battle.result, t, { timeout: 90000 })
    if (v21) console.log(t, await p.evaluate(() => samples.at(-1)))
  }
  await until(234)
  await p.click('#lens')
  await until(320)
  await p.evaluate(() => game.view.focus(game.battle.units[5], game.battle.units))
  await until(530)
  await p.click('#home')
  await p.locator('#rates button').nth(3).click()
  await until(1204)
  const expected = restore(JSON.parse(readFileSync('trend-901.json'))).b
  assert.deepEqual(await p.evaluate(() => game.report()), report(expected))
  const samples = await p.evaluate(() => window.samples)
  function windowStats(start, end) {
    const list = samples.filter(([tick]) => tick >= start && tick < end)
    const times = list.map((row) => row[1]).sort((a, b) => b - a)
    const mean = (t) => t.reduce((a, b) => a + b, 0) / t.length
    return {
      start,
      end,
      frames: list.length,
      alive: [list[0][2], list.at(-1)[2]],
      avgMs: mean(times),
      fps: 1000 / mean(times),
      low1: 1000 / mean(times.slice(0, Math.ceil(times.length * 0.01))),
      maxTriangles: Math.max(...list.map((r) => r[3])),
      p95: times[Math.floor(times.length * 0.05)],
      maxMs: times[0],
      drawMs: mean(list.map((x) => x[4])),
      maxDrawMs: Math.max(...list.map((x) => x[4])),
      visibleFrames: list.filter((x) => x[5] === 'visible').length,
      focusedFrames: list.filter((x) => x[6]).length,
      intervalsOver100ms: times.filter((t) => t > 100).length,
    }
  }
  assert.deepEqual(errors, [])
  const result = {
    ...data,
    quality: await p.textContent('#quality'),
    edge: browser.version(),
    headed: !background,
    riders: windowStats(120, 220),
    crowd: windowStats(410, 510),
    events: expected.events.length,
    tick: expected.tick,
  }
  console.log(result)
  writeFileSync(
    v21
      ? background
        ? 'poses-v21/close-headless.json'
        : 'performance-v21-close.json'
      : process.argv.includes('--m35')
        ? 'performance-motion-close.json'
        : 'performance-close.json',
    JSON.stringify(result, null, 2),
  )
} finally {
  await browser.close()
  server.close()
}
