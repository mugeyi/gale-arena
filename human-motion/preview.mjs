// In-memory, loopback-only module routes. Use the same lights and camera for all takes.
import { chromium } from 'playwright'
import fs from 'node:fs'
const dir = '.work/human-r1/'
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
    if (/^(cut|old|transfer)\.glb$/.test(f)) return r.fulfill({ path: dir + f })
    return r.abort()
  })
  await page.goto('http://127.0.0.1:5189/')
  const controls = await page.evaluate(async () => {
    const A = await import('three'),
      { GLTFLoader } = await import('/examples/jsm/loaders/GLTFLoader.js')
    const v = new A.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    v.setSize(880, 840)
    v.shadowMap.enabled = true
    v.shadowMap.type = A.PCFShadowMap
    const scene = new A.Scene(),
      camera = new A.PerspectiveCamera(32, 880 / 840, 0.01, 60)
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
    const ring = new A.Mesh(
      new A.RingGeometry(0.875, 0.882, 128),
      new A.MeshBasicMaterial({ color: 0x9faeb3 }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.001
    scene.add(ring)
    let takes = {}
    for (let tag of ['cut', 'old', 'transfer']) {
      const g = await new GLTFLoader().loadAsync('/' + tag + '.glb')
      const mix = new A.AnimationMixer(g.scene),
        act = mix.clipAction(g.animations[0])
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
      x.mix.setTime(i / 120)
      x.root.updateMatrixWorld(true)
      x.bone.update()
      return x
    }
    const bonesViz = new A.Group()
    scene.add(bonesViz)
    const spine = ['Pelvis', 'Lumbar', 'Spine', 'Thorax', 'Neck', 'Atlas', 'Head']
    const chains = [
      spine,
      ...['L', 'R'].flatMap((s) => [
        ['Thorax', 'Scapula' + s, 'Clavicle' + s, 'Upper' + s, 'Forearm' + s, 'Hand' + s],
        ['Pelvis', 'Thigh' + s, 'Calf' + s, 'Foot' + s, 'Toe' + s],
      ]),
    ]
    for (const nodes of chains)
      for (let i = 1; i < nodes.length; i++) {
        const obj = new A.Mesh(
          new A.CylinderGeometry(0.007, 0.014, 1, 8).translate(0, 0.5, 0),
          new A.MeshBasicMaterial({
            color: nodes === spine ? 0xffcd56 : 0x76fafa,
            depthTest: false,
            transparent: true,
            opacity: 0.87,
          }),
        )
        obj.userData.pair = nodes.slice(i - 1, i + 1)
        obj.renderOrder = 10
        bonesViz.add(obj)
      }
    window.frame = (tag, i, a) => {
      const take = pose(tag, i)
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
      const [x, y, z, tx, ty] = [
        [1.48, 1.54, 5.12, 0.22, 1.29],
        [4.12, 1.81, 3.04, 0.04, 1.24],
        [0.45, 1.33, 5.04, 0.5, 1.25],
        [2.65, 1.64, 1.63, 0.1, 1.19],
        [2.27, 1.43, 3.28, 0.2, 1.0],
      ][a]
      camera.position.set(x, y, z)
      camera.lookAt(tx, ty, 0)
      v.render(scene, camera)
      return v.domElement.toDataURL('image/jpeg', 0.96).split(',')[1]
    }
    const checks = {}
    for (const tag in takes) {
      let min = 100,
        max = -100,
        maxGap = 0,
        maxJump = 0,
        prev,
        peak = 0,
        shoeMax = 0,
        footMin = 100
      for (let i = 0; i <= 144; i++) {
        const { bone, root } = pose(tag, i)
        for (const b of bone.bones)
          if (!b.matrixWorld.elements.every(Number.isFinite)) throw Error(b.name)
        const pos = (n) =>
          new A.Vector3().setFromMatrixPosition(
            bone.bones.find((b) => b.name.replaceAll('.', '') === n).matrixWorld,
          )
        let hand = pos('HandR')
        maxGap = Math.max(maxGap, pos('GripR').distanceTo(hand), pos('GripL').distanceTo(pos('HandL')))
        if (prev) maxJump = Math.max(maxJump, hand.distanceTo(prev))
        prev = hand
        let foot = 100
        root.traverse((o) => {
          if (o.isSkinnedMesh && o.name.startsWith('shoe')) {
            for (let j = 0; j < o.geometry.attributes.position.count; j++) {
              let p = o.getVertexPosition(j, new A.Vector3()).applyMatrix4(o.matrixWorld)
              foot = Math.min(foot, p.y)
              shoeMax = Math.max(shoeMax, p.y)
            }
          }
        })
        footMin = Math.min(footMin, foot)
        peak = Math.max(peak, foot)
        let pel = pos('Pelvis')
        min = Math.min(min, pel.y)
        max = Math.max(max, pel.y)
      }
      checks[tag] = { min, max, maxGap, maxJump, footMin, peak, shoeMax }
    }
    return checks
  })
  console.log(browser.version(), controls)
  fs.writeFileSync(dir + 'checks.json', JSON.stringify(controls, null, 2))
  const full = process.argv.includes('--film')
  for (const [tag, a] of full
    ? [
        ['old', 0],
        ['cut', 0],
        ['old', 1],
        ['cut', 1],
        ['old', 3],
        ['transfer', 3],
        ['cut', 2],
        ['cut', 4],
      ]
    : [
        ['cut', 0],
        ['old', 0],
        ['transfer', 0],
        ['cut', 4],
        ['cut', 1],
      ]) {
    for (const i of full
      ? Array.from({ length: 145 }, (_, i) => i)
      : [0, 30, 40, 49, 54, 64, 77, 106, 144]) {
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
