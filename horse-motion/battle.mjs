import { chromium } from 'playwright'
import fs from 'node:fs'
import { serve } from '../server.js'
import { once } from 'node:events'
const dir = '.work/horse-v3/'
const film = process.argv.includes('--film')
const server = serve(0)
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } })
  const legacy = process.argv.includes('--legacy')
  if (legacy)
    await page.route(url + '/art.js', async (r) => {
      const res = await r.fetch()
      await r.fulfill({
        response: res,
        body: (await res.text()).replace('await prepareHorses()', 'null'),
      })
    })
  page.on('pageerror', (e) => console.error(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 400))
  })
  page.on('response', (r) => {
    if (r.status() >= 400) console.error(r.url())
  })
  await page.route(url + '/probe', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<style>*{margin:0}</style><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><canvas style="width:960px;height:640px"></canvas>',
    }),
  )
  await page.goto(url + '/probe')
  const gpu = await page.evaluate(async () => {
    const { world } = await import('/world.js'),
      { init, ground } = await import('/sim.js'),
      { stepView, renderFraction } = await import('/view-motion.js')
    const w = world(document.querySelector('canvas'))
    w.free()
    const gl = w.renderer.getContext(),
      ext = gl.getExtension('WEBGL_debug_renderer_info')
    let b = init(17)
    window.shot = (t, id = 36, angle = 0, solo = false) => {
      if (b.tick > Math.ceil(t)) b = init(17)
      while (b.tick < Math.ceil(t)) stepView(b)
      const u = b.units[id],
        f = renderFraction(u, b, t)
      const x = u.x * f + u.px * (1 - f),
        z = u.z * f + u.pz * (1 - f),
        y = ground(x, z) + 1.44
      const dir = (u.pa ?? u.a) * (1 - f) + u.a * f + angle
      w.controls.target.set(x, y, z)
      w.camera.position.set(x - 4.8 * Math.sin(dir), y + 0.14, z + 4.8 * Math.cos(dir))
      if (id === 0) {
        w.controls.target.set(-40, 1, 11)
        w.camera.position.set(-32, 6, 19)
      }
      const units = solo ? b.units.map((other) => (other === u ? u : { ...other, dead: -200 })) : b.units
      w.draw(solo ? { ...b, units } : b, t)
      return w.renderer.domElement.toDataURL('image/jpeg', 0.94).split(',')[1]
    }
    window.stats = () => w.renderer.info.render
    window.bench = () => {
      const sample = init(17)
      while (sample.tick < 55) stepView(sample)
      w.controls.target.set(0, 1, 0)
      w.camera.position.set(16, 21, 38)
      const taken = [],
        pixel = new Uint8Array(4)
      const crowd = Array.from({ length: 100 }, (_, i) => {
        const o = sample.units[36],
          x = ((i % 10) - 5) * 3.8,
          z = (Math.floor(i / 10) - 5) * 2.5
        return { ...o, id: i, x, z, px: x - 0.29, pz: z, a: 0, pa: 0, vx: 5.8, vz: 0, team: 0, aim: null }
      })
      const state = { ...sample, units: crowd, events: [], mounts: [] }
      for (let i = 0; i < 38; i++) {
        const start = performance.now()
        w.draw(state, 54 + i / 38)
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
        if (i >= 8) taken.push(performance.now() - start)
      }
      taken.sort((a, b) => a - b)
      return {
        medianMs: taken[15],
        p95Ms: taken[28],
        ...window.stats(),
        img: w.renderer.domElement.toDataURL('image/jpeg', 0.94).split(',')[1],
      }
    }
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  })
  console.log(gpu)
  const capture = async (name, ...args) => {
    const img = await page.evaluate((a) => window.shot(...a), args)
    fs.writeFileSync(dir + name + '.jpg', Buffer.from(img, 'base64'))
  }
  if (process.argv.includes('--home')) {
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(url)
    await page.waitForFunction(() => document.querySelector('canvas')?.width > 350)
    await page.waitForTimeout(1200)
    await page.screenshot({ path: dir + 'home.jpg' })
    await page.keyboard.press('Space')
    await page.getByText('暂停',{exact:true}).first().waitFor({timeout:6000})
    await page.waitForTimeout(2700)
    await page.screenshot({ path: dir + 'playing.jpg' })
    console.log('home', await page.title(), errors)
    if (errors.length) throw Error('Home page error')
  } else if (process.argv.includes('--bench')) {
    const { img, ...result } = await page.evaluate(() => window.bench())
    fs.writeFileSync(dir + 'crowd.jpg', Buffer.from(img, 'base64'))
    console.log(result)
    fs.writeFileSync(
      dir + 'bench.json',
      JSON.stringify({ gpu, browser: browser.version(), ...result }, null, 2),
    )
  } else if (film) {
    for (const [tag, start, id, angle, solo, count, rate] of legacy
      ? [['old', 50, 36, 0, true, 108, 90]]
      : [
          ['ride', 50, 36, 0, true, 108, 90],
          ['archer', 40, 43, -0.6, true, 72, 30],
          ['group', 40, 0, 0, false, 96, 30],
        ]) {
      for (let i = 0; i < count; i++)
        await capture(tag + String(i).padStart(3, '0'), start + (i * 20) / rate, id, angle, solo)
    }
  } else {
    for (const [i, params] of [
      [1, [53, 36, 0, true]],
      [2, [59, 36, -0.6, true]],
      [3, [61, 43, 0.2, true]],
      [4, [86, 49, 0, true]],
      [5, [60, 0]],
      [6, [60, 36]],
    ])
      await capture('probe' + i, ...params)
  }
  if (!process.argv.includes('--home')) console.log(await page.evaluate(() => window.stats()))
} finally {
  await browser.close()
  server.close()
}
