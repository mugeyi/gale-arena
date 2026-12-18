import { chromium } from 'playwright'
import fs from 'node:fs'
import { serve } from '../../server.js'
import { once } from 'node:events'
const server = serve(0)
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } })
  await page.route(url + '/stress', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<style>*{margin:0}</style><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>',
    }),
  )
  await page.goto(url + '/stress')
  const image = await page.evaluate(async () => {
    const T = await import('three'),
      { prepareCompany } = await import('/company.js'),
      { clone } = await import('three/addons/utils/SkeletonUtils.js')
    const source = await prepareCompany()
    const renderer = new T.WebGLRenderer({ antialias: true })
    renderer.setSize(1500, 1000)
    renderer.setClearColor(0x283743)
    renderer.autoClear = false
    renderer.clear()
    const camera = new T.OrthographicCamera(-1.16, 1.16, 1.16, -1.16, 0.01, 20)
    const s = new T.Scene()
    s.add(new T.HemisphereLight(0xfff7ed, 0xb7c7d9, 1.6))
    const light = new T.DirectionalLight(0xffedd4, 2.3)
    light.position.set(3, 6, 4)
    s.add(light)
    for (const [i, [name, t]] of [
      ['Idle', 0.2],
      ['Guard', 0.22],
      ['Run', 0.45],
      ['Cut', 0.24],
      ['Thrust', 0.56],
      ['Loose', 0.66],
    ].entries()) {
      const root = clone(source.root)
      s.add(root)
      root.getObjectByName('hood1').visible = i === 5
      root.getObjectByName('sallet1').visible = i !== 5
      const mixer = new T.AnimationMixer(root)
      for (const suffix of ['/base', '/upper'])
        mixer.clipAction(source.clips[name + suffix]).play().time = t
      mixer.update(0)
      root.updateMatrixWorld(true)
      function turn(n, angle, axis = new T.Vector3(0, 0, 1)) {
        const bone = root.getObjectByName(n)
        axis.applyQuaternion(bone.parent.getWorldQuaternion(new T.Quaternion()).invert())
        bone.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(axis, angle))
        bone.updateWorldMatrix(false, true)
      }
      if (i === 0) {
        turn('UpperR', 2.24)
        turn('UpperL', 1.88)
      }
      if (i === 1) {
        for (const side of ['R', 'L']) {
          turn('Thigh' + side, 1.04)
          turn('Calf' + side, -1.82)
          turn('Foot' + side, 0.78)
        }
        turn('Lumbar', -0.38)
        root.updateMatrixWorld(true)
        root.position.y +=
          0.083 -
          Math.min(
            ...['R', 'L'].map(
              (side) => root.getObjectByName('Foot' + side).getWorldPosition(new T.Vector3()).y,
            ),
          )
      }
      if (i === 3) turn('Lumbar', -0.45, new T.Vector3(0, 1, 0))
      camera.position.set(i === 0 ? 5 : 3, 1.42, i === 0 ? 1 : 4)
      camera.lookAt(0, i === 0 ? 1.12 : 0.91, 0)
      renderer.setViewport((i % 3) * 500, (1 - Math.floor(i / 3)) * 500, 500, 500)
      renderer.render(s, camera)
      s.remove(root)
    }
    return renderer.domElement.toDataURL('image/png').split(',')[1]
  })
  fs.writeFileSync('.work/human4/stress.png', Buffer.from(image, 'base64'))
} finally {
  await browser.close()
  server.close()
}
