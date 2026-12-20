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
    ['old', 'new', 'was', 'now'].map(async (k) => {
      const dir = '/' + k + '/'
      return {
        rig: await rig(
          (f) => import(dir + f),
          (f) => fetch(dir + f).then((r) => r.arrayBuffer()),
          k === 'was' || k === 'now',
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

  const { points } = await import('/points.mjs')
  const { ground } = await import('/old/terrain.js')
  let shot, bearing, sides
  window.start = (c) => {
    shot = c
    sides = c.game ? pools.slice(2) : pools.slice(0, 2)
    const inputs = sides.map((side) => {
      side.session?.dispose()
      side.session = side.rig.setup(c)
      const run = side.session.trial
      return { events: run.tape.events, notes: run.notes?.filter((n) => n.id === c.id && n.end === c.w) }
    })
    if (JSON.stringify(inputs[0]) !== JSON.stringify(inputs[1])) throw Error('Input mismatch')
    const frame = sides[0].session.at(c.w)
    if (frame.p.weapon?.kind !== '飞箭') throw Error('No shot at W')
    bearing = frame.unit.look ?? frame.unit.a
    return inputs[0]
  }

  function render(side, c, t) {
    const f = side.session.at(t)
    const { group, unit: u, b } = f
    const item = points(f, t)
    const lambda = t - b.tick + 1
    const x = u.px + (u.x - u.px) * lambda,
      z = u.pz + (u.z - u.pz) * lambda
    const origin = new V(x, ground(x, z), z)
    const rotate = (v) => v.applyAxisAngle(new V(0, 1, 0), -bearing)
    const cam = rotate(
      new V(Math.sin(c.az) * Math.cos(c.el), Math.sin(c.el), Math.cos(c.az) * Math.cos(c.el)),
    )
    const focus = rotate(new V(c.x, c.y, u.k === 4 ? 0.16 : 0.09)).add(origin)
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
    renderer.render(world, camera)
    world.remove(group)
    const project = (v) => {
      const r = v.clone().project(camera)
      return [((1 + r.x) * w) / 2, ((1 - r.y) * h) / 2]
    }

    if (!c.close) return
    if (!item?.tail) throw Error('Missing nock at ' + t)
    return { tail: project(item.tail), string: project(item.string), gap: item.gap }
  }
  window.draw = (t) => {
    const c = shot
    rect(0, 0, 1920, 1080, '#0d1b25')
    rect(0, 0, 1920, 4, '#385564')
    rect(0, 0, (1920 * (t - c.from)) / (c.to - c.from), 4, gold)
    text('将弈', 40, 54, 31, gold, 700)
    text('弓箭离弦', 130, 54, 29)
    text('镜头 ' + c.no, 624, 54, 24, accent, 600, 'right')
    text(c.title + '     /     ' + c.what, 652, 54, 28, pale, 600)
    text('第 ' + t.toFixed(2) + ' 步', 1670, 54, 24, muted, 500, 'right')
    const hold = c.close && (t === c.w || Math.abs(t - c.w - 0.48) < 0.001)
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
      const track = c.close && d < 0.83
      if (track) {
        ctx.shadowColor = '#091720'
        ctx.shadowBlur = 5
        const circle = (p, r, colour, fill = false) => {
          ctx.beginPath()
          ctx.arc(...p, r, 0, 2 * Math.PI)
          ctx.lineWidth = 3.7
          ctx.strokeStyle = colour
          ctx.fillStyle = colour
          fill ? ctx.fill() : ctx.stroke()
        }
        if (marks.gap > 0.01) {
          ctx.beginPath()
          ctx.moveTo(...marks.string)
          ctx.lineTo(...marks.tail)
          ctx.strokeStyle = '#fff5c49c'
          ctx.setLineDash([4, 5])
          ctx.lineWidth = 2.2
          ctx.stroke()
          ctx.setLineDash([])
        }
        circle(marks.string, 14, '#58f0fc')
        circle(marks.tail, 5.5, '#ffd05e', true)
      }
      ctx.restore()
      if (track) {
        text('●  箭尾', x + 42, 971, 26, '#ffcf64', 600)
        text('○  两段弦交点', x + 194, 971, 26, '#79eaf6', 600)
        text('三维间距', x + 540, 971, 25, muted)
        text(
          (marks.gap < 0.0001 ? '< 0.1' : (marks.gap * 1000).toFixed(1)) + ' mm',
          x + 904,
          972,
          32,
          col,
          700,
          'right',
        )
      } else {
        const phase =
          d < -15
            ? '跑动接近'
            : d < -7
              ? '取箭'
              : d < -2
                ? '开弓'
                : d < 0
                  ? '靠弦瞄准'
                  : d < 0.01
                    ? '松指'
                    : d < 0.8
                      ? '弓弦前送'
                      : d < 2.2
                        ? '飞箭出弓'
                        : '收势'
        text(phase, x + 42, 971, 30, col, 600)
        text(c.w + ' 步松指', x + 902, 971, 26, muted, 500, 'right')
      }
    }
    rect(959, 82, 2, h + 96, '#344852')
    rect(40, 1007, 1840, 1, '#314653')
    text(
      (c.game ? '正式规则     ·     ' : '第八轮实验场   /   I 组     ·     ') +
        c.key +
        '    ' +
        c.id +
        ' 号     ·     ' +
        (c.close
          ? t < c.w
            ? '松指前'
            : t === c.w
              ? '松指瞬间'
              : t < c.w + 0.84
                ? '松指后 ' + Math.round((t - c.w) * 50) + ' ms'
                : '箭尾离开弓弦'
          : '同场回放'),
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
