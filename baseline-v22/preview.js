import { chromium } from 'playwright'
import { serve } from './server.js'
const server = serve(0)
const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: ['--enable-gpu', '--use-angle=d3d11'],
})
try {
  const p = await browser.newPage({ viewport: { width: 1536, height: 864 } })
  p.on('pageerror', console.log)
  p.on('console', (m) => console.log(m.text().slice(0, 1600)))
  await p.goto('http://127.0.0.1:' + server.address().port)
  await p.waitForFunction(() => !!window.game, null, { timeout: 10000 })
  await p.waitForTimeout(1100)
  console.log(
    await p.evaluate(() => {
      let gl = game.view.renderer.getContext()
      return [
        gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
        game.view.renderer.info.render,
      ]
    }),
  )
  await p.screenshot({ path: 'overview.jpg', quality: 90 })
  await p.locator('.red .chief').click()
  await p.waitForTimeout(600)
  await p.screenshot({ path: 'near.jpg', quality: 90 })
  await p.keyboard.press('f')
  await p.locator('#rates button').nth(3).click()
  await p.click('#play')
  await p.waitForFunction(() => game.battle.tick >= 350)
  await p.keyboard.press('Space')
  await p.screenshot({ path: 'clash.jpg', quality: 92 })
  await p.locator('.red button').nth(1).click()
  await p.keyboard.press('h')
  await p.waitForTimeout(300)
  await p.screenshot({ path: 'combat.jpg', quality: 92 })
} finally {
  await browser.close()
  server.close()
}
