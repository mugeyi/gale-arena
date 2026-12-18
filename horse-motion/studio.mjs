// In-memory, loopback-only module routes. Use the same lights and camera for all takes.
import { chromium } from 'playwright'
import fs from 'node:fs'
const dir = '.work/horse-v3/'
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
try {
  const page = await browser.newPage()
  page.on('pageerror', console.error)
  page.on('console', (m) => {
    if (m.type() !== 'debug') console.log(m.text())
  })
  await page.route('**/*', (r) => {
    const u = new URL(r.request().url())
    if (u.origin !== 'http://127.0.0.1:5189') return r.abort()
    const f = u.pathname.slice(1)
    if (!f)
      return r.fulfill({
        contentType: 'text/html',
        body: '<script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script>',
      })
    if (/^(?:build|examples\/jsm)\/[\w/.-]+\.js$/.test(f) && !f.includes('..'))
      return r.fulfill({ path: 'node_modules/three/' + f, contentType: 'text/javascript' })
    if (f === 'before.glb') return r.fulfill({ path: '.work/horse-r2/old.glb' })
    if (f === 'horse.glb') return r.fulfill({ path: 'horse-motion/horse.glb' })
    return r.abort()
  })
  await page.goto('http://127.0.0.1:5189/')
  const controls = await page.evaluate(async () => {
    const A = await import('three'),
      { GLTFLoader } = await import('/examples/jsm/loaders/GLTFLoader.js')
    const v = new A.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    v.setSize(992, 772)
    v.shadowMap.enabled = true
    v.shadowMap.type = A.PCFShadowMap
    const scene = new A.Scene(),
      camera = new A.PerspectiveCamera(32, 992 / 772, 0.01, 60)
    const sky = new A.HemisphereLight(0xfffaff, 0xcbd8e1, 1.55)
    scene.add(sky)
    const light = new A.DirectionalLight(0xffeddb, 2.55)
    light.position.set(4, 6, 2)
    light.castShadow = true
    light.shadow.mapSize.set(2048, 2048)
    Object.assign(light.shadow.camera, { left: -2, right: 2, bottom: -2, top: 2, near: 0.1, far: 16 })
    light.shadow.normalBias = 0.003
    scene.add(light)
    const rim = new A.DirectionalLight(0xb7dfff, 2.3)
    rim.position.set(-2, 3, -4)
    scene.add(rim)
    scene.background = new A.Color(0x293643)
    scene.fog = new A.FogExp2(0x202b38, 0.055)
    const floor = new A.Mesh(
      new A.PlaneGeometry(100, 100),
      new A.MeshStandardMaterial({ color: 0x52616b }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    scene.add(floor)
    // One-metre track markings move backwards in the horse's reference frame.
    const track = new A.Group()
    for (let j = -6; j <= 6; j++) {
      const line = new A.Mesh(new A.PlaneGeometry(0.015, 6), new A.MeshBasicMaterial({ color: 0x758692 }))
      line.rotation.x = -Math.PI / 2
      line.position.set(j, 0.0002, 0)
      track.add(line)
    }
    scene.add(track)
    let takes = {}
    for (let tag of ['Idle', 'Walk', 'Trot', 'Canter', 'Gallop', 'before']) {
      const g = await new GLTFLoader().loadAsync(tag === 'before' ? '/before.glb' : '/horse.glb')
      const mix = new A.AnimationMixer(g.scene),
        act = mix.clipAction(g.animations.find((a) => a.name === tag) ?? g.animations[0])
      act.setLoop(A.LoopOnce, 1)
      act.clampWhenFinished = true
      act.play()
      let bone
      g.scene.traverse((o) => {
        if (o.isSkinnedMesh) {
          o.castShadow = true
          o.frustumCulled = false
          o.material = new A.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.64,
            metalness: 0.08,
            side: A.DoubleSide,
          })
          bone = o.skeleton
        }
      })
      takes[tag] = { mix, root: g.scene, bone }
      scene.add(g.scene)
    }
    function pose(tag, i) {
      for (const k in takes) takes[k].root.visible = k === tag
      const x = takes[tag]
      x.mix.setTime(tag === 'before' ? i / 100 : i / 60)
      x.root.updateMatrixWorld(true)
      x.bone.update()
      return x
    }
    const bonesViz = new A.Group()
    scene.add(bonesViz)
    const spine = [
      'Pelvis',
      'Lumbar',
      'Barrel',
      'Chest',
      'Neck0',
      'Neck1',
      'Neck2',
      'Neck3',
      'Head',
      'BitR',
    ]
    const chains = [
      spine,
      ['Pelvis', 'Tail0', 'Tail1', 'Tail2', 'Tail3', 'Tail4'],
      ...['FR', 'FL', 'HR', 'HL'].map((k) => [
        'Girdle' + k,
        'Upper' + k,
        (k[0] === 'F' ? 'Elbow' : 'Stifle') + k,
        (k[0] === 'F' ? 'Carpus' : 'Hock') + k,
        'Fetlock' + k,
        'Hoof' + k,
      ]),
    ]
    for (const nodes of chains)
      for (let i = 1; i < nodes.length; i++) {
        const obj = new A.Mesh(
          new A.CylinderGeometry(0.011, 0.018, 1, 8).translate(0, 0.5, 0),
          new A.MeshBasicMaterial({
            color: nodes === spine ? 0xffcd56 : nodes[0].endsWith('L') ? 0x7fabff : 0x76fafa,
            depthTest: false,
            transparent: true,
            opacity: 0.87,
          }),
        )
        obj.userData.pair = nodes.slice(i - 1, i + 1)
        obj.renderOrder = 10
        bonesViz.add(obj)
      }
    const markers = ['HL', 'HR', 'FL', 'FR'].map((k) => {
      const marker = new A.Mesh(
        new A.RingGeometry(0.108, 0.143, 32),
        new A.MeshBasicMaterial({ color: k.endsWith('R') ? 0x76fafa : 0x7fabff }),
      )
      marker.rotation.x = -Math.PI / 2
      scene.add(marker)
      return [k, marker]
    })
    window.frame = (tag, i, a) => {
      const take = pose(tag, i)
      for (const [k, mark] of markers) {
        const point = take.bone.bones.find((n) => n.name === 'Hoof' + k).getWorldPosition(new A.Vector3())
        mark.visible = a === 4 && point.y < 0.141
        mark.position.set(point.x, 0.003, point.z)
      }
      for (const b of bonesViz.children) {
        b.visible = a === 4
        if (!b.visible) continue
        const [a0, b0] = b.userData.pair.map((n) =>
          take.bone.bones.find((p) => p.name === n).getWorldPosition(new A.Vector3()),
        )
        b.position.copy(a0)
        b.scale.y = a0.distanceTo(b0)
        b.quaternion.setFromUnitVectors(new A.Vector3(0, 1, 0), b0.sub(a0).normalize())
      }
      track.position.x =
        -((i * { Idle: 0, Walk: 1.48, Trot: 2.19, Canter: 3.07, Gallop: 3.81, before: 3.81 }[tag]) / 60) %
        1
      const [x, y, z, tx, ty] = [
        [0.16, 1.47, 5.96, -0.16, 1.23],
        [3.65, 1.42, 4.72, 0.1, 1.19],
        [0.15, 1.27, 5.96, -0.16, 1.24],
        [-0.03, 0.76, 4.45, -0.04, 0.74],
        [0.16, 1.27, 5.96, -0.16, 1.24],
        [5.35, 1.35, 0, 0, 1.2],
        [-5.35, 1.35, 0, 0, 1.2],
      ][a]
      camera.position.set(x, y, z)
      camera.lookAt(tx, ty, 0)
      v.render(scene, camera)
      return v.domElement.toDataURL('image/jpeg', 0.96).split(',')[1]
    }
    return Object.keys(takes)
  })
  console.log(browser.version(), controls)
  fs.writeFileSync(dir + 'takes.json', JSON.stringify(controls, null, 2))
  const full = process.argv.includes('--film')
  for (const tag of controls)
    for (const a of full ? (tag === 'before' ? [0] : [0, 1, 4, 5, 6]) : [0]) {
      for (const i of full ? Array.from({ length: 60 }, (_, i) => i) : [0, 8, 15, 23, 30, 38, 45, 53]) {
        const data = await page.evaluate(([tag, i, a]) => window.frame(tag, i, a), [tag, i, a])
        fs.writeFileSync(
          dir + tag + a + '-' + String(i).padStart(3, '0') + '.jpg',
          Buffer.from(data, 'base64'),
        )
      }
    }
} finally {
  await browser.close()
}
