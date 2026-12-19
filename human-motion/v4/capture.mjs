import { chromium } from 'playwright'
import fs from 'node:fs'
import { serve } from '../../server.js'
import { once } from 'node:events'
import { exchanges } from './exchanges.mjs'
const mix = process.argv.includes('--mixamo')
const combat = mix || process.argv.includes('--combat')
const dir = mix ? '.work/mix/live/' : combat ? '.work/combat/' : '.work/human4/'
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
  if (before && combat) {
    for (const item of ['company.js', 'motion.js', 'art.js', 'human-motion/v4/company.glb'])
      await page.route(url + '/' + item, (r) =>
        r.fulfill({
          path: dir + item.split('/').pop(),
          contentType: item.endsWith('.glb') ? 'model/gltf-binary' : 'text/javascript',
        }),
      )
  } else if (before)
    for (const name of ['art.js'])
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
    let wasWalking = false
    window.shot = (t, id = 36, angle = 0, solo = false, opponent = -1, combat = false, mix = false, walking = false) => {
      if (b.tick > Math.ceil(t) || wasWalking !== walking) b = init(17)
      wasWalking = walking
      if (walking) {
        while (b.tick < Math.ceil(t)) stepView(b, state => {
          const x = -34 + 1.35 * state.tick / 20
          state.tick++
          Object.assign(state.units[id], {
            px: x, x: x + 1.35 / 20, pz: -7.5, z: -7.5, pa: 0, a: 0,
            vx: 1.35, vz: 0, path: 1.35 * state.tick / 20,
          })
        })
      }
      while (b.tick < Math.ceil(t)) stepView(b)
      const u = b.units[id],
        f = renderFraction(u, b, t)
      const x = u.x * f + u.px * (1 - f),
        z = u.z * f + u.pz * (1 - f),
        y = ground(x, z) + (u.mounted ? 1.43 : 1.05)
      const dir =
        angle === 9 ? 0 : u.a + Math.atan2(Math.sin(u.pa - u.a), Math.cos(u.pa - u.a)) * (1 - f) + angle
      const distance =
        opponent >= 0
          ? 6.35
          : mix ? (u.mounted ? 5.6 : u.k === 1 ? 5.4 : 4.7) : combat
            ? u.mounted
              ? 5.18
              : u.k === 1
                ? 4.55
                : 3.98
            : !solo
              ? 8.2
              : u.mounted
                ? 4.9
                : u.k === 1
                  ? 4.65
                  : 3.9
      const offset = opponent >= 0 ? 1.41 : mix ? (u.k === 1 ? 0.7 : 0.27) : u.k === 1 ? 0.53 : 0.12
      w.controls.target.set(x + offset * Math.cos(u.a), y, z + offset * Math.sin(u.a))
      w.camera.position.set(
        x + offset * Math.cos(u.a) - distance * Math.sin(dir),
        y + (solo ? (mix && u.mounted && opponent < 0 && angle !== -0.34 ? 0.88 : 0.14) : 2.14),
        z + offset * Math.sin(u.a) + distance * Math.cos(dir),
      )

      motionSample(b, u, f)
      const units = solo
        ? b.units.map((other) =>
            other === u || other.id === opponent ? other : { ...other, ...(mix && { hp: 0 }), dead: -200 },
          )
        : b.units
      w.draw(
        solo
          ? {
              ...b,
              units,
              mounts: b.mounts.map((h) => (h.owner === id || h.owner === opponent ? h : null)),
              arrows: b.arrows.filter((a) => a.id === id),
            }
          : b,
        t,
      )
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
  if (process.argv.includes('--field')) {
    for (let i = 0; i < 180; i++)
      await capture('field-' + String(i).padStart(3, '0'), 210 + i / 2, 0, -0.5, false)
    console.log(await page.evaluate(() => window.stats()))
  }
  const clips = mix
    ? [...exchanges, ['walk',0,12,-0.7,108], ['run',0,95,0,100], ['bowRun',26,95,-0.8,80]]
    : combat
    ? exchanges
    : [
        ['walk', 5, 289],
        ['run', 18, 326],
        ['cut', 0, 226],
        ['pike', 14, 226],
        ['shoot', 26, 205],
        ['lance', 39, 259],
        ['sabre', 39, 309],
        ['horsebow', 43, 192],
        ['ride', 36, 49],
        ['guard', 0, 213],
        ['captain', 49, 70],
        ['fall', 4, 419],
      ]
  for (const [name, id, t, azimuth, frames] of clips) {
    if (process.argv.includes('--field')) break
    const only = process.argv.find((a) => a.startsWith('--only='))
    if (only && !only.slice(7).split(',').includes(name)) continue
    const angles = combat
      ? [mix ? ({ bow: -3.32, archA: 0.36, mountedA: 0.34 }[name] ?? azimuth) : azimuth]
      : process.argv.includes('--all')
        ? [0, -Math.PI / 4, -Math.PI / 2, Math.PI / 2]
        : [0]
    for (const [j, a] of angles.entries()) {
      if (before && j) continue
      for (const i of film ? Array.from({ length: frames ?? 100 }, (_, j) => j) : [0, 20, 40, 48, 60, 80])
        await capture(
          prefix + name + j + '-' + String(i).padStart(3, '0'),
          t + i / 4,
          id,
          a,
          true,
          name === 'charge' ? 94 : -1,
          combat,
          mix,
          mix && name === 'walk',
        )
    }
  }
} finally {
  await browser.close()
  server.close()
}
