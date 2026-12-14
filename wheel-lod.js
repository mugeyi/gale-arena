// Compare two rendered views of identical moments. Test only the actual live
// geometry against its original projection, never compare a prepared 2D substitute.
import { chromium } from 'playwright'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { writeFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { serve } from './server.js'
import { init, report, step } from './sim.js'
const dir = 'mounts-v24/control/'
const variants = process.argv.length > 3 ? process.argv.slice(2, 4) : ['with', 'lod']
const stamp = (x) => createHash('sha256').update(x).digest('hex')
const path = (v, k) => dir + v + '-' + k
const jobs = [
  ['approach', 180, true, 110, 36],
  ['contact', 240, true, 80, 36],
  ['open', 270, false, 75, 44],
  ['nearLimit', 270, true, 48, 43],
  ['rush', 290, false, 33, 43],
  ['close', 290, true, 6, 43],
  ['turn', 380, true, 59, 38],
  ['foot', 760, true, 7, 43],
  ['sunset', 800, false, 78, 38],
  ['again', 240, true, 80, 36],
].map(([name, t, high, d, id]) => ({ name, t, high, d, id }))
const host = serve(0)
await once(host, 'listening')
const url = 'http://127.0.0.1:' + host.address().port + '/'
const captures = new Map()
const errors = [],
  rows = []
let browser
try {
  browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
  for (const [ix, v] of variants.entries()) {
    const p = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
    p.on('pageerror', (err) => errors.push(err.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await p.route(url + '**', (route) => {
      const name = route.request().url().slice(url.length)
      if (!name)
        return route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><canvas></canvas>',
        })
      if (name === 'art.js' || name === 'world.js')
        return route.fulfill({ contentType: 'text/javascript', body: readFileSync(path(v, name)) })
      return route.continue()
    })
    await p.goto(url)
    await p.evaluate(async () => {
      const [{ world }, { init, report, ground }, { stepView }, T] = await Promise.all([
        import('./world.js'),
        import('./sim.js'),
        import('./view-motion.js'),
        import('three'),
      ])
      const view = world()
      view.free()
      view.controls.enableDamping = false
      const r = view.renderer
      let scene, b
      const draw = r.render.bind(r)
      r.render = (s, c) => {
        scene = s
        draw(s, c)
      }
      const mask = new T.ShaderMaterial({
        toneMapped: false,
        vertexShader: `
     void main(){gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);}
     `,
        fragmentShader: 'void main(){gl_FragColor=vec4(1.0);}',
      })
      const hash = async (data) =>
        Array.from(
          new Uint8Array(
            await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data))),
          ),
          (n) => n.toString(16).padStart(2, '0'),
        ).join('')
      window.shot = async ({ name, t, high, d, id }) => {
        if (!b || b.tick > t) b = init(17)
        while (b.tick < t) stepView(b)
        const state = await hash(report(b))
        const u = b.units[id],
          h = ground(u.x, u.z) + 1.35
        const { camera, controls } = view
        view.quality(high)
        const x = d < 50 ? u.x : 0,
          z = d < 50 ? u.z : 0
        controls.target.set(x, d < 50 ? h : 2.3, z)
        camera.position.set(x, d < 50 ? h + 0.32 * d : 2.3 + 0.46 * d, z + 0.9 * d)
        controls.update()
        for (let i = 0; i < 3; i++) view.draw(b, t)
        const calls = r.info.render.calls,
          triangles = r.info.render.triangles
        const image = r.domElement.toDataURL('image/png')
        const flags = []
        const instances = []
        let meshTris = 0
        scene.traverse((o) => {
          if (!o.isMesh && !o.isLine && !o.isSprite && !o.isPoints) return
          if (!o.isInstancedMesh || !o.name || !o.count) {
            flags.push([o, o.visible])
            o.visible = false
            return
          }
          for (let i = 0; i < o.count; i++)
            instances.push(o.name + ':' + o.instanceMatrix.array.subarray(16 * i, 16 * (i + 1)).join(','))
          meshTris += ((o.geometry.index?.count ?? o.geometry.attributes.position.count) * o.count) / 3
        })
        const shadows = r.shadowMap.enabled
        r.shadowMap.enabled = false
        scene.overrideMaterial = mask
        draw(scene, camera)
        const shape = r.domElement.toDataURL('image/png')
        scene.overrideMaterial = null
        r.shadowMap.enabled = shadows
        for (const [o, visible] of flags) o.visible = visible
        if (state !== (await hash(report(b)))) throw Error('renderer changed a battle')
        return {
          image,
          shape,
          state,
          transforms: await hash(instances.sort()),
          parts: instances.length,
          meshTris,
          calls,
          triangles,
        }
      }
      window.diff = async ([a, b]) => {
        async function samples(uri) {
          const img = new Image()
          img.src = uri
          await img.decode()
          const c = new OffscreenCanvas(img.width, img.height)
          const ctx = c.getContext('2d')
          ctx.drawImage(img, 0, 0)
          return ctx.getImageData(0, 0, img.width, img.height).data
        }
        const [ac, bc, am, bm] = await Promise.all([a.image, b.image, a.shape, b.shape].map(samples))
        let inside = 0,
          union = 0,
          lost = 0,
          added = 0,
          delta = 0,
          all = 0,
          bright = 0
        for (let i = 0; i < am.length; i += 4) {
          const p = am[i] > 127,
            q = bm[i] > 127
          const gap =
            (Math.abs(ac[i] - bc[i]) +
              Math.abs(ac[i + 1] - bc[i + 1]) +
              Math.abs(ac[i + 2] - bc[i + 2])) /
            3
          all += gap
          if (!p && !q) continue
          if (p && q) inside++
          if (p && !q) lost++
          if (q && !p) added++
          union++
          delta += gap
          if (gap > 30) bright++
        }
        const f = (v) => +v.toFixed(4)
        return {
          inside,
          union,
          lost,
          added,
          overlap: f(inside / union),
          perPixel: f(all / (am.length / 4)),
          onActor: f(delta / union),
          bright: f(bright / union),
        }
      }
    })
    let b
    for (const job of jobs) {
      if (!b || b.tick > job.t) b = init(17)
      while (b.tick < job.t) step(b)
      const capture = await p.evaluate((job) => window.shot(job), job)
      assert.equal(capture.state, stamp(JSON.stringify(report(b))))
      const { image, shape, ...metrics } = capture
      if (!ix) {
        captures.set(job.name, capture)
      } else {
        const a = captures.get(job.name)
        const { image: prior, shape: before, ...old } = a
        const delta = await p.evaluate(
          (args) => window.diff(args),
          [
            { image: prior, shape: before },
            { image, shape },
          ],
        )
        assert.equal(old.transforms, metrics.transforms, job.name + ' instance poses')
        assert(delta.union > 1000)
        console.log(job.name, old.meshTris, metrics.meshTris, delta.overlap, delta.onActor, delta.bright)
        rows.push({ ...job, old, metrics, delta })
      }
      if (['nearLimit', 'contact', 'rush', 'close', 'foot'].includes(job.name))
        writeFileSync(path(v, job.name + '.png'), Buffer.from(image.split(',')[1], 'base64'))
    }
    await p.close()
  }
  assert.deepEqual(errors, [])
  const source = Object.fromEntries(
    variants.map((v) => [v, ['world.js', 'art.js'].map((k) => stamp(readFileSync(path(v, k))))]),
  )
  writeFileSync(
    dir + variants.join('-') + '-geometry.json',
    JSON.stringify({ edge: browser.version(), source, rows, errors }, null, 2) + '\n',
  )
  assert.deepEqual(rows[1].metrics, rows.at(-1).metrics)
  assert(rows.every((r) => r.delta.overlap > 0.95))
  console.log('PASS positions and silhouettes')
} finally {
  await browser?.close()
  host.close()
}
