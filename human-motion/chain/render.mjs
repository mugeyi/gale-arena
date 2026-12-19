import { chromium } from 'playwright'
import { serve } from '../../server.js'
import { once } from 'node:events'
import fs from 'node:fs'
import { shots } from './shots.mjs'
const dir = '.work/chain/'
const server = serve(0)
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
const film = process.argv.includes('--film')
try {
  for (const old of [false, true]) {
    if (process.argv.includes(old ? '--new' : '--old')) continue
    const page = await browser.newPage({ viewport: { width: 640, height: 540 } })
    page.on('pageerror', (e) => console.error(e.message))
    const html =
      '<style>body{margin:0}</style><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><canvas style="width:640px;height:540px"></canvas>'
    await page.route(url + '/probe', (r) => r.fulfill({ contentType: 'text/html', body: html }))
    for (const file of [
      'bare.glb',
      ...(old ? ['company.js', 'mocap-timing.js', 'human-motion/mocap/sword.glb'] : []),
    ]) {
      await page.route(url + '/' + file, (r) =>
        r.fulfill({
          path: dir + file.split('/').pop(),
          contentType: file.endsWith('.js') ? 'text/javascript' : 'model/gltf-binary',
        }),
      )
    }
    await page.goto(url + '/probe')
    const data = Object.fromEntries(
      ['CMUWalk', 'CMURun', 'CMUCut'].map((n) => [n, JSON.parse(fs.readFileSync(dir + n + '.json'))]),
    )
    await page.evaluate(
      async ({ old, data }) => {
        const T = await import('three'),
          { world } = await import('/world.js'),
          { init, ground } = await import('/sim.js'),
          { stepView, renderFraction } = await import('/view-motion.js'),
          { timing } = await import('/mocap-timing.js'),
          { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
        const { sweepPhase } = await import('/company.js')
        const w = world(document.querySelector('canvas')),
          r = w.renderer
        w.free()
        let scene, b
        const render = r.render.bind(r)
        r.render = (s, c) => {
          scene = s
          return render(s, c)
        }
        const canvas = document.createElement('canvas'),
          ctx = canvas.getContext('2d')
        canvas.width = old ? 640 : 1280
        canvas.height = old ? 540 : 1080
        const V = T.Vector3,
          unit = new V(0, 1, 0)
        const rig = new T.Group(),
          sticks = []
        for (const side of ['Left', 'Right', '']) {
          const chain = side
            ? ['Hips', side + 'UpLeg', side + 'Leg', side + 'Foot', side + 'ToeBase']
            : ['Hips', 'LowerBack', 'Spine', 'Spine1', 'Neck', 'Neck1', 'Head']
          const col = side === 'Left' ? 0x39c6dd : side ? 0xff9940 : 0xfff1d2
          const mat = new T.MeshStandardMaterial({ color: col })
          for (const line of side
            ? [chain, ['Spine1', side + 'Arm', side + 'ForeArm', side + 'Hand', side + 'FingerBase']]
            : [chain]) {
            for (let j = 1; j < line.length; j++) {
              const rod = new T.Mesh(new T.CylinderGeometry(0.018, 0.028, 1, 8), mat)
              const joint = new T.Mesh(
                new T.SphereGeometry(line[j] === 'Head' ? 0.095 : 0.037, 12, 8),
                mat,
              )
              rig.add(rod, joint)
              sticks.push([line[j - 1], line[j], rod, joint])
            }
          }
        }
        const loader = new GLTFLoader()
        const actors = []
        if (!old)
          for (const file of ['/bare.glb', '/human-motion/mocap/sword.glb']) {
            const gl = await loader.loadAsync(file)
            const root = gl.scene,
              mixer = new T.AnimationMixer(root)
            root.matrixAutoUpdate = false
            actors.push({
              root,
              mixer,
              actions: Object.fromEntries(gl.animations.map((c) => [c.name, mixer.clipAction(c)])),
            })
          }
        const gear = []
        function setup(hero) {
          scene.add(rig)
          for (const a of actors) {
            scene.add(a.root)
            for (const n of ['hood1', 'Uniform', 'sallet1']) {
              const o = a.root.getObjectByName(n),
                ref = hero.getObjectByName(n)
              o.material = ref.material
              o.geometry = ref.geometry
              o.visible = ref.visible
              o.frustumCulled = false
              o.castShadow = true
            }
          }
          for (const [name, joint] of [
            ['gear01', 'WeaponR'],
            ['gear0-1fine', 'WeaponL'],
          ]) {
            const o = scene.getObjectByName(name)
            const prop = new T.InstancedMesh(o.geometry, o.material, 1)
            if (o.instanceColor) prop.instanceColor = o.instanceColor.clone()
            prop.frustumCulled = false
            prop.castShadow = true
            scene.add(prop)
            gear.push([prop, joint])
          }
        }
        window.frame = (shot, i) => {
          const { move, speed, start, yaw, track, frames } = shot
          const t = start + i / 3
          if (!i) b = init(17)
          while (b.tick < Math.ceil(t)) {
            if (speed)
              stepView(b, (state) => {
                state.tick++
                const x = (k) => -34 + (speed * (k - 12)) / 20
                Object.assign(state.units[0], {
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
            f = renderFraction(u, b, t),
            x = u.px + (u.x - u.px) * f,
            z = u.pz + (u.z - u.pz) * f
          const ax = track
              ? x + (speed ? (yaw === 0 ? 0.32 : 0.1) : 0)
              : speed
                ? yaw === 0
                  ? -32.86
                  : -33.12
                : -16.1,
            az = track ? z - (speed ? 0 : 0.23) : speed ? -7.5 : -6.84
          const y = ground(ax, az) + 0.96,
            dir = (speed ? 0 : -1.42) + yaw
          const dist = speed
            ? track
              ? yaw === 0
                ? 3.78
                : 3.52
              : yaw === 0
                ? 4.86
                : 4.42
            : track
              ? 4.48
              : 5.09
          w.controls.target.set(ax, y, az)
          w.camera.position.set(ax - dist * Math.sin(dir), y + 0.18, az + dist * Math.cos(dir))
          w.draw(
            {
              ...b,
              units: b.units.map((v) => (v === u ? v : { ...v, hp: 0, dead: -200 })),
              mounts: b.mounts.map(() => null),
              arrows: [],
            },
            t,
          )
          const grab = (x, y) => ctx.drawImage(r.domElement, x, y, 640, 540)
          grab(old ? 0 : 640, old ? 0 : 540)
          const hero = scene.getObjectByName('Soldier-0')
          const key = 'CMU' + move,
            c = timing.clips[key]
          const q = speed
            ? ((t * speed) / 20 / timing.stride + c.phase) % 1
            : old
              ? Math.min(
                  1,
                  t < 236 ? (c.phase * (t - 230)) / 6 : c.phase + ((1 - c.phase) * (t - 236)) / 10,
                )
              : sweepPhase(t - 236, 6, 13, c.phase)
          const curve = { t, q, cam: [...w.camera.position.toArray(), ...w.controls.target.toArray()] }
          function measure(root) {
            const sk = root.getObjectByName('Uniform').skeleton
            return Object.fromEntries(
              [
                'Pelvis',
                'Lumbar',
                'Spine',
                'Thorax',
                'ClavicleR',
                'ClavicleL',
                'UpperR',
                'ForearmR',
                'HandR',
                'HandL',
                'Head',
                'FootL',
                'FootR',
              ].map((n) => {
                const j = sk.bones.findIndex((o) => o.name === n),
                  m = sk.bones[j].matrixWorld.clone().premultiply(root.matrixWorld.clone().invert())
                const pos = new V().setFromMatrixPosition(m)
                const q = new T.Quaternion().setFromRotationMatrix(m.multiply(sk.boneInverses[j]))
                return [n, [...pos.toArray(), ...q.toArray()]]
              }),
            )
          }
          curve.D = measure(hero)
          if (!old) {
            if (!gear.length) setup(hero)
            hero.visible = false
            const hidden = scene.children.filter(
              (o) => o.isInstancedMesh && o.visible && o.name.startsWith('gear'),
            )
            for (const o of hidden) o.visible = false
            const hide = () => {
              rig.visible = false
              for (const a of actors) a.root.visible = false
              for (const [o] of gear) o.visible = false
            }
            hide()
            const a = data[key],
              k = q * (a.length - 1),
              j = Math.floor(k)
            const pt = (n) => {
              const p = new V(...a[j][n]).lerp(new V(...a[Math.min(j + 1, a.length - 1)][n]), k - j)
              return new V(p.x, p.z, -p.y)
            }
            rig.visible = true
            rig.matrixAutoUpdate = false
            rig.matrix.copy(hero.matrix)
            rig.matrixWorldNeedsUpdate = true
            for (const [n, m, rod, joint] of sticks) {
              const p = pt(n),
                e = pt(m),
                v = e.clone().sub(p)
              rod.position.copy(p).lerp(e, 0.5)
              rod.scale.y = v.length()
              rod.quaternion.setFromUnitVectors(unit, v.normalize())
              joint.position.copy(e)
            }
            render(scene, w.camera)
            grab(0, 0)
            hide()
            for (const [i, a] of actors.entries()) {
              const { root, mixer, actions } = a
              root.visible = true
              root.matrix.copy(hero.matrix)
              root.matrixWorldNeedsUpdate = true
              if (a.key !== key) {
                mixer.stopAllAction()
                actions[key].play()
                a.key = key
              }
              actions[key].time = Math.min(0.999999, q) * actions[key].getClip().duration
              mixer.update(0)
              root.updateMatrixWorld(true)
              curve[i ? 'C' : 'B'] = measure(root)
              if (i) {
                const sk = root.getObjectByName('Uniform').skeleton
                for (const [obj, n] of gear) {
                  const j = sk.bones.findIndex((b) => b.name === n),
                    m = sk.bones[j].matrixWorld
                  obj.setMatrixAt(
                    0,
                    m.clone().multiply(sk.boneInverses[j]).setPosition(new V().setFromMatrixPosition(m)),
                  )
                  obj.instanceMatrix.needsUpdate = true
                  obj.visible = true
                }
              }
              render(scene, w.camera)
              grab(i ? 0 : 640, i ? 540 : 0)
              hide()
            }
            hero.visible = true
            for (const o of hidden) o.visible = true
          }
          return { jpg: canvas.toDataURL('image/jpeg', 0.93).split(',')[1], curve }
        }
      },
      { old, data },
    )
    for (const shot of shots) {
      const only = process.argv.find((s) => s.startsWith('--only='))
      if (only && !only.slice(7).split(',').includes(shot.name)) continue
      const rows = []
      for (const i of film
        ? Array.from({ length: shot.frames }, (_, i) => i)
        : [0, 6, 12, 18, 24, 33, 40]) {
        const { jpg, curve } = await page.evaluate(([s, i]) => window.frame(s, i), [shot, i])
        rows.push(curve)
        fs.writeFileSync(
          dir + (old ? 'old' : 'new') + shot.name + '-' + String(i).padStart(3, '0') + '.jpg',
          Buffer.from(jpg, 'base64'),
        )
      }
      if (film) fs.writeFileSync(dir + (old ? 'old' : 'new') + shot.name + '.json', JSON.stringify(rows))
    }
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
}
