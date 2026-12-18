import { chromium } from 'playwright'
import fs from 'node:fs'
import { serve } from '../server.js'
import { once } from 'node:events'
const dir = '.work/motion3/'
fs.mkdirSync(dir, { recursive: true })
const before = process.argv.includes('--before')
const film = process.argv.includes('--film')
const server = serve(0)
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } })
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
  if (before)
    for (const name of ['art.js', 'footwork.js', 'horse-clock.js'])
      await page.route(url + '/' + name, (r) =>
        r.fulfill({ path: dir + name, contentType: 'text/javascript' }),
      )
  await page.goto(url + '/probe')
  const gpu = await page.evaluate(async () => {
    const { world } = await import('/world.js'),
      { init, ground } = await import('/sim.js'),
      { stepView, renderFraction, motionSample } = await import('/view-motion.js')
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
        y = ground(x, z) + (u.mounted ? 1.43 : 0.93)
      const dir =
        angle === 9 ? 0 : u.a + Math.atan2(Math.sin(u.pa - u.a), Math.cos(u.pa - u.a)) * (1 - f) + angle
      const distance = u.mounted ? 4.68 : 3.12
      w.controls.target.set(x, y, z)
      w.camera.position.set(x - distance * Math.sin(dir), y + 0.14, z + distance * Math.cos(dir))

      motionSample(b, u, f)
      const units = solo ? b.units.map((other) => (other === u ? u : { ...other, dead: -200 })) : b.units
      w.draw(solo ? { ...b, units } : b, t)
      return w.renderer.domElement.toDataURL('image/jpeg', 0.94).split(',')[1]
    }
    window.stats = () => w.renderer.info.render
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  })
  console.log(gpu)
  const capture = async (name, ...args) => {
    const img = await page.evaluate((a) => window.shot(...a), args)
    fs.writeFileSync(dir + name + '.jpg', Buffer.from(img, 'base64'))
  }
  const prefix = process.argv.includes('--before') ? 'old' : 'new'
  for (const [name, id, t, angle] of [
    ['walk', 5, 289, 0],
    ['march', 0, 35, 0],
    ['step', 28, 68, -0.55],
    ['run', 18, 326, 0],
    ['turn', 31, 517, 9],
    ['ride', 36, 49, 0],
    ['bow', 43, 40, -0.46],
    ['seat', 49, 70, 0],
  ]) {
    if (process.argv.includes('--run') && !['run', 'turn'].includes(name)) continue
    for (const i of film ? Array.from({ length: 90 }, (_, j) => j) : [0, 15, 30, 45, 60, 75])
      await capture(prefix + name + String(i).padStart(3, '0'), t + i / 4, id, angle, true)
  }
} finally {
  await browser.close()
  server.close()
}
