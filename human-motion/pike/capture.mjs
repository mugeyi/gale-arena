import { chromium } from 'playwright'
import { serve } from '../../server.js'
import { once } from 'node:events'
import fs from 'node:fs'
const out = '.work/pike1/',
  sealed = '.work/combat-flight-1797676714755/'
const server = serve(0)
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const cases = JSON.parse(fs.readFileSync('.work/arsenal/cases.json'))
const game = Array.from({ length: 7 }, (_, i) => ({
  key: String(i + 7).padStart(2, '0'),
  ...cases[String(i + 7).padStart(2, '0')],
}))
const experiments = [
  ['short', 0, 11],
  ['tail', 0, 11],
  ['offset', 0, 11],
  ['ranks', 6, 11],
  ['checked', 3, 73],
  ['depthSet', 6, 14],
  ['depthRide', 6, 5],
  ['earlyWall', 3, 9],
  ['loose', 3, 80],
  ['sideRoom', 0, 11],
].map(([key, id, t], i) => ({ key, id, t, variant: i < 4 || i === 9 ? 'F' : 'G' }))
const quick = process.argv.includes('quick')
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
try {
  const prior = process.argv.includes('prior')
  for (const lab of prior ? [false] : [true, false])
    for (const old of prior ? [true] : quick || process.argv.includes('after') ? [false] : [false, true]) {
      const mode = old ? 'old' : 'new',
        dir = out + mode + '/'
      fs.mkdirSync(dir, { recursive: true })
      const page = await browser.newPage({ viewport: { width: 800, height: 540 } })
      page.on('pageerror', (e) => console.error(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') console.error(m.text().slice(0, 200))
      })
      const files = [
        'combat-lab/actors.js',
        'company.js',
        'art.js',
        'view-motion.js',
        'pose-contact.js',
        'combat-clips.js',
        'pike-motion.js',
        'pike-guides.js',
        'human-motion/arsenal/arsenal.glb',
      ]
      await page.route(url + '/**', async (route) => {
        const path = new URL(route.request().url()).pathname.slice(1)
        if (path === 'probe')
          return route.fulfill({
            contentType: 'text/html',
            body:
              '<style>*{margin:0}</style><script type="importmap">' +
              JSON.stringify({
                imports: {
                  three: '/node_modules/three/build/three.module.js',
                  'three/addons/': '/node_modules/three/examples/jsm/',
                },
                scopes: lab ? { '/company.js': { three: '/combat-lab/wrist.js' } } : {},
              }) +
              '</script><canvas style="width:800px;height:540px"></canvas>',
          })
        if (path.includes('..') || !path || path.startsWith('node_modules/')) return route.continue()
        if (lab && files.includes(path) && !old && path.endsWith('.js')) {
          let code = fs.readFileSync(path, 'utf8')
          if (path === 'combat-clips.js')
            code =
              "import {progress} from './combat-lab/trial/phase.js'\n" +
              code
                .replace('pick(1, 6, 43)', '(u.stroke?.end===endTick?u.stroke.clip:pick(1, 6, 43))')
                .replace('pick(7, 3, 48)', '(u.stroke?.end===endTick?u.stroke.clip:pick(7, 3, 48))')
                .replace('hit * (1 + age / Math.max(1, pre))', 'hit * progress(u.stroke, endTick, age, pre)')
          if (path === 'art.js')
            code = code.replace(
              'dy = ground(a.x, a.z) + 1 - h',
              'dy = (a.flight?.end[1] ?? (ground(a.x, a.z) + 1)) - h',
            )
          return route.fulfill({ body: code, contentType: 'text/javascript' })
        }
        if (lab && (old || !files.includes(path)) && fs.existsSync(sealed + path))
          return route.fulfill({ path: sealed + path })
        if (!lab && old && files.includes(path)) return route.fulfill({ path: out + path.split('/').at(-1) })
        return route.continue()
      })
      if (!lab && !old) {
        await page.goto(url)
        await page.waitForFunction(() => window.game?.battle)
        await page.locator('#play').click()
        await page.waitForFunction(() => game.battle.tick > 8)
        await page.locator('#play').click()
        console.log('game paused', await page.evaluate(() => game.battle.tick))
      }
      await page.goto(url + '/probe')
      await page.evaluate(async (lab) => {
        const T = await import('three'),
          { ground, init } = await import('/sim.js'),
          { stepView } = await import('/view-motion.js')
        const canvas = document.querySelector('canvas')
        let scene, w, render, camera, b, mixer, subject, start, trial, sample, pool
        const update = T.AnimationMixer.prototype.update
        T.AnimationMixer.prototype.update = function (dt) {
          if (this.getRoot().name === 'Soldier-' + subject) mixer = this
          return update.call(this, dt)
        }
        if (lab) {
          const { actors, observe } = await import('/combat-lab/actors.js'),
            { trials } = await import('/combat-lab/trial/cases.js'),
            { run } = await import('/combat-lab/trial/run.js'),
            { cursor } = await import('/combat-lab/timeline.js')
          scene = new T.Scene()
          scene.background = new T.Color(0x344651)
          pool = actors()
          window.see = observe
          scene.add(pool.group)
          const sun = new T.DirectionalLight(0xfff2db, 2.15)
          sun.position.set(4, 8, 5)
          scene.add(new T.HemisphereLight(0xf6faff, 0xffd7bd, 1.82), sun)
          const grid = new T.GridHelper(60, 120, 0x668593, 0x465c68)
          scene.add(grid)
          render = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
          render.setSize(800, 540, false)
          camera = new T.PerspectiveCamera(32, 800 / 540, 0.035, 100)
          start = (c) => {
            trial = run(trials[c.key].input, c.variant)
            sample = cursor(trial)
            const u = sample(c.t).units[c.id]
            grid.position.y = ground(u.x, u.z)
            return trial.last
          }
        } else {
          const { world } = await import('/world.js')
          w = world(canvas)
          w.free()
          render = w.renderer
          camera = w.camera
          start = (c) => {
            b = init(c.seed)
            return 999
          }
        }
        window.start = start
        const V = T.Vector3,
          pt = (m, x = 0, y = 0, z = 0) => new V(x, y, z).applyMatrix4(m)
        window.frame = (c, time, save) => {
          subject = c.id
          mixer = null
          if (lab) b = sample(time)
          else while (b.tick < Math.ceil(time)) stepView(b)
          const u = b.units[subject],
            f = time - b.tick + 1
          const x = u.x * f + (u.px ?? u.x) * (1 - f),
            z = u.z * f + (u.pz ?? u.z) * (1 - f),
            h = ground(x, z)
          const heading = lab ? (u.team ? Math.PI : 0) : (c.angle ?? 0) + (c.team ?? 0) * Math.PI
          const yaw =
            heading + (c.key === 'tail' || c.key === 'offset' ? 0.09 : c.key === '09' ? 0.55 : -0.24)
          const ctr = new V(
            x + (c.key === 'short' || c.key === 'sideRoom' ? -0.44 : 0.3) * Math.cos(heading),
            h + (['10', '11', 'checked'].includes(c.key) ? 0.74 : 0.9),
            z + 0.27 * Math.sin(heading),
          )
          const dist = lab ? 5.22 : 4.7
          camera.position
            .copy(ctr)
            .add(
              new V(
                -dist * Math.sin(yaw),
                ['tail', 'offset'].includes(c.key) ? 2.9 : 0.44,
                dist * Math.cos(yaw),
              ),
            )
          if (lab) {
            camera.lookAt(ctr)
            camera.updateMatrixWorld()
            pool.draw(trial, b, time, true, camera)
            if (save) render.render(scene, camera)
          } else {
            w.controls.target.copy(ctr)
            const units = b.units.map((v) => (v === u ? v : { ...v, dead: -200 }))
            w.draw({ ...b, units, mounts: b.mounts.map(() => null) }, time)
          }
          if (!mixer) throw Error('no pose ' + c.key + ' ' + time)
          if (lab && !window.see(pool.group, b, time, subject).weapon)
            throw Error('observer lost pike ' + c.key + ' ' + time)
          const root = mixer.getRoot(),
            bone = (n) => root.getObjectByName(n),
            v = (n) => pt(bone(n).matrixWorld)
          const control = root.userData.pike,
            shift = control?.rear ?? 0
          const mesh = root.parent.getObjectByName('gear11')
          const R = v('WeaponR'),
            L = v('WeaponL')
          let d = 1e5,
            m
          for (let i = 0; i < mesh.count; i++) {
            const mat = new T.Matrix4()
            mesh.getMatrixAt(i, mat)
            const err = pt(mat, 0, shift).distanceTo(R)
            if (err < d) {
              d = err
              m = mat
            }
          }
          if (!m || d > 0.001) throw Error('lost pike ' + c.key + ' ' + time + ' ' + d)
          const inv = root.matrixWorld.clone().invert()
          const local = (p) => p.clone().applyMatrix4(inv).toArray()
          const actions = mixer._actions
            .filter((a) => a.isScheduled() && a.weight > 0.00001 && a.getClip().name.endsWith('/upper'))
            .map((a) => [a.getClip().name, a.time / a.getClip().duration, a.weight])
            .sort((a, b) => b[2] - a[2])
          const tip = pt(m, 0, 2.361),
            tail = pt(m, 0, -1.035)
          const record = {
            t: time,
            ground: h,
            desired: u.stroke?.grip,
            aim: u.aim,
            settled: u.setTicks,
            end: u.animEnd,
            pre: u.pre,
            root: pt(root.matrixWorld).toArray(),
            yaw: Math.atan2(root.matrixWorld.elements[2], root.matrixWorld.elements[0]),
            actions,
            control,
            shift,
            tip: local(tip),
            tail: local(tail),
            worldTail: tail.toArray(),
            worldTip: tip.toArray(),
            R: local(R),
            L: local(L),
            gap: pt(m, 0, shift + (control?.spacing ?? 0.424)).distanceTo(L),
            elbows: ['ForearmR', 'ForearmL'].map((n) => local(v(n))),
            feet: ['FootR', 'FootL'].map((n) => v(n).toArray()),
            chest: local(v('Thorax')),
            field: u.field?.key,
          }
          return { record, img: save ? canvas.toDataURL('image/jpeg', 0.95).split(',')[1] : null }
        }
      }, lab)
      for (const source of lab ? experiments : game) {
        const c = { ...source }
        const last = await page.evaluate((c) => start(c), c),
          rows = []
        if (!lab && [7, 8, 9, 11].includes(+c.key)) c.t += 5
        const times = []
        for (let t = Math.max(0.25, c.t - 12); t <= Math.min(c.t + 11, last); t += quick ? 2 : 0.25)
          times.push(t)
        if (!quick && lab) {
          const raw = JSON.parse(
            fs.readFileSync(
              c.variant === 'G'
                ? '.experiments/flight-motion-1797676787630/poses.json'
                : '.experiments/fit-motion-1797674700648/poses.json',
            ),
          )
          for (const x of raw.rows)
            if (
              x.key === c.key &&
              x.id === c.id &&
              (x.branch ?? x.variant) === c.variant &&
              x.t >= times[0] &&
              x.t <= times.at(-1) &&
              !times.includes(x.t)
            )
              times.push(x.t)
          times.sort((a, b) => a - b)
        }
        for (const time of times) {
          const { record, img } = await page.evaluate(
            (a) => window.frame(...a),
            [c, time, Number.isInteger(time * 4)],
          )
          if (img)
            fs.writeFileSync(
              dir +
                c.key +
                '-' +
                String(Math.round(((time - times[0]) * 4) / (quick ? 8 : 1))).padStart(3, '0') +
                '.jpg',
              Buffer.from(img, 'base64'),
            )
          rows.push(record)
        }
        fs.writeFileSync(
          dir + c.key + '.json',
          JSON.stringify(rows, (k, v) => (typeof v === 'number' ? +v.toFixed(6) : v)),
        )
        console.log(
          mode,
          c.key,
          rows[Math.floor(rows.length / 2)].actions[0],
          Math.max(...rows.map((r) => r.shift)),
          Math.max(...rows.map((r) => r.gap)),
        )
      }
      await page.close()
    }
} finally {
  await browser.close()
  server.close()
}
