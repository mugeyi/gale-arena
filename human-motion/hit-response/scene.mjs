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

  const { rig } = await import('/rig.mjs')
  const pools = await Promise.all(
    ['old', 'new'].map(async (k) => {
      const dir = '/' + k + '/'
      return {
        rig: await rig(
          (f) => import(dir + f),
          (f) => fetch(dir + f).then((r) => r.arrayBuffer()),
        ),
      }
    }),
  )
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

  const { ground } = await import('/old/terrain.js')
  let shot, bearing, sides
  window.start = (c) => {
    shot = c
    sides = pools
    const inputs = sides.map((side) => {
      side.session?.dispose()
      side.session = side.rig.setup(c)
      const run = side.session.trial
      return {
        events: run.tape.events,
        notes: run.notes?.filter((n) => n.id === c.id && n.tick >= c.from - 10 && n.tick <= c.to),
      }
    })
    if (JSON.stringify(inputs[0]) !== JSON.stringify(inputs[1])) throw Error('Input mismatch')
    const frame = sides[0].session.at(c.w)
    bearing = frame.unit.a + (frame.unit.team ? Math.PI : 0)
    if (!inputs[0].events.some((e) => e[0] === c.w && e[3] === c.id && e[4] > 0))
      throw Error('Impact missing')
    return inputs[0]
  }

  function render(side, c, t) {
    const f = side.session.at(t)
    const { group, unit: u, b } = f
    const { p } = f
    const lambda = t - b.tick + 1
    const x = u.px + (u.x - u.px) * lambda,
      z = u.pz + (u.z - u.pz) * lambda
    const origin = new V(x, ground(x, z), z)
    const rotate = (v) => v.applyAxisAngle(new V(0, 1, 0), -bearing)
    const cam = rotate(
      new V(Math.sin(c.az) * Math.cos(c.el), Math.sin(c.el), Math.cos(c.az) * Math.cos(c.el)),
    )
    const focus = rotate(new V(c.x, c.y, c.z ?? 0.09)).add(origin)
    camera.position
      .copy(focus)
      .addScaledVector(cam, c.width / (2 * camera.aspect * Math.tan((camera.fov * Math.PI) / 360)))
    camera.lookAt(focus)
    camera.updateMatrixWorld()
    world.add(group)
    sun.position.copy(origin).add(new V(3.5, 4, 4))
    sun.target.position.copy(origin)
    groundMesh.position.y = origin.y - 0.007
    grid.position.y = origin.y - 0.004
    // Isolate the soldier only after solving contacts in the full scene.
    if (c.solo) {
      for (const o of group.children) {
        o.visible = o === p.root || o === p.weapon.mesh
        if (o === p.weapon.mesh) {
          o.setMatrixAt(0, p.weapon.mat)
          o.count = 1
          o.instanceMatrix.needsUpdate = true
        }
      }
    }
    if (c.isolated) {
      for (const o of group.children) {
        o.visible =
          o === p.root ||
          o.isLineSegments ||
          /^(arc2fine|greatfine|backKit2fine|looseArrow|bladeLoop2)/.test(o.name)
      }
    }
    renderer.render(world, camera)
    if (c.solo || c.isolated) for (const o of group.children) o.visible = true
    world.remove(group)

    const layer = (pattern) => p.layers.filter((l) => pattern.test(l.name)).reduce((v, l) => v + l.weight, 0)
    const weight = layer(
      c.mode === 'block'
        ? /^MixBlock/
        : c.mode === 'stop'
          ? /^Act_0[7-9]/
          : c.mode === 'bow'
            ? /^Act_1[89]/
            : /^(Mix)?Hit/,
    )
    const fire = side.session.trial.tape.events.filter(
      (e) => e[1] === 'fire' && e[2] === c.id && e[0] <= t,
    ).length
    const project = (v) => {
      const r = v.clone().project(camera)
      return [((1 + r.x) * w) / 2, ((1 - r.y) * h) / 2]
    }
    return {
      weight,
      fire,
      loose: layer(/^MixLoose/),
      tip: c.solo ? project(p.weapon.tip) : null,
      held: group.getObjectByName('looseArrow')?.count ?? 0,
    }
  }
  window.draw = (t) => {
    const c = shot
    rect(0, 0, 1920, 1080, '#0d1b25')
    rect(0, 0, 1920, 4, '#385564')
    rect(0, 0, (1920 * (t - c.from)) / (c.to - c.from), 4, gold)
    text('将弈', 40, 54, 31, gold, 700)
    text('受击过渡', 130, 54, 29)
    text('镜头 ' + c.no, 624, 54, 24, accent, 600, 'right')
    text(c.title + '     /     ' + c.what, 652, 54, 28, pale, 600)
    text('第 ' + t.toFixed(2) + ' 步', 1670, 54, 24, muted, 500, 'right')
    const hold = t === c.w || Math.abs(t - c.w - c.pause) < 0.00001
    text(hold ? '定格' : c.speed.toFixed(2) + ' ×', 1877, 55, 30, gold, 700, 'right')
    for (const [j, side] of sides.entries()) {
      const x = j * 961,
        col = j ? gold : accent
      const marks = render(side, c, t)
      ctx.drawImage(renderer.domElement, x, 82, w, h)
      rect(x + 30, 109, 128, 56, 'rgba(9,22,31,.86)')
      rect(x + 30, 109, 5, 56, col)
      text(j ? '新版' : '上版', x + 65, 149, 31, col, 700)
      ctx.save()
      ctx.translate(x, 82)
      ctx.beginPath()
      ctx.rect(0, 0, w, h)
      ctx.clip()

      const d = t - c.w
      if (c.solo && c.mode === 'stop') {
        ctx.beginPath()
        ctx.arc(...marks.tip, 16, 0, 2 * Math.PI)
        ctx.lineWidth = 3
        ctx.strokeStyle = col
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(...marks.tip, 18, 0, 2 * Math.PI)
        ctx.lineWidth = 1.5
        ctx.strokeStyle = '#233643'
        ctx.stroke()
      }
      ctx.restore()
      let label, action
      switch (c.mode) {
        case 'stop':
          label = '突刺权重'
          action =
            d < 0 ? '重击前' : d === 0 ? '重击打断' : marks.weight > 0.01 ? '仍有突刺动作' : '回到持枪姿势'
          break
        case 'counter':
          label = '受击权重'
          action =
            t < 73
              ? '准备突刺'
              : d < 0
                ? '已锁定'
                : t < 76
                  ? '受击，继续出手'
                  : t === 76
                    ? '突刺命中'
                    : '收枪'
          break
        case 'block':
          label = '格挡权重'
          action =
            d < 0 ? '接敌出剑' : d === 0 ? '来剑被挡' : d < 2 ? '盾面受压' : d < 5 ? '盾面回弹' : '回到戒备'
          break
        case 'fire':
          label = '受击权重'
          action = d < 0 ? '满弓瞄准' : marks.fire ? '已发 ' + marks.fire + ' 箭' : '已锁定，尚未离弦'
          break
        case 'bow':
          label = '拉弓权重'
          action =
            d < 0
              ? '瞄准'
              : d === 0
                ? '撤销射击'
                : marks.loose > 0.005
                  ? '混入松弦动作'
                  : marks.held
                    ? '手中有箭'
                    : '已收弓，未发箭'
          break
      }
      text(action, x + 38, 969, 30, col, 600)
      text(label, x + 454, 969, 24, muted)
      rect(x + 584, 951, 213, 11, '#2b414d')
      rect(x + 584, 951, 213 * marks.weight, 11, col)
      text(Math.round(100 * marks.weight) + '%', x + 915, 970, 30, col, 700, 'right')
    }
    rect(959, 82, 2, h + 96, '#344852')
    rect(40, 1007, 1840, 1, '#314653')
    text(
      '第八轮实验场   /   ' +
        (c.variant ?? 'I') +
        '     ·     ' +
        c.key +
        '    ' +
        c.id +
        ' 号    ·    ' +
        (c.solo || c.isolated ? '单人特写' : '同场回放') +
        '    ·    第 ' +
        c.w +
        ' 步受击',
      40,
      1052,
      21,
      muted,
    )
    text(
      '动作改编自 0 A.D.   /   Wildfire Games and contributors     ·     CC BY-SA 3.0',
      1877,
      1052,
      21,
      muted,
      400,
      'right',
    )
    return canvas.toDataURL('image/jpeg', 0.961).split(',')[1]
  }
  const gl = renderer.getContext(),
    ext = gl.getExtension('WEBGL_debug_renderer_info')
  return gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
}
