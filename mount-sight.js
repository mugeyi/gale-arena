// Edge depth test of the actual low-detail character meshes. Blacken only
// pixels obscured by other people or mounts, with no change to combat state.
import { chromium } from 'playwright'
import { once } from 'node:events'
import { writeFileSync } from 'node:fs'
import { serve } from './server.js'
import assert from 'node:assert/strict'
const host = serve(0)
await once(host, 'listening')
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
const tag = process.argv[2] ?? 'sight'
const early = tag === 'sight-old'
const errors = []
try {
  const p = await browser.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
    else if (m.text().startsWith('case ')) console.log(m.text())
  })
  await p.route('**/mount-view.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!DOCTYPE html><link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>',
    }),
  )
  await p.goto('http://127.0.0.1:' + host.address().port + '/mount-view.html')
  const out = await p.evaluate(async (early) => {
    const T = await import('three')
    const { soldiers } = await import('./art.js')
    const { init, ground } = await import('./sim.js')
    const { plans } = await import('./orders.js')
    const { isMounted } = await import('./cavalry.js')
    const { stepView } = await import('./view-motion.js')
    const { followHeight } = await import('./dismount-motion.js')
    const { closeArcher, focusHeight, archerOffset } = await import('./archer-camera.js')
    const { riderLens } = early ? {} : await import('./mount-camera.js')
    function old(u, units) {
      const controls = { target: new T.Vector3(u.x, ground(u.x, u.z) + focusHeight(u), u.z) }
      if (closeArcher(u)) {
        return archerOffset(u, units)
      }
      // Prefer a broadside view with a clear line to the selected unit.
      let best = Infinity,
        offset
      for (const lift of [1.25, 3.6, 5.4])
        for (const angle of [1.2, -1.2, 1.85, -1.85, 0.65, -0.65, 2.45, -2.45]) {
          const dx = u.sign * Math.cos(u.a + angle),
            dz = u.sign * Math.sin(u.a + angle)
          let score = lift * 0.35 + Math.abs(Math.cos(angle))
          for (const v of units) {
            if (!v.hp || v.id === u.id) continue
            const x = v.x - u.x,
              z = v.z - u.z,
              d = x * dx + z * dz
            if (d <= 0 || d > 8) continue
            const width = v.r + 0.34
            const cover = 1 - Math.abs(z * dx - x * dz) / width
            if (cover > 0)
              score +=
                cover *
                Math.max(
                  0,
                  ground(v.x, v.z) + (isMounted(v) ? 3.1 : 2.1) - controls.target.y - (lift * d) / 7,
                ) *
                4
          }
          if (score < best) {
            best = score
            offset = new T.Vector3(dx * 7, lift, dz * 7)
          }
        }
      return offset
    }
    const gl = new T.WebGLRenderer({ alpha: false, powerPreference: 'high-performance' })
    const w = 384,
      h = 216,
      canvas = new T.WebGLRenderTarget(w, h)
    gl.setSize(w, h)
    gl.setRenderTarget(canvas)
    gl.setClearColor(0)
    gl.autoClear = false
    const clip = new T.PerspectiveCamera(40, 16 / 9, 0.095, 520)
    const scene = new T.Scene(),
      render = soldiers(scene)
    const rgb = new Uint8Array(w * h * 4)
    function read() {
      gl.readRenderTargetPixels(canvas, 0, 0, w, h, rgb)
      let n = 0,
        above = 0
      for (let i = 0; i < rgb.length; i += 4)
        if (rgb[i]) {
          n++
          if (i >> 2 > w * h * 0.28) above++
        }
      return { n, above }
    }
    scene.overrideMaterial = new T.MeshBasicMaterial()
    function visible(b, id, view) {
      clip.position.copy(view.aim).add(view.offset)
      clip.lookAt(view.aim)
      gl.clear()
      const bodies = () => /^(body|arm|hand|leg|fingers|boot|shoe|pad)/
      function pass(front) {
        const units = b.units.slice()
        units[Symbol.iterator] = function* () {
          for (const u of b.units) if ((u.id === id) === front) yield u
        }
        render({ ...b, units }, b.tick, 0, clip, false)
        for (const m of scene.children)
          if (m.isInstancedMesh) {
            m.visible = !!m.count && (!front || bodies().test(m.name))
          } else m.visible = false
        scene.overrideMaterial.color.setHex(front ? 0xffffff : 0)
        gl.render(scene, clip)
        return read()
      }
      const ref = pass(true),
        remain = pass(false)
      if (ref.n === 0 || remain.n > ref.n) throw Error('invalid actor reference')
      return { pixels: ref.n, seen: remain.n, above: remain.above }
    }
    const rows = []
    // First six fixed by the replays, the next six selected by events alone.
    for (const [seed, j, id, from, exit, end] of [
      [17, 9, 86, 141, 188, 243],
      [17, 1, 38, 742, 763, 811],
      [17, 1, 43, 706, 728, 822],
      [17, 9, 99, 868, 896, 933],
      [17, 1, 45, 610, 643, 694],
      [17, 11, 96, 580, 606, 682],
      [31159, 1],
      [12511, 9],
      [54973, 11],
      [17539, 2],
      [42187, 5],
      [26429, 6],
      // Untuned follow-up seeds. Take the first surviving dismount from
      // each. The event filter is blind to screen position and coverage.
      [39763, 1],
      [42139, 2],
      [19141, 3],
      [90347, 4],
      [96031, 5],
      [66373, 7],
      [55667, 8],
      [63703, 9],
      [77237, 10],
      [74071, 11],
    ]) {
      let member = id,
        lo = from,
        hit = exit,
        hi = end
      if (member == null) {
        const scan = init(seed, plans[0], plans[j])
        while (!scan.result) stepView(scan)
        const actor = scan.units
          .filter((v) => v.up && (v.dead || scan.tick) > v.up + 10)
          .sort((a, b) => a.fall - b.fall)[0]
        if (!actor) continue
        member = actor.id
        hit = actor.fall
        lo = hit - 32
        hi = actor.up + 9
      }
      const b = init(seed, plans[0], plans[j])
      while (b.tick < lo) stepView(b)
      const u = b.units[member]
      const lens = early ? null : riderLens()
      const initial = old(u, b.units)
      const shots = []
      let last,
        peak = 0,
        maxStep = 0
      while (b.tick <= hi && !b.result) {
        const t = b.tick
        const base = {
          aim: new T.Vector3(u.x, ground(u.x, u.z) + followHeight(u, t, focusHeight(u)), u.z),
          offset: initial,
        }
        const auto = lens?.(b, t, u, t === lo ? 0 : 1)
        if (auto) {
          if (last) {
            peak = Math.max(peak, last.angleTo(auto.offset))
            maxStep = Math.max(maxStep, auto.offset.distanceTo(last))
          }
          last = auto.offset.clone()
        }
        if ((t - hit) % 2 === 0) {
          const data = visible(b, member, base)
          const follow = auto && visible(b, member, auto)
          shots.push({ t, data, follow, pitch: auto && Math.asin(auto.offset.y / auto.offset.length()) })
        }
        stepView(b)
      }
      if (!shots.length || u.fall !== hit) throw Error('empty pass')
      rows.push({ seed, j, member, hit, up: u.up, dead: u.dead, peak, maxStep, shots })
      console.log('case ' + seed + ' #' + member + ' ' + shots.length)
    }
    gl.dispose()
    return rows
  }, early)
  assert.deepEqual(errors, [])
  assert(out.length >= 18)
  if (!early)
    for (const row of out) {
      assert(row.peak < 0.09 && row.maxStep < 0.56, row.seed + ' lens motion')
      assert(row.shots.every((x) => x.follow.pixels > 100 && x.pitch > 0 && x.pitch < 1.4))
    }
  function summary(samples, key) {
    const ratios = samples.map((x) => x[key].seen / x[key].pixels)
    const hud = samples.map((x) => x[key].above / x[key].pixels)
    const avg = (x) => +((100 * x.reduce((p, n) => p + n, 0)) / x.length).toFixed(2)
    return {
      n: ratios.length,
      average: avg(ratios),
      clearOfPanel: avg(hud),
      low: ratios.filter((r) => r < 0.4).length,
      blocked: ratios.filter((r) => r < 0.1).length,
    }
  }
  const stats = []
  for (const [name, set] of [
    ['viewer', out.slice(0, 6)],
    ['extra', out.slice(6, 12)],
    ['validation', out.slice(12)],
    ['all', out],
  ]) {
    const samples = set.flatMap((r) =>
      r.shots.filter((x) => x.t >= r.hit - 6 && x.t <= (r.up || r.dead) + 6),
    )
    stats.push({ name, old: summary(samples, 'data'), follow: !early && summary(samples, 'follow') })
  }
  const result = { edge: browser.version(), resolution: [384, 216], errors, stats, rows: out }
  writeFileSync('mounts-v24/' + tag + '.json', JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(stats))
  if (!early) {
    const v = stats.find((s) => s.name === 'all')
    assert(v.follow.average > v.old.average && v.follow.blocked < v.old.blocked)
  }
} finally {
  await browser.close()
  host.close()
}
