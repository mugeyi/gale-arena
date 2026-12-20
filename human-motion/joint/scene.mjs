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
  world.fog = new T.Fog(0x546776, 11, 35)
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

  const { points } = await import('/points.mjs')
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

  const ink = '#0c1a26',
    cyan = '#47f6ff',
    dot = '#ffcb42'
  let shot, bearing, anchor
  window.start = (c) => {
    window.samples = []
    const pair = pools.map((side) => {
      side.session?.dispose()
      side.session = side.rig.setup(c)
      const trial = side.session.trial
      return { w: c.w, events: trial.tape.events }
    })
    if (JSON.stringify(pair[0]) !== JSON.stringify(pair[1])) throw Error('Replay mismatch')
    anchor = pair[0]
    const u = pools[0].session.trial.tape.seek(Math.ceil(anchor.w)).units[c.id]
    bearing = u.a + (u.team ? Math.PI : 0)
    shot = { ...c, w: anchor.w }
    return anchor
  }
  const projected = (v) => {
    const p = v.clone().project(camera)
    return [((1 + p.x) * w) / 2, ((1 - p.y) * h) / 2]
  }
  function render(side, c, t, ref) {
    const pose = side.session.at(t)
    const { group, p, unit: u, b } = pose
    const arrow = c.bow && ref ? points(pose, t) : null
    if (c.hold && ref) ref = p.hand
    const tip = c.bow
      ? ref
        ? c.hold
          ? arrow.tail
          : arrow.tip
        : p.hand
      : c.part === '盾心'
        ? new V(0.06, 0, 0).applyMatrix4(p.shield.mat)
        : p.weapon?.tip
    if (!tip) throw Error('missing tip ' + c.key + ' ' + t)
    const f = t - b.tick + 1
    const locate = (v) => {
      const x = v.px + (v.x - v.px) * f,
        z = v.pz + (v.z - v.pz) * f
      return new V(x, ground(x, z), z)
    }
    const origin = locate(u)
    const rotate = (v) => v.applyAxisAngle(new V(0, 1, 0), -bearing)
    const cam = rotate(
      new V(Math.sin(c.az) * Math.cos(c.el), Math.sin(c.el), Math.cos(c.az) * Math.cos(c.el)),
    )
    const focus = rotate(new V(c.x, c.y, c.z ?? 0.1)).add(origin)
    const width = c.width
    camera.position
      .copy(focus)
      .addScaledVector(cam, width / (2 * camera.aspect * Math.tan((camera.fov * Math.PI) / 360)))
    camera.lookAt(focus)
    camera.updateMatrixWorld()
    world.add(group)
    sun.position.copy(focus).add(new V(3.5, 5, 4))
    sun.target.position.copy(focus)
    groundMesh.position.y = origin.y - 0.007
    grid.position.y = origin.y - 0.004
    renderer.render(world, camera)
    world.remove(group)
    return {
      stringMM: arrow?.gap * 1000,
      tip: projected(tip),
      lock: ref && projected(ref),
      error: ref && 1000 * tip.distanceTo(ref),
    }
  }
  const circle = (a, r, col, fill = false, width = 3) => {
    ctx.beginPath()
    ctx.arc(a[0], a[1], r, 0, Math.PI * 2)
    if (fill) {
      ctx.fillStyle = col
      ctx.fill()
    } else {
      ctx.lineWidth = width
      ctx.strokeStyle = col
      ctx.stroke()
    }
  }
  function marks(m) {
    const { tip, lock } = m
    if (lock) {
      ctx.beginPath()
      ctx.moveTo(...tip)
      ctx.lineTo(...lock)
      ctx.strokeStyle = '#0b1419'
      ctx.lineWidth = 5
      ctx.stroke()
      ctx.strokeStyle = cyan
      ctx.lineWidth = 2
      ctx.stroke()
      circle(lock, 14, ink, false, 6)
      circle(lock, 14, cyan)
    }
    circle(tip, 7, ink, true)
    circle(tip, 5, dot, true)
  }
  window.draw = (t) => {
    const c = shot
    const d = t - c.w,
      hit = d === 0
    const ref = hit ? (c.hold ? new V() : new V(...c.ref)) : null
    rect(0, 0, 1920, 1080, ink)
    text('将弈  /  动作', 38, 54, 30, pale, 600)
    text(String(c.no).padStart(2, '0') + '   /   ' + c.title, 252, 54, 31, accent, 600)
    text(c.subtitle, 595, 53, 25, muted)
    text(hit ? c.label + '   ·   定格' : c.speed + '× 慢放', 1150, 53, 26, hit ? gold : pale, 600, 'right')
    circle([1258, 44], 6, dot, true)
    text('画面' + c.part, 1280, 53, 24)
    circle([1445, 44], 11, cyan)
    text(c.hold ? '右手握点' : '判定' + c.part, 1472, 53, 24)
    text('三维偏差  /  mm', 1878, 53, 23, muted, 500, 'right')
    const stage = hit
      ? '定格'
      : c.hold
        ? t < c.w - 1.25
          ? '拉弓'
          : '收弓'
        : c.bow
          ? d < 0
            ? '拉弓'
            : '离弦后'
          : d < 0
            ? '起手'
            : '收招'
    const sample = { t, sides: [] }
    window.samples.push(sample)
    for (const [i, side] of pools.entries()) {
      const m = render(side, c, t, ref)
      sample.sides.push(m)
      const colour = i ? accent : gold,
        x = i * 961
      ctx.save()
      ctx.translate(x, 82)
      ctx.beginPath()
      ctx.rect(0, 0, w, h)
      ctx.clip()
      ctx.drawImage(renderer.domElement, 0, 0)
      if (ref) marks(m)
      rect(24, 24, 116, 52, 'rgba(7,20,30,.84)')
      rect(24, 24, 5, 52, colour)
      text(i ? '新版' : '原版', 82, 60, 29, colour, 600, 'center')
      ctx.restore()
      text(stage, x + 36, 969, 28, pale, 600)
      text(c.bow ? '箭尾距弦' : c.label.startsWith('开窗') ? '开窗间隙' : '首触间隙', x + 202, 969, 24, muted)
      const gap = c.bow ? m.stringMM : c.gap[i]
      text(
        !hit || gap == null ? '—' : (!c.bow && gap > 0 ? '+' : '') + gap.toFixed(1) + ' mm',
        x + 525,
        970,
        30,
        colour,
        700,
        'right',
      )
      text(c.hold ? '箭尾距手' : c.part + '差', x + 600, 969, 24, muted)
      text(ref ? m.error.toFixed(1) + ' mm' : '—', x + 915, 970, 32, colour, 700, 'right')
      if (ref && c.error[i] != null && Math.abs(m.error - c.error[i]) > 0.2)
        throw Error(c.key + ' mismatch ' + m.error + ' / ' + c.error[i])
    }
    rect(959, 82, 2, h + 96, '#344852')
    rect(40, 1007, 1840, 2, '#314653')
    rect(40, 1007, (1840 * (d + c.pre)) / (c.pre + c.post), 2, accent)
    rect(40 + (1840 * c.pre) / (c.pre + c.post) - 2, 1003, 4, 10, gold)
    const badge = c.key
    text(
      '实验 J    /    ' +
        badge +
        '     ·     第 ' +
        t.toFixed(3) +
        ' 步     ·     ' +
        (hit ? c.label : c.label + (d < 0 ? '前 ' : '后 ') + Math.abs(d * 50).toFixed(1) + ' ms'),
      40,
      1052,
      22,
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
    return canvas.toDataURL('image/jpeg', 0.96).split(',')[1]
  }
  const gl = renderer.getContext(),
    ext = gl.getExtension('WEBGL_debug_renderer_info')
  return gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
}
