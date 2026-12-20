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

  const { contact } = await import('/cases.mjs')
  const { points } = await import('/points.mjs')
  const { weapon, arrowAt } = await import('/old/combat-lab/flight/space.js')
  const { clearance } = await import('/neck.mjs')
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
      const lance = c.lance ? contact(trial, c.id) : null
      const w = c.w ?? (c.open ? lance.field.open : lance.event.hit.t)
      const arrow = c.bow ? trial.tape.seek(w).arrows.find((a) => a.start === w && a.id === c.id) : null
      return { ...lance, w, arrow, events: trial.tape.events }
    })
    if (JSON.stringify(pair[0]) !== JSON.stringify(pair[1])) throw Error('Replay mismatch')
    anchor = pair[0]
    const u = pools[0].session.trial.tape.seek(Math.ceil(anchor.w)).units[c.id]
    bearing = (c.bow ? (u.look ?? u.a) : u.a) + (u.team ? Math.PI : 0)
    shot = { ...c, w: anchor.w }
    return anchor
  }
  const projected = (v) => {
    const p = v.clone().project(camera)
    return [((1 + p.x) * w) / 2, ((1 - p.y) * h) / 2]
  }
  function render(side, c, t, ref) {
    const wrist = () =>
      side.session
        .at(t - 1 / 16)
        .p.root.getObjectByName('HandR')
        .quaternion.clone()
    const last = c.wrist ? wrist() : null
    const pose = side.session.at(t)
    const { group, p, unit: u, b } = pose
    const arrow = c.bow ? points(pose, t) : null
    const tip = c.bow ? arrow.tip : p.weapon.tip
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
    // Ease the lens out so both the fingertips and departing arrow
    // remain visible through the first full flight step.
    const pan = c.bow ? Math.min(1, Math.max(0, (t - c.w - 0.36) / 0.73)) : 0
    const follow = pan * pan * (3 - 2 * pan)
    const focus = rotate(new V(c.x + follow * 0.32, c.y, c.z ?? 0.1)).add(origin)
    const width = c.width + follow * 0.57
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
    const d = c.lance ? clearance(group.getObjectByName('Mount-' + c.id), p.weapon.mat) : null
    return {
      tip: projected(tip),
      lock: ref && projected(ref),
      error: ref && 1000 * tip.distanceTo(ref),
      clearance: d?.clearance,
      gap: arrow ? arrow.gap * 1000 : null,
      turn: last ? (last.angleTo(p.root.getObjectByName('HandR').quaternion) * 180) / Math.PI : null,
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
    let ref
    if (c.bow && d >= 0 && d <= 1) ref = new V(...arrowAt(anchor.arrow, t))
    if (c.ref && hit) ref = new V(...c.ref)
    if (c.lance && !c.wrist && t >= anchor.field.open && t <= anchor.event.hit.t) {
      const tick = Math.ceil(t)
      const u = pools[0].session.trial.tape.seek(tick).units[c.id]
      ref = new V(...weapon(anchor.field, u, t, t - tick + 1).blade.b)
    }
    rect(0, 0, 1920, 1080, ink)
    text('将弈  /  动作', 38, 54, 30, pale, 600)
    text(String(c.no).padStart(2, '0') + '   /   ' + c.title, 252, 54, 31, accent, 600)
    text(c.subtitle, 560, 53, 25, muted)
    text(
      hit ? c.label + '   ·   定格' : t === c.pause ? '弦上加速   ·   定格' : c.speed + '× 慢放',
      1150,
      53,
      26,
      hit || t === c.pause ? gold : pale,
      600,
      'right',
    )
    if (!c.wrist) {
      const part = c.bow ? '箭尖' : c.sword ? '剑尖' : '枪尖'
      circle([1258, 44], 6, dot, true)
      text('画面' + part, 1280, 53, 24)
      circle([1445, 44], 11, cyan)
      text('判定' + part, 1472, 53, 24)
      text('三维偏差  /  mm', 1878, 53, 23, muted, 500, 'right')
    } else text('腕部局部转角   /   每 1⁄16 步', 1878, 53, 24, muted, 500, 'right')
    const stage = hit
      ? c.label
      : c.bow
        ? d < 0
          ? '满弓'
          : d <= 0.64
            ? '弓弦推箭'
            : d < 1
              ? '离弦过渡'
              : '飞行'
        : c.open
          ? d < 0
            ? '接近'
            : t < anchor.event.hit.t
              ? '判定中'
              : '接触后'
          : d < 0
            ? '接触前'
            : '接触后'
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
      text(i ? '新版' : '旧版', 82, 60, 29, colour, 600, 'center')
      ctx.restore()
      text(stage, x + 36, 969, 28, pale, 600)
      if (c.bow || c.lance) {
        text(c.bow ? '箭尾距弦' : '马颈净距', x + 230, 969, 24, muted)
        text(
          c.bow && d > 1 ? '已离弦' : (c.bow ? m.gap : m.clearance).toFixed(c.bow ? 2 : 1) + ' mm',
          x + 532,
          970,
          29,
          colour,
          600,
          'right',
        )
      } else text(c.sword ? '直剑  /  盾牌' : '长枪  /  步战', x + 270, 969, 24, muted)
      text(c.wrist ? '转腕' : c.bow ? '箭尖差' : '尖端差', x + 600, 969, 24, muted)
      text(
        c.wrist ? m.turn.toFixed(2) + '°' : ref ? m.error.toFixed(2) + ' mm' : '—',
        x + 915,
        970,
        32,
        colour,
        700,
        'right',
      )
    }
    rect(959, 82, 2, h + 96, '#344852')
    rect(40, 1007, 1840, 2, '#314653')
    rect(40, 1007, (1840 * (d + c.pre)) / (c.pre + c.post), 2, accent)
    rect(40 + (1840 * c.pre) / (c.pre + c.post) - 2, 1003, 4, 10, gold)
    const badge = c.input ? '补充穿越' : c.key
    text(
      '实验 I    /    ' +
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
