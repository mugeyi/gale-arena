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
  const { weapon, silhouette } = await import('/old/combat-lab/flight/space.js')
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
      return { ...contact(trial, c.id), events: trial.tape.events }
    })
    if (JSON.stringify(pair[0]) !== JSON.stringify(pair[1])) throw Error('Replay mismatch')
    anchor = pair[0]
    const u = pools[0].session.trial.tape.seek(anchor.event.tick).units[c.id]
    bearing = c.pair ? 0 : u.a + (u.team ? Math.PI : 0)
    shot = { ...c, w: anchor.event.hit.t }
    return anchor
  }
  const projected = (v) => {
    const p = v.clone().project(camera)
    return [((1 + p.x) * w) / 2, ((1 - p.y) * h) / 2]
  }
  function render(side, c, t, ref) {
    const { group, p, unit: u, b } = side.session.at(t)
    if (p.weapon?.kind !== '骑枪') throw Error('Missing lance at ' + t)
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
    const focus = c.pair
      ? origin
          .clone()
          .lerp(locate(b.units[anchor.event.target]), 0.5)
          .add(new V(0, c.y, 0))
      : rotate(new V(c.x, c.y, c.z ?? 0.1)).add(origin)
    const width = c.wide
      ? Math.max(c.width, origin.distanceTo(locate(b.units[anchor.event.target])) + 3.95)
      : c.width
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
    const d = clearance(group.getObjectByName('Mount-' + c.id), p.weapon.mat)
    return {
      tip: projected(p.weapon.tip),
      lock: ref && projected(ref),
      error: ref && 1000 * p.weapon.tip.distanceTo(ref),
      clearance: d.clearance,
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
  // Project both end spheres. Their convex hull is the outline of the
  // judgement capsule in perspective, independent of the rendered mesh.
  function outline(c) {
    const { event } = anchor,
      b = pools[0].session.trial.tape.seek(event.tick)
    const part = silhouette(b.units[event.hit.who], event.hit.t - event.tick + 1).parts.find(
      (q) => q.part === event.hit.part,
    )
    const points = []
    for (const center of [part.a, part.b]) {
      const v = new V(...center),
        eye = camera.position.clone().sub(v),
        d = eye.length()
      const r = part.r * Math.sqrt(1 - (part.r / d) ** 2)
      const a = eye.clone().cross(camera.up).setLength(r),
        z = eye.clone().cross(a).setLength(r)
      v.addScaledVector(eye, (part.r / d) ** 2)
      for (let i = 0; i < 72; i++) {
        const h = (i * Math.PI) / 36
        points.push(projected(v.clone().addScaledVector(a, Math.cos(h)).addScaledVector(z, Math.sin(h))))
      }
    }
    points.sort((a, b) => a[0] - b[0] || a[1] - b[1])
    const half = (pts) => {
      const q = []
      for (const p of pts) {
        while (q.length > 1) {
          const a = q.at(-2),
            b = q.at(-1)
          if ((b[0] - a[0]) * (p[1] - a[1]) > (b[1] - a[1]) * (p[0] - a[0])) break
          q.pop()
        }
        q.push(p)
      }
      return q.slice(0, -1)
    }
    const hull = half(points).concat(half(points.reverse()))
    ctx.save()
    ctx.beginPath()
    for (const p of hull) ctx.lineTo(...p)
    ctx.closePath()
    ctx.fillStyle = 'rgba(141,214,251,.1)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(221,241,255,.88)'
    ctx.lineWidth = 2.5
    ctx.setLineDash([9, 7])
    ctx.stroke()
    ctx.restore()
    rect(w - 302, 24, 278, 48, 'rgba(7,20,30,.78)')
    text('虚线  ·  对方' + c.shape + '判定区', w - 163, 57, 23, pale, 500, 'center')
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
    const active = t >= anchor.field.open && d <= 0
    const tick = hit ? anchor.event.tick : Math.ceil(t)
    const ref = active
      ? new V(
          ...weapon(anchor.field, pools[0].session.trial.tape.seek(tick).units[c.id], t, t - tick + 1).blade
            .b,
        )
      : null
    rect(0, 0, 1920, 1080, ink)
    text('马背接战', 38, 54, 31, pale, 600)
    text(String(c.no).padStart(2, '0') + '   /   ' + c.title, 213, 54, 32, accent, 600)
    text(c.subtitle, 527, 53, 26, muted)
    text(
      hit ? '首次接触   ·   定格' : t === c.pause ? '收枪   ·   定格' : c.speed + '× 慢放',
      1115,
      53,
      26,
      hit || t === c.pause ? gold : pale,
      600,
      'right',
    )
    if (!c.detail) {
      circle([1258, 44], 6, dot, true)
      text('画面枪尖', 1280, 53, 24)
      circle([1445, 44], 11, cyan)
      text('判定枪尖', 1472, 53, 24)
      text('三维偏差  /  mm', 1878, 53, 23, muted, 500, 'right')
    } else text('枪杆与护手包络到自身马颈的净空  /  mm', 1878, 53, 25, muted, 500, 'right')
    const stage = hit
      ? anchor.event.code === 'shaft'
        ? '枪杆先接触'
        : '枪尖先接触'
      : !active
        ? d < 0
          ? '接近'
          : d > 3
            ? '收枪'
            : '接触后'
        : '判定中'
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
      if (c.shape && hit) outline(c)
      if (!c.detail) marks(m)
      rect(24, 24, 116, 52, 'rgba(7,20,30,.84)')
      rect(24, 24, 5, 52, colour)
      text(i ? '新版' : '旧版', 82, 60, 29, colour, 600, 'center')
      ctx.restore()
      const clipped = m.clearance < 0
      const col = clipped ? '#ff9883' : colour
      const label = clipped ? '包络重叠' : '马颈净空'
      const value = Math.abs(m.clearance).toFixed(1) + ' mm'
      text(stage, x + 36, 969, 28, pale, 600)
      text(label, x + 269, 969, 24, muted)
      text(value, x + 531, 970, 30, col, 600, 'right')
      if (!c.detail) {
        text('尖端差', x + 606, 969, 24, muted)
        text(ref ? m.error.toFixed(1) + ' mm' : '—', x + 914, 970, 32, colour, 700, 'right')
      } else {
        text(clipped ? '护手靠近马颈' : '留有间距', x + 912, 970, 28, col, 600, 'right')
      }
    }
    rect(959, 82, 2, h + 96, '#344852')
    rect(40, 1007, 1840, 2, '#314653')
    rect(40, 1007, (1840 * (d + c.pre)) / (c.pre + c.post), 2, accent)
    rect(40 + (1840 * c.pre) / (c.pre + c.post) - 2, 1003, 4, 10, gold)
    const badge = c.variantName ? '补充穿越 · ' + c.variantName : c.key
    text(
      '实验 I    /    ' +
        badge +
        '     ·     第 ' +
        t.toFixed(3) +
        ' 步     ·     ' +
        (hit ? '首次接触' : (d < 0 ? '接触前 ' : '接触后 ') + Math.abs(d * 50).toFixed(1) + ' ms'),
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
