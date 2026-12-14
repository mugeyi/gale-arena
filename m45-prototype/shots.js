import { chromium } from 'playwright'
import { serve } from './serve.mjs'
import { build, dir } from './build.mjs'
build()
const server = await serve(0),
  browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  for (const i of process.argv.slice(2)) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
    page.on('pageerror', (e) => console.log(e.message, e.stack))
    page.on('response', (v) => {
      if (v.status() >= 400) console.log(v.status(), v.url())
    })
    await page.goto('http://127.0.0.1:' + server.address().port + '/#' + i)
    await page.waitForFunction(() => window.plateReady, null, { timeout: 17000 })
    await page.screenshot({ path: dir + 'scene-' + i + '.jpg', quality: 92 })
    console.log(i, await page.locator('#title').textContent())
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
}
