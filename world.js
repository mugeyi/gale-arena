import { riderLens } from './mount-camera.js'
import { followHeight } from './dismount-motion.js'
import { isMounted } from './cavalry.js'
import { renderFraction } from './view-motion.js'
import { director } from './director.js'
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
function grit() {
  let n = 512,
    data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    let x = i % n,
      z = Math.floor(i / n)
    let v =
      110 +
      rnd() * 67 +
      noise(x / 12, z / 12) * 42 +
      noise(x / 3, z / 3) * 37 +
      noise(x / 70, z / 70) * 42
    v = Math.min(v, 255)
    data.set([v, v, v, 255], i * 4)
  }
  let tex = new T.DataTexture(data, n, n)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.repeat.set(31, 25)
  tex.generateMipmaps = true
  tex.minFilter = T.LinearMipMapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}
function terrain(scene) {
  let g = new T.PlaneGeometry(230, 184, 440, 352).rotateX(-Math.PI / 2),
    p = g.attributes.position,
    colors = []
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i),
      z = p.getZ(i)
    p.setY(i, land(x, z))
    let s = noise(x / 4, z / 4),
      r = noise(x * 0.64, z * 0.64),
      v = noise(x * 0.17, z * 0.17)
    let c = new T.Color(0x596342)
      .lerp(new T.Color(0xc2a272), 0.25 * s + 0.48 * noise(x / 16, z / 13) + 0.27 * v)
      .lerp(new T.Color(0x61543e), 0.33 * noise(x * 0.16 + 1, z * 0.14))
      .lerp(new T.Color(0xa58661), clamp(3 + r - road(x, z), 0, 1))
    const track = Math.abs(road(x, z) - 1.06)
    c.multiplyScalar(
      (0.68 + v * 0.29 + r * 0.21 + rnd() * 0.085) * (1 - 0.22 * clamp(1 - track * 3, 0, 1)),
    )
    colors.push(c.r, c.g, c.b)
  }
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  let mesh = new T.Mesh(g, new T.MeshStandardMaterial({ map: grit(), vertexColors: true, roughness: 1 }))
  mesh.material.bumpMap = mesh.material.map
  mesh.material.bumpScale = 0.047
  mesh.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 meadow;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n meadow=position;')
    shader.fragmentShader =
      'varying vec3 meadow;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
    #include <color_fragment>
    vec2 p=meadow.xz;
    float cloud=sin(p.x*.103+p.y*.038+sin(p.y*.29)*.41)+sin(p.y*.159+.9*sin(p.x*.094));
    float band=sin(p.x*.35+p.y*.07+sin(p.y*.191));
    diffuseColor.rgb*=mix(vec3(.68,.79,.88),vec3(1.05,1.,.95),smoothstep(-1.45,.61,cloud));
    diffuseColor.rgb*=vec3(.87+.13*band,1.,.93+.07*band);
    `,
      )
  }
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
  skirt.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  skirt.setIndex(faces)
  skirt.computeVertexNormals()
  const edgeMaterial = mesh.material.clone()
  edgeMaterial.side = T.DoubleSide
  scene.add(new T.Mesh(skirt, edgeMaterial))
  let grass = [],
    tint = []
  for (let i = 0; i < 165000; i++) {
    let x = rnd() * 160 - 80,
      z = rnd() * 110 - 55
    let edge = Math.max(Math.abs(z) - 44, Math.abs(x) - 69)
    if (
      road(x, z) < 2 + rnd() * 1.6 ||
      noise(x * 0.65, z * 0.65) < rnd() * 0.66 ||
      (edge < 0 && rnd() < 0.44)
    )
      continue
    let h = (0.086 + rnd() * 0.19) * (edge < 0 ? 0.74 : 1.64)
    let c = new T.Color(rnd() < 0.55 ? 0xbf9a5b : 0x80804a).multiplyScalar(0.58 + rnd() * 0.59)
    if (i % 73 === 0 && edge > 0) c.set(0xd55428)
    for (let j = 0; j < 4; j++) {
      let a = rnd() * 6.283,
        w = 0.008 + rnd() * 0.014,
        dx = w * Math.cos(a),
        dz = w * Math.sin(a)
      let X = x + rnd() * 0.28,
        Z = z + rnd() * 0.28,
        Y = land(X, Z) - 0.031
      grass.push(
        X - dx,
        Y,
        Z - dz,
        X + dx,
        Y,
        Z + dz,
        X + 0.049 + dz * 2,
        Y + h * (0.52 + rnd() * 0.79),
        Z + dx * 4,
      )
      tint.push(
        c.r * 0.3,
        c.g * 0.3,
        c.b * 0.3,
        c.r * 0.57,
        c.g * 0.57,
        c.b * 0.57,
        c.r * 1.46,
        c.g * 1.46,
        c.b * 1.46,
      )
    }
  }
  g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(grass, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
  let herbs = new T.Mesh(g, new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true }))
  const wind = { value: 0 }
  herbs.userData.wind = wind
  herbs.material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = wind
    shader.vertexShader =
      'uniform float breeze;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      if(mod(float(gl_VertexID),3.)>1.5)transformed.x+=.041*sin(position.x*.68+position.z*.29+breeze*.104);
    `,
      )
  }
  scene.add(herbs)
  herbs.receiveShadow = true
  return herbs
}
function outskirts(scene) {
  let s = new Sculpt(),
    rock = new T.DodecahedronGeometry(1, 0)
  const stone = () => [0xa98b68, 0xb9a182, 0x907859, 0xc7ac85, 0x8c7357][Math.floor(rnd() * 5)]
  for (let i = 0; i < 1000; i++) {
    let x = rnd() * 180 - 90,
      z = rnd() * 130 - 65,
      h = 0.018 + rnd() ** 3 * 0.085
    if (Math.abs(x) > 76 || Math.abs(z) > 52) h *= 19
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
  for (let i = 0; i < 173; i++) {
    let x = rnd() * 190 - 95,
      z = rnd() * 144 - 72
    if (Math.abs(x) < 78 && Math.abs(z) < 55) continue
    let y = land(x, z) - 0.22,
      h = 3 + rnd() * 6
    s.line(0x55412b, h * 0.034, [x, y, z], [x + 0.23, y + h * 0.74, z], true)
    let pine = rnd() < 0.47
    for (let j = 0; j < 9; j++) {
      let w = h * (0.052 + rnd() * 0.054),
        r = h * (pine ? 0.28 : 0.046) * rnd(),
        a = j * 2.4
      let col = [0x48552e, 0x364529, 0x616733, 0x384728][Math.floor(rnd() * 4)]
      const tx = x + 0.19 + r * Math.cos(a),
        tz = z + r * Math.sin(a)
      const ty = y + h * (pine ? 0.75 - (r / h) * 0.38 + rnd() * 0.15 : 0.27 + j * 0.076)
      if (pine) s.line(0x524333, h * 0.013, [x + 0.12, y + 0.42 * h, z], [tx, ty, tz], true)
      for (let layer = 0; layer < 11; layer++) {
        const theta = layer * 2.4 + j,
          rad = w * Math.sqrt(layer / 10) * (pine ? 1.75 : 0.82)
        const crown = layer === 0 ? 1.3 : 0.76 - 0.024 * layer
        s.add(
          rock,
          layer % 4 === 1 ? 0x59653b : col,
          tx + rad * Math.cos(theta),
          ty + w * (0.41 * Math.cos(3.6 * theta) + 0.48 - layer * 0.076) * (pine ? 1 : 1.8),
          tz + rad * Math.sin(theta),
          w * crown * (pine ? 1.18 : 0.59),
          w * crown * (pine ? 0.96 : 1.8),
          w * crown * (pine ? 1.13 : 0.67),
          new T.Quaternion().setFromEuler(new T.Euler(0.16, theta, 0.09)),
        )
      }
    }
  }
  // the old viaduct
  for (let i = -6; i <= 5; i++) {
    let x = i * 7.2 - 2,
      z = -64,
      y = 15
    s.cube(0x92785c, x, y - 4, z, 1.84, 9, 2.89)
    s.cube(stone(), x, y, z, 2.26, 0.47, 3.35)
    s.cube(stone(), x, y - 0.63, z, 2, 0.32, 3.08)
    if (i === 5 || i === -3) continue
    for (let j = 0; j < 17; j++) {
      let a = ((j + 0.5) * Math.PI) / 17
      s.cube(stone(), x + 3.6 + 3.095 * Math.cos(a), y + 3.095 * Math.sin(a), z, 0.96, 0.68, 2.87, a)
    }
    s.cube(0x997b5b, x, y + 1.42, z, 1.33, 2.84, 2.77)
    s.cube(0xb09875, x + 3.6, 18.59, z, 7.2, 1.26, 2.89)
    s.cube(0xd0b991, x + 3.6, 19.33, z, 7.2, 0.33, 3.19)
    for (let j = 0; j < 6; j++) s.cube(stone(), x + 0.6 + j * 1.2, 19.77, z + 1.24, 1.18, 0.63, 0.45)
  }
  for (let [x, z] of [
    [-53, -56],
    [48, -58],
    [81, 17],
    [-81, 9],
  ]) {
    let y = land(x, z)
    s.rings(
      0xb39470,
      [
        [-1 + y, x, 3.9, 3.9, z],
        [y + 12, x, 2.8, 2.8, z],
      ],
      12,
    )
    for (let h of [1, 2, 9.7, 10.3, 11.4]) {
      const r = 3.92 - h * 0.085
      s.line(h === 10.3 ? 0x736049 : 0xb69f7f, r, [x, y + h, z], [x, y + h + 0.18, z])
    }
    for (let j = 0; j < 10; j++) {
      let a = (j * Math.PI) / 5
      s.line(
        0x877159,
        0.142,
        [x + 3.64 * Math.sin(a), y + 1, z + 3.64 * Math.cos(a)],
        [x + 3.11 * Math.sin(a), y + 10, z + 3.11 * Math.cos(a)],
      )
    }
    s.line(0x735537, 3.27, [x, y + 11, z], [x, y + 12.2, z])
    for (let j = 0; j < 12; j++)
      s.cube(
        stone(),
        x + 2.74 * Math.cos(j * 0.524),
        y + 12.64,
        z + 2.74 * Math.sin(j * 0.524),
        0.96,
        1.17,
        0.94,
      )
    for (let j = 0; j < 3; j++)
      s.cube(0x473b32, x, y + 4 + 2.32 * j, z + 3.54 - j * 0.19, 0.29, 1.18, 0.4)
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
  if(abs(pt.z+64.)<1.8 || length(pt.xz-vec2(-53.,-56.))<4. || length(pt.xz-vec2(48.,-58.))<4.){
    vec2 brick=vec2(pt.x*.89+pt.z*.28,pt.y*2.35);
    brick.x+=mod(floor(brick.y),2.)*.5;
    vec2 seam=smoothstep(vec2(.0),vec2(.078),fract(brick));
    shade*=.42+.43*seam.x*seam.y+.22*grit(vec3(brick,1.));
  }
  diffuseColor.rgb*=shade;
  `,
      )
  }
  scenery.castShadow = true
  scenery.receiveShadow = true
  scene.add(scenery)
  for (let layer = 0; layer < 3; layer++) {
    let g = new T.PlaneGeometry(1, 1, 384, 39),
      p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      let a = (p.getX(i) + 0.5) * Math.PI * 2,
        r = p.getY(i) + 0.5,
        R = 104 + layer * 39 + r * 42
      let x = R * Math.cos(a),
        z = R * Math.sin(a)
      let h =
        (0.18 + noise(x / 34, z / 34) * 0.95 + noise(x / 8, z / 8) * 0.24 + rnd() * 0.09) *
        (26 + layer * 15)
      p.setXYZ(i, x, h * r - 6, z)
    }
    g.computeVertexNormals()
    scene.add(
      new T.Mesh(
        g,
        new T.MeshLambertMaterial({
          color: [0x887b62, 0x625d55, 0x665949][layer],
          side: T.DoubleSide,
          flatShading: false,
        }),
      ),
    )
  }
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
  const sprite = (n, color, opacity) => {
    let m = new T.InstancedMesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        map,
        color,
        transparent: true,
        depthWrite: false,
        opacity,
        side: T.DoubleSide,
      }),
      n,
    )
    m.frustumCulled = false
    scene.add(m)
    return m
  }
  let shadow = sprite(200, 0x190f0a, 0.8),
    dust = sprite(300, 0xe9c598, 0.245),
    o = new T.Object3D()
  return (b, t, camera, high, detached) => {
    shadow.count = dust.count = 0
    // The hoof shadow follows the departing horse, even while the rider
    // remains in the formation. Never feed auxiliary poses to the battle.
    for (const { x, z, alpha, fall } of detached) {
      o.position.set(x, ground(x, z) + 0.021, z)
      o.quaternion.setFromUnitVectors(
        new T.Vector3(0, 0, 1),
        new T.Vector3(
          ground(x - 0.5, z) - ground(x + 0.5, z),
          1,
          ground(x, z - 0.5) - ground(x, z + 0.5),
        ).normalize(),
      )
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
      o.quaternion.setFromUnitVectors(
        new T.Vector3(0, 0, 1),
        new T.Vector3(
          ground(x - 0.5, z) - ground(x + 0.5, z),
          1,
          ground(x, z - 0.5) - ground(x, z + 0.5),
        ).normalize(),
      )
      o.scale.set(4 * r, 3 * r, 1)
      o.updateMatrix()
      shadow.setMatrixAt(shadow.count++, o.matrix)
      if (!high || (u.fall && !u.up) || Math.hypot(u.vx, u.vz) < 2.1) continue
      o.quaternion.copy(camera.quaternion)
      for (let j = 0; j < (isMounted(u) ? 3 : 1); j++) {
        let age = ((t + u.id * 2.3 + j * 5) % 15) / 15,
          f = age * 0.55
        o.position.set(x - f * u.vx, y + 0.18 + f * 0.57, z - f * u.vz)
        o.scale.setScalar(r * 2.6 * Math.sin(Math.PI * age))
        o.updateMatrix()
        dust.setMatrixAt(dust.count++, o.matrix)
      }
    }
    shadow.instanceMatrix.needsUpdate = dust.instanceMatrix.needsUpdate = true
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
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.09
  const auto = director(camera, controls)
  controls.maxPolarAngle = Math.PI * 0.484
  controls.minDistance = 2.2
  controls.maxDistance = 225
  controls.enableDamping = true
  controls.dampingFactor = 0.13
  controls.screenSpacePanning = false
  let sun = new T.DirectionalLight(0xffdcac, 3.83)
  sun.position.set(-89, 72, -63)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  Object.assign(sun.shadow.camera, { left: -84, right: 84, top: 84, bottom: -84, near: 0.5, far: 300 })
  sun.shadow.normalBias = 0.023
  sun.shadow.bias = -0.00021
  sun.shadow.radius = 2
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  let fill = new T.DirectionalLight(0xbed7ff, 0.56)
  fill.position.set(5, 9, 12)
  scene.add(fill)
  scene.add(sun, new T.HemisphereLight(0xc2d7ee, 0xb89077, 1.28))
  const sky = new T.Mesh(
    new T.SphereGeometry(370, 48, 28),
    new T.ShaderMaterial({
      side: T.BackSide,
      vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 dir;
 void main(){vec3 p=normalize(dir);float d=max(dot(p,normalize(vec3(-.89,.72,-.63))),0.);
 vec3 col=mix(vec3(.89,.777,.592),vec3(.135,.328,.539),smoothstep(.04,.59,p.y));
 col+=vec3(1.,.77,.39)*(.46*pow(d,7.)+.67*pow(d,63.)+1.2*pow(d,900.));
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
 }`,
    }),
  )
  scene.add(sky)
  scene.fog = new T.FogExp2(0xdedbd1, 0.00395)
  // Soft horizon reflection for cloth, leather and polished metal.
  const room = new T.Scene()
  room.background = new T.Color(0x776d62)
  const ceiling = new T.Mesh(new T.PlaneGeometry(36, 32), new T.MeshBasicMaterial({ color: 0xdce8fa }))
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.y = 5
  room.add(ceiling)
  const studio = new T.PMREMGenerator(renderer)
  const env = studio.fromScene(room, 0.06)
  scene.environment = env.texture
  scene.environmentIntensity = 0.34
  studio.dispose()
  ceiling.geometry.dispose()
  ceiling.material.dispose()
  let grass = terrain(scene)
  outskirts(scene)
  let update = soldiers(scene),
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
    sun.shadow.mapSize.setScalar(q ? 4096 : 2048)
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
    grass.userData.wind.value = t
    if (pin) pin.drawn = false
    const detached = update(b, t, settle, camera, high, sun.position, pin)
    effects(b, t, camera, high, detached)
    renderer.render(scene, camera)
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
