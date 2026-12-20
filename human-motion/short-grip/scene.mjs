// Same experiment input and time for both views. A detail shot isolates
// the soldier only after solving all actors and their shield corrections.
export async function scene() {
  const T = await import('three'),
    V = T.Vector3
  const canvas = document.createElement('canvas')
  canvas.width = 1920
  canvas.height = 1080
  const ctx = canvas.getContext('2d', { alpha: false })
  const w = 959,
    h = 826
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(w, h)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const camera = new T.PerspectiveCamera(28, w / h, 0.023, 80)
  const world = new T.Scene()
  const sun = new T.DirectionalLight(0xffe8ca, 2.43)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -4, right: 4, bottom: -4, top: 4, near: 0.25, far: 22 })
  sun.shadow.bias = -0.00022
  sun.shadow.normalBias = 0.006
  sun.shadow.radius = 2.6
  const rim = new T.DirectionalLight(0xcde8ff, 2.67)
  rim.position.set(-3, 4, -4)
  const bounce = new T.DirectionalLight(0xffdeb2, 1.03)
  bounce.position.set(-1, 0.48, 4)
  world.add(sun, sun.target, rim, bounce, new T.HemisphereLight(0xfffaf4, 0xd8dfef, 1.56))
  world.background = new T.Color(0x546776)
  world.fog = new T.Fog(0x546776, 8, 27)
  const groundMesh = new T.Mesh(
    new T.PlaneGeometry(120, 120),
    new T.MeshStandardMaterial({ color: 0x384951, roughness: 0.99 }),
  )
  groundMesh.rotation.x = -Math.PI / 2
  groundMesh.receiveShadow = true
  world.add(groundMesh)
  const grid = new T.GridHelper(80, 160, 0x728391, 0x7e9299)
  grid.material.transparent = true
  grid.material.opacity = 0.21
  world.add(grid)
  const sides = []
  for (const mode of ['old', 'new']) {
    const load = (p) => import('/' + mode + '/' + p)
    const { actors, observe } = await load('combat-lab/actors.js')
    const { frame: logicFrame } = await load('combat-lab/fit/shape.js')
    const { run } = await load('combat-lab/trial/run.js'),
      { trials } = await load('combat-lab/trial/cases.js')
    const { cursor } = await load('combat-lab/timeline.js'),
      { ground } = await load('sim.js')
    const { prepareCompany } = await load('company.js'),
      { prepareHorses } = await load('horse-runtime.js')
    const { rigFiles } = await load('combat-lab/files.mjs')
    const bytes = await Promise.all(
      rigFiles.map((f) => fetch('/' + mode + '/' + f).then((r) => r.arrayBuffer())),
    )
    const company = await prepareCompany(...bytes.slice(0, 4)),
      horses = await prepareHorses(...bytes.slice(4))
    let trial, sample, pool
    sides.push({
      start(c) {
        pool?.dispose()
        pool = actors(horses, company)
        trial = run(trials[c.key].input, 'I')
        if (c.from < 0 || c.to > trial.last) throw Error('Shot exceeds recording for ' + c.key)
        sample = cursor(trial)
        return trial.notes
          .filter((n) => n.id === c.id)
          .slice(0, 3)
          .map((n) => [n.tick, n.code, n.grip, n.hit?.t])
      },
      render(c, t) {
        const b = sample(t),
          u = b.units[c.id],
          f = t - b.tick + 1
        const x = T.MathUtils.lerp(u.px ?? u.x, u.x, f),
          z = T.MathUtils.lerp(u.pz ?? u.z, u.z, f)
        const pos = new V(x, ground(x, z), z)
        const cam = new V(
          Math.sin(c.angle) * Math.cos(c.elev),
          Math.sin(c.elev),
          Math.cos(c.angle) * Math.cos(c.elev),
        )
        const center = pos.clone().add(new V(c.x ?? 0, c.y ?? 1, 0.11))
        const dist = c.width / (2 * camera.aspect * Math.tan((camera.fov * Math.PI) / 360))
        function look() {
          camera.position.copy(center).addScaledVector(cam, dist)
          camera.lookAt(center)
          camera.updateMatrixWorld()
        }
        look()
        const { group } = pool
        world.add(group)
        const frame = pool.draw(trial, b, t, true, camera)
        const p = observe(group, frame, t, c.id),
          m = p.weapon?.mat
        if (!m) throw Error('Lost shaft ' + mode + ' ' + c.key + ' ' + t)
        if (c.hands) {
          center.copy(p.hand).lerp(p.left, 0.5)
          center.y += 0.015
          look()
        }
        if (c.solo) {
          for (const child of group.children) {
            if (child.isLineSegments) child.visible = false
            if (child.name.startsWith('Soldier-')) child.visible = child === p.root
            if (child.isInstancedMesh) {
              if (child.name === 'gear11') {
                child.setMatrixAt(0, m)
                child.instanceMatrix.needsUpdate = true
                child.count = 1
              } else child.count = 0
            }
          }
        }
        sun.position.copy(pos).add(new V(3.5, 6, 4))
        sun.target.position.copy(pos)
        groundMesh.position.y = pos.y - 0.007
        grid.position.y = pos.y - 0.004
        renderer.render(world, camera)
        world.remove(group)
        const shift = p.hand.clone().applyMatrix4(m.clone().invert()).y
        let marker
        if (c.mark && t >= c.w - 3 && t <= contact) {
          const project = (point) => {
            const p = point.clone().project(camera)
            return [((1 + p.x) * w) / 2, ((1 - p.y) * h) / 2]
          }
          const ref = new V(...logicFrame(u, [], b.tick, f).path[2])
          const tip = p.weapon.tip
          marker = { actual: project(tip), predicted: project(ref), gap: tip.distanceTo(ref) * 1000 }
        }
        return { shift, distance: p.hand.distanceTo(p.left), marker }
      },
    })
  }
  const pale = '#e7eef1',
    gold = '#ffc579',
    muted = '#aec2cc',
    accent = '#86d9d1'
  function text(s, x, y, size, colour = pale, bold = 500, align = 'left') {
    ctx.fillStyle = colour
    ctx.textAlign = align
    ctx.font = bold + ' ' + size + 'px "Microsoft YaHei",sans-serif'
    ctx.fillText(s, x, y)
  }
  const rect = (x, y, w, h, col) => {
    ctx.fillStyle = col
    ctx.fillRect(x, y, w, h)
  }
  let c, contact
  window.start = (shot) => {
    c = shot
    const data = sides.map((side) => side.start(c))
    contact = data[0].find((row) => row[1] === 'shield')?.[3]
    if (JSON.stringify(data[0]) !== JSON.stringify(data[1])) throw Error('Different inputs')
    return data[0]
  }
  window.frame = (t) => {
    rect(0, 0, 1920, 1080, '#0d1b25')
    rect(0, 0, 1920, 4, '#385564')
    rect(0, 0, (1920 * (t - c.from)) / (c.to - c.from), 4, gold)
    const stop = c.mark && t === contact
    const phase = stop ? '首次接盾' : t < c.w - 3 ? '准备' : t < c.w ? '锁向' : t < c.w + 1 ? '前送' : '收势'
    text('将弈', 40, 54, 31, gold, 700)
    text(c.shield ? '长枪短握  /  贴身遇盾' : '长枪短握', 130, 54, 29)
    text('0' + c.index, 760, 54, 26, accent, 600, 'right')
    text(c.name + '   /   ' + c.view, 790, 54, 28, pale, 600)
    text(
      phase + '     ·     第 ' + t.toFixed(stop ? 3 : 2) + ' 步',
      1695,
      54,
      24,
      stop ? gold : muted,
      500,
      'right',
    )
    text(stop ? '定格' : c.speed.toFixed(2) + ' ×', 1877, 55, 30, gold, 700, 'right')
    for (let j = 0; j < 2; j++) {
      const x = j * 961,
        col = j ? gold : accent
      const { shift, distance, marker } = sides[j].render(c, t)
      ctx.drawImage(renderer.domElement, x, 82, w, h)
      rect(x + 30, 109, 128, 56, 'rgba(9,22,31,.85)')
      rect(x + 30, 109, 5, 56, col)
      text(j ? '新版' : c.shield ? '上版' : '原版', x + 65, 149, 31, col, 700)
      if (marker) {
        const {
          actual: [ax, ay],
          predicted: [bx, by],
          gap,
        } = marker
        ctx.save()
        ctx.translate(x, 82)
        ctx.beginPath()
        ctx.rect(0, 0, w, h)
        ctx.clip()
        ctx.lineWidth = 3
        ctx.strokeStyle = '#fff9ed'
        ctx.setLineDash([8, 6])
        ctx.beginPath()
        ctx.moveTo(ax, ay)
        ctx.lineTo(bx, by)
        ctx.stroke()
        ctx.setLineDash([])
        function circle(x, y, r, fill) {
          ctx.beginPath()
          ctx.arc(x, y, r, 0, 2 * Math.PI)
          if (fill) {
            ctx.fillStyle = '#ffffff'
            ctx.fill()
          } else {
            ctx.strokeStyle = '#ffdb57'
            ctx.stroke()
          }
        }
        ctx.shadowColor = '#0b111d'
        ctx.shadowBlur = 5
        circle(ax, ay, 5, true)
        circle(bx, by, 14, false)
        rect(194, h - 86, 571, 58, 'rgba(9,22,31,.88)')
        circle(239, h - 57, 5, true)
        text('画面枪尖', 264, h - 48, 25)
        circle(486, h - 57, 12, false)
        text('判定枪尖', 514, h - 48, 25, '#ffdf78')
        ctx.restore()
        text('枪尖偏差', x + 42, 971, 25, muted)
        text(gap.toFixed(1) + ' mm', x + 183, 972, 32, col, 700)
      } else {
        text('后手移握', x + 42, 971, 25, muted)
        text(Math.max(0, shift).toFixed(3) + ' m', x + 183, 972, 32, col, 700)
      }
      text('两手间距', x + 538, 971, 25, muted)
      text(distance.toFixed(3) + ' m', x + 678, 972, 32, pale, 600)
    }
    rect(959, 82, 2, h + 96, '#344852')
    rect(40, 1007, 1840, 1, '#314653')
    text(
      '第八轮实验场   /   I 组     ·     ' +
        c.key +
        '    ' +
        c.id +
        ' 号     ·     ' +
        (c.solo ? '单兵特写' : '同场回放'),
      40,
      1052,
      21,
      muted,
    )
    text(
      '动作改编自 0 A.D.   /   Wildfire Games and contributors     ·     CC BY-SA 3.0',
      1877,
      1052,
      20,
      '#8da4b0',
      500,
      'right',
    )
    return canvas.toDataURL('image/jpeg', 0.96).split(',')[1]
  }
  const gl = renderer.getContext()
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
}
