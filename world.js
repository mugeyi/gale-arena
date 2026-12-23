import { vegetation, weatherState } from './pass-green.js'
import { ridge } from './pass-ridge.js'
import { passTile, passGround, passSky } from './pass-material.js'
import { riderLens } from './mount-camera.js'
import { followHeight } from './dismount-motion.js'
import { isMounted } from './cavalry.js'
import { renderFraction, trailSample } from './view-motion.js'
import { director } from './director.js'
import { skinBatches } from './skin-batches.js'
import { skinStream } from './skin-stream.js'
import { closeArcher, focusHeight, archerOffset } from './archer-camera.js'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Sculpt, soldiers } from './art.js'
import { ground, clamp } from './sim.js'
let seed = 157
const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
function noise(x, z) {
  let a = Math.floor(x),
    b = Math.floor(z),
    u = x - a,
    v = z - b
  u *= u * (3 - 2 * u)
  v *= v * (3 - 2 * v)
  const h = (i, j) => {
    let s = Math.imul(i, 3266489917) ^ Math.imul(j, 668265263)
    return (Math.imul(s ^ (s >>> 13), 1274126177) >>> 0) / 4294967296
  }
  return (
    (h(a, b) * (1 - u) + h(a + 1, b) * u) * (1 - v) + (h(a, b + 1) * (1 - u) + h(a + 1, b + 1) * u) * v
  )
}
const land = (x, z) =>
  ground(clamp(x, -76, 76), clamp(z, -52, 52)) +
  Math.max(0, Math.abs(z) - 49, Math.abs(x) - 73) * (0.11 + 0.43 * noise(x * 0.1, z * 0.1))
const road = (x, z) => Math.abs(x - 2 * Math.sin(z * 0.19) - 0.19 * z)

// Bake soft ground contact into the existing grid. This only affects the
// colour of the surface, never its height or the movement/visibility rules.
function groundContact(g) {
  const { width, height, widthSegments: nx, heightSegments: nz } = g.parameters
  const shade = new Float32Array(g.attributes.position.count).fill(1)
  const dx = width / nx, dz = height / nz
  function stamp(x, z, rx, rz, strength) {
    const u = (x + width / 2) / dx, v = (z + height / 2) / dz
    const ix = rx / dx, iz = rz / dz
    for (let j = Math.max(0, Math.ceil(v - iz)); j <= Math.min(nz, v + iz); j++) {
      const row = j * (nx + 1), q = 1 - ((j - v) / iz) ** 2
      for (let i = Math.max(0, Math.ceil(u - ix)); i <= Math.min(nx, u + ix); i++) {
        const f = q - ((i - u) / ix) ** 2
        if (f > 0) shade[row + i] = Math.min(shade[row + i], 1 - strength * f * f)
      }
    }
  }
  g.setAttribute('contact', new T.BufferAttribute(shade, 1))
  return stamp
}

// The ground only receives shadows. Trim fully invisible bands from both
// ends of its single indexed draw, without dropping any off-camera casters.
function groundBands(mesh) {
  const g = mesh.geometry
  const { widthSegments: w, heightSegments: h } = g.parameters
  const indices = g.index.array, original = indices.slice()
  const bands = [], point = new T.Vector3()
  let cursor = 0
  for (let z = 0; z < h; z += 16) {
    const end = Math.min(h, z + 16)
    const bounds = new T.Box3()
    for (let i = z * (w + 1); i < (end + 1) * (w + 1); i++)
      bounds.expandByPoint(point.fromBufferAttribute(g.attributes.position, i))
    bands.push({ bounds: bounds.expandByScalar(0.1), start: cursor })
    // Keep adjacent grid rows together in the post-transform vertex cache.
    for (let x = 0; x < w; x += 16) {
      const count = 6 * Math.min(16, w - x)
      for (let row = z; row < end; row++) {
        const start = 6 * (row * w + x)
        indices.set(original.subarray(start, start + count), cursor)
        cursor += count
      }
    }
  }
  const frustum = new T.Frustum(), projection = new T.Matrix4()
  mesh.onBeforeRender = (renderer, scene, camera) => {
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    let first = 0, last = bands.length
    while (first < last && !frustum.intersectsBox(bands[first].bounds)) first++
    while (last > first && !frustum.intersectsBox(bands[last - 1].bounds)) last--
    const start = bands[first]?.start ?? cursor
    g.setDrawRange(start, (bands[last]?.start ?? cursor) - start)
  }
}

