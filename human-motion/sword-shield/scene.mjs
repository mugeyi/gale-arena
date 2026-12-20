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
  const sides = await Promise.all(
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

  let shot
  window.start = (c) => {
    shot = c
    const inputs = sides.map((side) => {
      side.session?.dispose()
      side.session = side.rig.setup(c)
      const run = side.session.trial
      return { events: run.tape.events, notes: run.notes.filter((n) => n.id === c.id && n.end === c.w) }
    })
    if (JSON.stringify(inputs[0]) !== JSON.stringify(inputs[1])) throw Error('Input mismatch')
    return inputs[0]
  }
  function render(side, c, t) {
    const cam = new V(Math.sin(c.az) * Math.cos(c.el), Math.sin(c.el), Math.cos(c.az) * Math.cos(c.el))
    const { group, p, blade } = side.session.at(t)
    const origin = new V().setFromMatrixPosition(p.root.matrixWorld)
    const focus = origin.clone().add(new V(c.x, c.y, 0.07))
    camera.position
      .copy(focus)
      .addScaledVector(cam, c.width / (2 * camera.aspect * Math.tan((camera.fov * Math.PI) / 360)))
    camera.lookAt(focus)
    camera.updateMatrixWorld()
    world.add(group)
    if (c.solo) {
      for (const child of group.children) {
        if (child.name.startsWith('Soldier-')) child.visible = child === p.root
        if (child.isLineSegments) child.visible = false
        if (child.isInstancedMesh) {
          const m = child === p.shield.mesh ? p.shield.mat : child.name === 'gear01' ? blade : null
          if (m) {
            child.setMatrixAt(0, m)
            child.instanceMatrix.needsUpdate = true
          }
          child.count = m ? 1 : 0
        }
      }
    }
    sun.position.copy(origin).add(new V(3.5, 4, 4))
    sun.target.position.copy(origin)
    groundMesh.position.y = origin.y - 0.007
    grid.position.y = origin.y - 0.004
    renderer.render(world, camera)
    world.remove(group)
    const project = (v) => {
      const r = v.clone().project(camera)
      return [((1 + r.x) * w) / 2, ((1 - r.y) * h) / 2]
    }
    const mark = (u, r) => new V(0.152 * u + 0.987 * r, 0.933 * u - 0.161 * r, 0).applyMatrix4(blade)
    const face = new V(0.06, 0, 0).applyMatrix4(p.shield.mat)
    const local = face.applyMatrix4(p.root.matrixWorld.clone().invert())
    return {
      axis: project(mark(0.62, 0)),
      bevel: project(mark(0.62, 0.134)),
      back: project(mark(0.62, -0.134)),
      height: local.y,
      extension: local.x,
      point: mark(1, 0).applyMatrix4(p.root.matrixWorld.clone().invert()).x,
    }
  }
  window.draw = (t) => {
    const c = shot
    rect(0, 0, 1920, 1080, '#0d1b25')
    rect(0, 0, 1920, 4, '#385564')
    rect(0, 0, (1920 * (t - c.from)) / (c.to - c.from), 4, gold)
    text('将弈', 40, 54, 31, gold, 700)
    text('直剑  /  盾牌', 130, 54, 29)
    text('镜头 ' + c.no, 624, 54, 24, accent, 600, 'right')
    text(c.title + '     /     ' + c.what, 652, 54, 28, pale, 600)
    text('第 ' + t.toFixed(2) + ' 步', 1670, 54, 24, muted, 500, 'right')
    text(c.speed.toFixed(2) + ' ×', 1877, 55, 30, gold, 700, 'right')
    for (const [j, side] of sides.entries()) {
      const x = j * 961,
        col = j ? gold : accent
      const { axis, bevel, back, height, extension, point } = render(side, c, t)
      ctx.drawImage(renderer.domElement, x, 82, w, h)
      rect(x + 30, 109, 128, 56, 'rgba(9,22,31,.86)')
      rect(x + 30, 109, 5, 56, col)
      text(j ? '新版' : '上版', x + 65, 149, 31, col, 700)
      ctx.save()
      ctx.translate(x, 82)
      ctx.beginPath()
      ctx.rect(0, 0, w, h)
      ctx.clip()
      const line = (a, b, color) => {
        ctx.beginPath()
        ctx.moveTo(...a)
        ctx.lineTo(...b)
        ctx.lineWidth = 3.5
        ctx.strokeStyle = color
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(...b, 5, 0, 2 * Math.PI)
        ctx.fillStyle = color
        ctx.fill()
      }
      ctx.shadowColor = '#081522'
      ctx.shadowBlur = 5
      if (c.edge && t >= c.w - 4 && t < c.w + 2.8) {
        line(axis, bevel, '#ffce6b')
        line(axis, back, '#68f4ff')
      }
      ctx.restore()
      const phase = c.block
        ? t < c.block
          ? '迎击'
          : t < c.block + 1.55
            ? '受力后压'
            : t < c.block + 4.6
              ? '回弹'
              : '复位'
        : c.key === 'walk'
          ? '行进与举盾'
          : t < c.w - 3
            ? '准备'
            : t < c.w
              ? c.bash
                ? '前送'
                : '锁向'
              : t < c.w + 2
                ? '随动'
                : '收招'
      text(phase, x + 42, 971, 29, col, 600)
      if (c.edge) {
        text('●  正刃', x + 478, 971, 25, '#ffce6b', 600)
        text('●  反刃', x + 646, 971, 25, '#68f4ff', 600)
      } else {
        text(c.stab ? '剑尖前伸' : c.block || c.bash ? '盾心前伸' : '盾心高度', x + 490, 971, 25, muted)
        text(
          (c.stab ? point : c.block || c.bash ? extension : height).toFixed(3) + ' m',
          x + 649,
          972,
          31,
          col,
          700,
        )
      }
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
