import { chromium } from 'playwright'
import { serve } from '../../server.js'
import { once } from 'node:events'
import fs from 'node:fs'
import { shots } from './shots.mjs'
const dir = '.work/mocap/'
fs.mkdirSync(dir, { recursive: true })
const server = serve(0)
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
try {
  for (const version of ['old', 'new']) {
    if (process.argv.includes('--' + (version === 'old' ? 'new' : 'old'))) continue
    const page = await browser.newPage({ viewport: { width: 960, height: 640 } })
    page.on('pageerror', (e) => console.error(e.message))
    const html =
      '<style>body{margin:0}</style><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><canvas style="width:960px;height:640px"></canvas>'
    await page.route(url + '/probe*', (r) => r.fulfill({ contentType: 'text/html', body: html }))
    await page.goto(url + '/probe' + (version === 'old' ? '?legacyMotion' : ''))
    await page.evaluate(async () => {
      const { world } = await import('/world.js'),
        { init, ground } = await import('/sim.js'),
        { stepView, renderFraction } = await import('/view-motion.js')
      const w = world(document.querySelector('canvas'))
      let b
      window.frame = ([name, speed, angle], i) => {
        const follow = name === 'follow',
          close = name.startsWith('close')
        if (!i) {
          b = init(17)
          w.free()
        }
        const t = (speed ? 12 : follow ? 207 : 225) + i / 4
        while (b.tick < Math.ceil(t)) {
          if (speed)
            stepView(b, (state) => {
              state.tick++
              const u = state.units[0]
              const x = (k) => -34 + (speed * (k - 12)) / 20
              Object.assign(u, {
                px: x(state.tick - 1),
                x: x(state.tick),
                z: -7.5,
                pz: -7.5,
                a: 0,
                pa: 0,
                vx: speed,
                vz: 0,
                path: (state.tick * speed) / 20,
              })
            })
          else stepView(b)
        }
        const u = b.units[0],
          f = renderFraction(u, b, t)
        const x = u.px + (u.x - u.px) * f,
          z = u.pz + (u.z - u.pz) * f
        const sample = {
          ...b,
          units: b.units.map((v) => (v === u ? v : { ...v, hp: 0, dead: -200 })),
          mounts: b.mounts.map(() => null),
          arrows: [],
        }
        if (follow) {
          if (!i) {
            w.focus(u, sample.units)
            w.lens(1)
          }
        } else {
          const ax = close ? x + 0.12 : speed ? (angle ? -30.93 : -31.32) : -16.06,
            az = speed ? -7.5 : -6.91
          const y = ground(ax, az) + 0.99
          const dir = (speed ? 0 : -1.42) + angle,
            dist = close ? 3.65 : speed ? (angle ? 7.05 : 7.25) : 4.38
          w.controls.target.set(ax, y, az)
          w.camera.position.set(ax - dist * Math.sin(dir), y + 0.23, az + dist * Math.cos(dir))
        }
        w.draw(sample, t)
        return {
          jpg: w.renderer.domElement.toDataURL('image/jpeg', 0.94).split(',')[1],
          cam: [t, x, z, ...w.camera.position.toArray(), ...w.controls.target.toArray()],
        }
      }
    })
    for (const shot of shots) {
      const [name, , , count] = shot,
        cam = []
      const only = process.argv.find((a) => a.startsWith('--only='))
      if (only && !only.slice(7).split(',').includes(name)) continue
      const film = process.argv.includes('--film')
      for (const i of film
        ? Array.from({ length: count }, (_, i) => i)
        : [0, 20, 32, 40, 44, 48, 56, 68, 80, 96]) {
        const { jpg, cam: row } = await page.evaluate(([s, i]) => window.frame(s, i), [shot, i])
        fs.writeFileSync(
          dir + version + name + '-' + String(i).padStart(3, '0') + '.jpg',
          Buffer.from(jpg, 'base64'),
        )
        cam.push(row)
      }
      if (film) fs.writeFileSync(dir + version + name + '.json', JSON.stringify(cam))
    }
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
}