function terrain(scene, weather) {
  let g = new T.PlaneGeometry(230, 184, 440, 352).rotateX(-Math.PI / 2),
    p = g.attributes.position,
    colors = []
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i),
      z = p.getZ(i)
    p.setY(i, land(x, z))
    let c = new T.Color(0x4b622f)
      .lerp(new T.Color(0xb39150), 0.27 * noise(x / 16, z / 13) + 0.4 * noise(x / 4, z / 4))
      .multiplyScalar(0.74 + 0.26 * noise(x * 0.16, z * 0.14) + 0.12 * rnd())
    colors.push(c.r, c.g, c.b)
  }
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  const tile = passTile(rnd)
  const contact = groundContact(g)
  let mesh = new T.Mesh(g, passGround(tile, weather))
  groundBands(mesh)
  mesh.receiveShadow = true
  scene.add(mesh)
  // Stitch all four boundaries to the outer foothills without changing the playable mesh.
  const border = [],
    uv = [],
    tints = [],
    faces = []
  const { widthSegments: w, heightSegments: h } = g.parameters
  for (const [count, index] of [
    [w, (i) => i],
    [w, (i) => h * (w + 1) + i],
    [h, (i) => i * (w + 1)],
    [h, (i) => i * (w + 1) + w],
  ]) {
    for (let i = 0; i <= count; i++) {
      const id = index(i)
      for (let j = 0; j <= 8; j++) {
        const k = border.length / 3,
          t = j / 8
        const x = p.getX(id) * (1 + t * 0.68),
          z = p.getZ(id) * (1 + t * 0.68)
        const fall = t * t * (3 - 2 * t)
        const y = p.getY(id) * (1 - fall) + fall * (noise(x / 13, z / 13) * 5 - 4)
        border.push(x, y, z)
        uv.push(0.5 + x / 230, 0.5 - z / 184)
        tints.push(...colors.slice(id * 3, id * 3 + 3))
        if (i && j) faces.push(k - 10, k - 9, k, k - 10, k, k - 1)
      }
    }
  }
  const skirt = new T.BufferGeometry()
  skirt.setAttribute('position', new T.Float32BufferAttribute(border, 3))
  skirt.setAttribute('color', new T.Float32BufferAttribute(tints, 3))
  skirt.setAttribute('contact', new T.BufferAttribute(new Float32Array(border.length / 3).fill(1), 1))
  skirt.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  skirt.setIndex(faces)
  skirt.computeVertexNormals()
  const edgeMaterial = passGround(tile, weather, T.DoubleSide)
  scene.add(new T.Mesh(skirt, edgeMaterial))
  return { grass: vegetation(scene, land, road, noise, weather, contact), tile, contact }
}
function outskirts(scene, tile, contact) {
  // V2 gravel seed after generating the original grass. Keep stones independent of vegetation density.
  seed = 1710766235
  let s = new Sculpt(),
    rock = new T.DodecahedronGeometry(1, 0)
  const stone = () => [0xa98b68, 0xb9a182, 0x907859, 0xc7ac85, 0x8c7357][Math.floor(rnd() * 5)]
  for (let i = 0; i < 1000; i++) {
    let x = rnd() * 180 - 90,
      z = rnd() * 130 - 65,
      h = 0.018 + rnd() ** 3 * 0.085
    if (Math.abs(x) > 76 || Math.abs(z) > 52) h *= 3
    s.add(
      rock,
      stone(),
      x,
      land(x, z),
      z,
      h * 1.55,
      h,
      h * 1.25,
      new T.Quaternion().setFromEuler(new T.Euler(rnd(), rnd(), rnd())),
    )
  }
  let scenery = new T.Mesh(
    s.build(),
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }),
  )
  scenery.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 pt;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npt=position;')
    shader.fragmentShader =
      `varying vec3 pt;
  float grit(vec3 v){
   vec3 p=fract(floor(v)*vec3(.1231,.11369,.13127));
   p+=dot(p,p.yzx+31.32);
   return fract((p.x+p.y)*p.z);
  }
  ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
  #include <color_fragment>
  float shade=.66+.32*grit(pt*13.)+.2*grit(pt*2.);
  diffuseColor.rgb*=shade;
  `,
      )
  }
  scenery.castShadow = true
  scenery.receiveShadow = true
  scene.add(scenery)
  ridge(scene, tile, land, noise, contact)
}
function trail(scene) {
  const size = 64,
    bytes = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    let d = Math.hypot((i % size) - 32, Math.floor(i / size) - 32) / 32
    bytes.set([255, 255, 255, Math.max(0, 1 - d) ** 2 * 255], 4 * i)
  }
  let map = new T.DataTexture(bytes, size, size)
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  const cloud = bytes.slice()
  for (let i = 0; i < size * size; i++) {
    const u = (i % size) / 9, v = Math.floor(i / size) / 9
    const alpha = (bytes[4*i + 3] / 255) ** .66
    cloud[4*i + 3] = 255 * alpha * (.24 + .48 * noise(u,v) + .28 * noise(2*u,2*v))
  }
  const dustMap = new T.DataTexture(cloud, size, size)
  dustMap.magFilter = T.LinearFilter
  dustMap.needsUpdate = true
  const sprite = (n, color, opacity, texture) => {
    let m = new T.InstancedMesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        map: texture,
        color,
        transparent: true,
        depthWrite: false,
        opacity,
        side: T.DoubleSide,
      }),
      n,
    )
    m.frustumCulled = false
    m.material.forceSinglePass = true
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(m)
    return m
  }
  let shadow = sprite(200, 0x171317, 0.89, map),
    dust = sprite(600, 0xe3c49b, 0.49, dustMap),
    o = new T.Object3D()
  const up = new T.Vector3(0, 0, 1), slope = new T.Vector3()
  function align(x, z) {
    slope.set(ground(x - 0.5, z) - ground(x + 0.5, z), 1,
      ground(x, z - 0.5) - ground(x, z + 0.5)).normalize()
    o.quaternion.setFromUnitVectors(up, slope)
  }
  return (b, t, camera, high, detached) => {
    shadow.count = dust.count = 0
    // The hoof shadow follows the departing horse, even while the rider
    // remains in the formation. Never feed auxiliary poses to the battle.
    for (const { x, z, alpha, fall } of detached) {
      o.position.set(x, ground(x, z) + 0.021, z)
      align(x, z)
      o.scale.set(3.06 * alpha, (2.21 + 0.29 * fall) * alpha, 1)
      o.updateMatrix()
      shadow.setMatrixAt(shadow.count++, o.matrix)
    }
    for (let u of b.units) {
      if (u.dead && u.dead <= t) continue
      const blend = renderFraction(u, b, t)
      let x = T.MathUtils.lerp(u.px ?? u.x, u.x, blend),
        z = T.MathUtils.lerp(u.pz ?? u.z, u.z, blend),
        y = ground(x, z),
        r = b.mounts?.[u.mount]?.exit > t ? 0.72 : u.r
      o.position.set(x, y + 0.025, z)
      align(x, z)
      o.scale.set(4 * r, 3 * r, 1)
      o.updateMatrix()
      shadow.setMatrixAt(shadow.count++, o.matrix)
      if (!high || (u.fall && !u.up)) continue
      const horse = isMounted(u)
      const count = horse ? 6 : 2
      const duration = horse ? 22 : 12
      o.quaternion.copy(camera.quaternion)
      for (let j = 0; j < count; j++) {
        // Anchor dust to a real past position even if the unit has since turned.
        const phase = u.id * 3 + Math.floor(j * duration / count)
        const start = Math.floor((t - phase) / duration) * duration + phase
        const at = trailSample(u, start)
        if (!at || at.speed < (horse ? 2.3 : 2.7)) continue
        const age = (t - start) / duration
        const power = Math.min(1, at.speed / (horse ? 6 : 4))
        const offset = (j % 2 ? 1 : -1) * (horse ? .21 : .11)
        const X = at.x + age * age * .78 - Math.sin(at.a)*offset
        const Z = at.z + age * .18 + Math.cos(at.a)*offset
        const rise = age * (horse ? .91 : .26)
        o.position.set(X, ground(X,Z) + .065 + rise, Z)
        const size = (horse ? 3.35 : 1.1) * power * Math.sin(Math.PI*Math.sqrt(age))
        o.scale.set(size * (1 + age * .7),size*.72,1)
        o.updateMatrix()
        dust.setMatrixAt(dust.count++, o.matrix)
      }
    }
    for (const m of [shadow,dust]) if (m.count) {
      m.instanceMatrix.clearUpdateRanges()
      m.instanceMatrix.addUpdateRange(0, 16 * m.count)
      m.instanceMatrix.needsUpdate = true
    }
  }
}
export function world(surface = null, roster = null) {
  // Keep the landscape identical in both panes of a synchronized comparison.
  seed = 157
  const canvas = surface ?? document.querySelector('canvas'),
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(40, 1, 0.095, 520),
    controls = new OrbitControls(camera, canvas)
  // The world root stays at identity. Animated actors already update their
  // whole hierarchy during posing, before the props and reins are attached.
  scene.matrixWorldAutoUpdate = false
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.01
  const auto = director(camera, controls)
  controls.maxPolarAngle = Math.PI * 0.484
  controls.minDistance = 2.2
  controls.maxDistance = 225
  controls.enableDamping = true
  controls.dampingFactor = 0.13
  controls.screenSpacePanning = false
  let sun = new T.DirectionalLight(0xffd6a0, 4.68)
  sun.position.set(-89, 63, -63)
  sun.castShadow = true
  const shadowSize = 3072
  sun.shadow.mapSize.setScalar(shadowSize)
  Object.assign(sun.shadow.camera, { left: -84, right: 84, top: 84, bottom: -84, near: 0.5, far: 300 })
  sun.shadow.normalBias = 0.023
  sun.shadow.bias = -0.00021
  sun.shadow.radius = 1.45
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  let fill = new T.DirectionalLight(0xb3d3ff, 0.32)
  fill.position.set(5, 9, 12)
  scene.add(fill)
  scene.add(sun, new T.HemisphereLight(0xbad8ff, 0x967453, 1.11))
  const weather = weatherState()
  const { grass, tile, contact } = terrain(scene, weather)
  const sky = new T.Mesh(new T.SphereGeometry(370, 48, 28), passSky(tile, sun.position, weather))
  sky.renderOrder = 10
  scene.add(sky)
  scene.fog = new T.Fog(0xc6d1d7, 46, 365)
  // Soft horizon reflection for cloth, leather and polished metal.
  const room = new T.Scene()
  room.background = new T.Color(0x897559)
  const ceiling = new T.Mesh(new T.PlaneGeometry(36, 32), new T.MeshBasicMaterial({ color: 0xdce8fa }))
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.y = 5
  room.add(ceiling)
  const studio = new T.PMREMGenerator(renderer)
  const env = studio.fromScene(room, 0.06)
  scene.environment = env.texture
  scene.environmentIntensity = 0.41
  studio.dispose()
  ceiling.geometry.dispose()
  ceiling.material.dispose()
  outskirts(scene, tile, contact)
  // Terrain, vegetation and ruins are built in world space. Wind and
  // weather animate shader inputs, and grass culling only changes visibility.
  const scenery = new Set(scene.children.filter(child => child !== sky && !child.isLight))
  // Both Basic and PCF sample the native depth texture only. Preserve
  // alpha-tested wind shaders on foliage and skip redundant RGBA writes.
  const solidDepth = new T.MeshDepthMaterial({ colorWrite: false })
  for (const child of scenery) {
    child.updateMatrixWorld(true)
    if (child.castShadow) {
      child.customDepthMaterial ??= solidDepth
      child.customDepthMaterial.colorWrite = false
    }
  }
  const stream = skinStream()
  const renderActors = skinBatches(scene, sun, stream, grass)
  let update = soldiers(scene, undefined, undefined, stream),
    effects = trail(scene)
  let high = true,
    follow = -1,
    framing = true,
    horizontalFit = 1.62
  function reset() {
    setLens(0)
    framing = true
    auto.enable(false)
    follow = -1
    controls.target.set(0, 3.65, 0)
    let factor = Math.max(1, horizontalFit / camera.aspect)
    camera.position.set(0, 53 * factor, 109 * factor)
    controls.update()
  }
  function resize() {
    renderer.setPixelRatio(high ? Math.min(1.5, devicePixelRatio) : Math.min(1, devicePixelRatio))
    const width = Math.max(1, surface ? surface.clientWidth : innerWidth)
    const height = Math.max(1, surface ? surface.clientHeight : innerHeight)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    // Fit the initial deployment between the two roster panels. Keep a
    // margin for the banners. Manual, tracked and split shots are unaffected.
    const edge = roster?.getBoundingClientRect().right
    if (edge) {
      const gap = Math.min(0.26, (edge + 8) / width)
      const extent = 52 / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) * Math.hypot(53, 109))
      horizontalFit = Math.max(1.62, (extent * 1.025) / (0.5 - gap))
    }
    camera.updateProjectionMatrix()
  }
  function quality(q) {
    high = q
    grass.visible = q
    renderer.shadowMap.type = q ? T.PCFShadowMap : T.BasicShadowMap
    sun.shadow.mapSize.setScalar(q ? shadowSize : 2048)
    sun.shadow.map?.dispose()
    sun.shadow.map = null
    resize()
  }
  if (surface) new ResizeObserver(resize).observe(surface)
  else addEventListener('resize', resize)
  resize()
  controls.addEventListener('start', () => {
    setLens(0)
    framing = false
    follow = -1
    auto.enable(false)
  })
  let frameUnits = [],
    angleMode = 0,
    lastFollow = -1,
    riderTrack
  const lens = document.querySelector('#lens')
  function setLens(i) {
    angleMode = i
    if (!lens) return
    lens.textContent = ['随行', '追拍', '俯拍'][i]
    lens.setAttribute('aria-pressed', String(i !== 0))
  }
  if (lens)
    lens.onclick = () => {
      const actor =
        frameUnits[follow] ?? frameUnits.find((u) => u.hp && u.k === 3) ?? frameUnits.find((u) => u.hp)
      if (!actor) return
      const next = follow < 0 ? 1 : (angleMode + 1) % 3
      focus(actor, frameUnits)
      setLens(next)
      lastFollow = -1
    }
  setLens(0)
  reset()
  function focus(u, units = frameUnits) {
    framing = false
    auto.enable(false)
    setLens(0)
    lastFollow = -1
    follow = u.id
    riderTrack = u.mount == null ? null : riderLens()
    controls.target.set(u.x, ground(u.x, u.z) + focusHeight(u), u.z)
    // Paired riders determine their exact offset from the first rendered
    // pose, including a replay opened halfway through recovery.
    if (riderTrack) return
    if (closeArcher(u)) {
      camera.position.copy(controls.target).add(archerOffset(u, units))
      controls.update()
      return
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
    camera.position.copy(controls.target).add(offset)
    controls.update()
  }
  function draw(b, t, settle = 0, pin) {
    frameUnits = b.units
    if (framing) {
      let span = 22
      for (const u of b.units)
        if (u.hp) span = Math.max(span, Math.abs(u.x) + 0.36 * Math.abs(u.z), Math.abs(u.z) * 1.22)
      const radius = (Math.max(1, horizontalFit / camera.aspect) * span) / 52
      const desired = new T.Vector3(0, 53 * radius, 109 * radius)
      camera.position.lerp(desired, b.tick === 0 ? 1 : 0.065)
    }
    auto.update(b, t)
    if (follow !== -1) {
      let u = b.units[follow]
      if (!u) reset()
      else {
        const f = renderFraction(u, b, t)
        const x = T.MathUtils.lerp(u.px ?? u.x, u.x, f),
          z = T.MathUtils.lerp(u.pz ?? u.z, u.z, f)
        const aim = new T.Vector3(x, ground(x, z) + followHeight(u, t, focusHeight(u)), z)
        if (angleMode) {
          const delta = (u.pa ?? u.a) - u.a
          const yaw = u.a + Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - f)
          const c = u.sign * Math.cos(yaw),
            s = u.sign * Math.sin(yaw)
          let crowd = 0
          for (const v of b.units) if (v.hp && v !== u && (v.x - x) ** 2 + (v.z - z) ** 2 < 13) crowd++
          const lift = 1.06 + Math.min(3.35, 0.32 * crowd)
          const offset =
            angleMode === 1
              ? new T.Vector3(-5 * c - 1.9 * s, lift, -5 * s + 1.9 * c)
              : new T.Vector3(0, 13, 8)
          const dt = t - lastFollow
          const resetView = lastFollow < 0 || dt < 0 || dt > 8
          const track = angleMode === 1 && u.k === 0
          if (track && !resetView) aim.lerp(controls.target, Math.exp(-dt * 0.56))
          const weight = resetView ? 1 : 1 - Math.exp(-dt * (track ? 0.105 : 0.21))
          camera.position.sub(controls.target).lerp(offset, weight).add(aim)
        } else if (riderTrack) {
          const shot = riderTrack(b, t, u, lastFollow < 0 ? 0 : t - lastFollow)
          aim.copy(shot.aim)
          camera.position.copy(shot.offset).add(aim)
        } else camera.position.add(aim.clone().sub(controls.target))
        controls.target.copy(aim)
        lastFollow = t
      }
    }
    controls.update()
    camera.position.y = Math.max(camera.position.y, land(camera.position.x, camera.position.z) + 0.52)
    sky.position.copy(camera.position)
    if (high) grass.userData.cull(camera)
    weather.draw(b, t, high)
    if (pin) pin.drawn = false
    const detached = update(b, t, settle, camera, high, sun.position, pin)
    effects(b, t, camera, high, detached)
    for (const child of scene.children) {
      if (child.visible && !child.userData.posedWorld && !scenery.has(child)) child.updateMatrixWorld()
    }
    renderActors(renderer, camera)
  }
  return {
    get following() {
      return follow
    },
    reset,
    draw,
    quality,
    focus,
    lens: setLens,
    renderer,
    camera,
    controls,
    auto,
    free() {
      framing = false
      follow = -1
      setLens(0)
      auto.enable(false)
    },
    direct() {
      framing = false
      setLens(0)
      follow = -1
      auto.enable(!auto.active)
    },
  }
}
