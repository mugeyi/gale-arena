import * as T from 'three'
import { Sculpt } from './art.js'
import { isMounted } from './cavalry.js'
import { trailSample } from './view-motion.js'

function stream(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}

// Build the masks once per page, without fetching art or sampling wall time.
const maps = new Map()
function mask(kind) {
  if (maps.has(kind)) return maps.get(kind)
  const random = stream(118),
    canvas = document.createElement('canvas')
  canvas.width = canvas.height = kind === 'grass' ? 512 : 256
  const c = canvas.getContext('2d')
  function tone(value) {
    const n = Math.round(255 * value)
    return 'rgb(' + n + ',' + n + ',' + n + ')'
  }
  if (kind === 'grass') {
    // Four distinct clumps in one atlas. Inset each mask to avoid bleeding
    // across cell boundaries when the ground is seen at a grazing angle.
    for (let cell = 0; cell < 4; cell++) {
      c.save()
      c.translate(256 * (cell % 2) + 6, 256 * Math.floor(cell / 2) + 6)
      c.scale(0.95, 0.95)
      c.beginPath()
      c.rect(0, 0, 256, 256)
      c.clip()
      for (let j = 0; j < [82, 65, 95, 54][cell]; j++) {
        const x = 44 + random() * 168,
          y = 256 - random() * 22
        const lean = (x - 128) * 0.46 + (random() - 0.5) * 94 + (cell - 1.5) * 10
        const height = (0.38 + random() * 0.62) * (220 - Math.abs(lean) * 0.95)
        const shade = c.createLinearGradient(x, y, x, y - height)
        shade.addColorStop(0, tone(0.42))
        shade.addColorStop(0.5, tone(0.54 + random() * 0.32))
        shade.addColorStop(1, tone(1))
        const w = 1 + random() * 2
        c.fillStyle = shade
        c.beginPath()
        c.moveTo(x - w, y)
        c.quadraticCurveTo(x + lean * 0.23 - w, y - height * 0.85, x + lean, y - height)
        c.quadraticCurveTo(x + lean * 0.23 + w, y - height * 0.78, x + w, y)
        c.fill()
        if (cell === 2 && j % 11 === 0) {
          c.fillStyle = tone(0.98)
          c.beginPath()
          c.ellipse(x + lean, y - height, 2, 10, Math.atan2(lean, height) * 1.2, 0, Math.PI * 2)
          c.fill()
        }
      }
      c.restore()
    }
  } else {
    const pine = kind === 'pine'
    for (let i = 0; i < 30; i++) {
      const a = random() * 6.28,
        r = Math.sqrt(random()) * 94
      const x = 128 + Math.cos(a) * r,
        y = 128 + Math.sin(a) * r * 0.84
      c.strokeStyle = tone(0.35)
      c.lineWidth = 2
      c.beginPath()
      c.moveTo(128, 175)
      c.quadraticCurveTo(x, 156, x, y)
      c.stroke()
      for (let k = 0; k < 41; k++) {
        const f = random() * 6.28,
          d = Math.sqrt(random()) * 31
        const u = x + Math.cos(f) * d,
          v = y + Math.sin(f) * d
        c.fillStyle = tone(0.31 + 0.4 * random() + 0.3 * (1 - v / 256))
        c.beginPath()
        c.ellipse(
          u,
          v,
          pine ? 2.2 : 3 + random() * 3,
          pine ? 12 : 6 + random() * 4,
          pine ? a + random() * 0.75 : f,
          0,
          Math.PI * 2,
        )
        c.fill()
      }
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.anisotropy = 2
  maps.set(kind, map)
  return map
}

// A one-channel footprint field reconstructed from the same fixed ticks for
// live playback and seeking. No trails from a previous replay cursor survive.
export function weatherState() {
  const w = 512,
    h = 384,
    bytes = new Uint8Array(w * h)
  const field = new T.DataTexture(bytes, w, h, T.RedFormat)
  field.minFilter = field.magFilter = T.LinearFilter
  field.needsUpdate = true
  const seconds = { value: 0 }
  let lastBattle, lastTick, lastQuality
  function draw(b, t, high) {
    seconds.value = t / 20
    if (lastBattle === b && lastTick === b.tick && lastQuality === high) return
    if (!high && lastQuality === false) return
    lastQuality = high
    lastBattle = b
    lastTick = b.tick
    bytes.fill(0)
    if (high)
      for (const u of b.units) {
        const mounted = isMounted(u)
        for (let age = 1; age <= 30; age++) {
          const p = trailSample(u, b.tick - age)
          if (!p || p.speed < 0.6) continue
          const cx = p.x * 3.2 + w / 2,
            cy = p.z * 3.2 + h / 2
          const radius = mounted ? 2.35 : 1.45
          for (let j = Math.floor(cy) - 2; j <= cy + 2; j++)
            for (let i = Math.floor(cx) - 2; i <= cx + 2; i++) {
              if (i < 0 || i >= w || j < 0 || j >= h) continue
              const weight = 1 - ((i + 0.5 - cx) ** 2 + (j + 0.5 - cy) ** 2) / (radius * radius)
              if (weight > 0) bytes[j * w + i] = Math.max(bytes[j * w + i], weight * (1 - age / 31) * 255)
            }
        }
      }
    field.needsUpdate = true
  }
  return { seconds, tracks: { value: field }, draw }
}

// One instanced draw per batch. Normal bias toward the sky simulates
// light scattered through thin leaves without dark, edge-on billboard faces.
function plants(scene, kind, items, weather) {
  const grass = kind === 'grass'
  const g = new T.PlaneGeometry(1, 1)
  g.translate(0, 0.5, 0)
  const mat = new T.MeshLambertMaterial({
    map: mask(kind),
    alphaTest: grass ? 0.28 : 0.39,
    side: T.DoubleSide,
    alphaToCoverage: true,
  })
  const mesh = new T.InstancedMesh(g, mat, items.length)
  // Draw masked surfaces after opaque buildings, trunks and soldiers.
  mesh.renderOrder = grass ? 3 : 2
  const obj = new T.Object3D()
  items.forEach(([x, y, z, w, h, yaw, pitch, tint], i) => {
    obj.position.set(x, y, z)
    obj.rotation.set(pitch, yaw, 0, 'YXZ')
    obj.scale.set(w, h, 1)
    obj.updateMatrix()
    mesh.setMatrixAt(i, obj.matrix)
    mesh.setColorAt(i, tint)
  })
  mesh.receiveShadow = true
  mesh.castShadow = !grass
  mesh.name = 'pass-' + kind
  function animate(shader) {
    shader.uniforms.seconds = weather.seconds
    shader.uniforms.tracks = weather.tracks
    shader.vertexShader =
      'uniform float seconds; uniform sampler2D tracks;\n' +
      shader.vertexShader
        .replace(
          '#include <uv_vertex>',
          `
          #include <uv_vertex>
          #ifdef MEADOW
            vec2 cell = step(vec2(.5),fract(instanceMatrix[3].xz*vec2(7.71,13.17)));
            vMapUv=(vMapUv+cell)*.5;
          #endif
        `,
        )
        .replace(
          '#include <defaultnormal_vertex>',
          `
        #include <defaultnormal_vertex>
        transformedNormal=normalMatrix*normalize(vec3(0.,1.,0.)+.32*instanceMatrix[2].xyz);
      `,
        )
        .replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        vec3 root=instanceMatrix[3].xyz;
        float phase=dot(root.xz,vec2(.51,.19))-seconds*2.4;
        float gust=.42+.35*sin(phase)+.23*sin(2.7*phase+root.z*1.4-seconds);
        float flex=position.y*position.y;
        #ifdef MEADOW
          float flatness=texture2D(tracks,root.xz/vec2(160.,120.)+.5).r;
          float fade=1.-smoothstep(19.,41.,distance(cameraPosition,root));
          transformed.y*=fade*(1.-flatness*.83);
          float bend=flex*(gust*.23+.52*flatness)*fade;
        #else
          float bend=flex*(gust*.045+.02*sin(seconds*3.+root.z));
        #endif
        transformed.x+=bend*instanceMatrix[0].x/length(instanceMatrix[0].xyz);
        transformed.z+=bend*instanceMatrix[2].x*length(instanceMatrix[0].xyz);
      `,
        )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal*=faceDirection;',
      )
      .replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      // Cooler, occluded bases and warm light passing through the tips.
      #ifdef MEADOW
        float tip = fract(2.*vMapUv.y);
        diffuseColor.a *= smoothstep(.01,.16,tip);
        diffuseColor.rgb *= mix(vec3(.75,.79,.82),vec3(1.17,1.12,1.02),smoothstep(.05,.84,tip));
      #else
        diffuseColor.rgb *= mix(vec3(.53,.62,.64),vec3(1.24,1.16,1.03),smoothstep(.03,.88,vMapUv.y));
      #endif
    `,
      )
  }
  mat.defines = grass ? { MEADOW: 1 } : {}
  mat.onBeforeCompile = animate
  if (!grass) {
    mesh.customDepthMaterial = new T.MeshDepthMaterial({
      depthPacking: T.RGBADepthPacking,
      map: mat.map,
      alphaTest: 0.43,
      side: T.DoubleSide,
    })
    mesh.customDepthMaterial.onBeforeCompile = animate
  }
  scene.add(mesh)
  return mesh
}

export function vegetation(scene, land, road, noise, weather, contact) {
  const rand = stream(7427),
    tufts = []
  const green = new T.Color(0x747e43),
    hay = new T.Color(0xc2a865)
  for (let i = 0; i < 136000; i++) {
    const x = rand() * 156 - 78,
      z = rand() * 108 - 54
    const outer = Math.max(Math.abs(x) - 68, Math.abs(z) - 42)
    const patch = noise(0.63 * x, 0.63 * z) * 0.62 + noise(x * 0.18, z * 0.18) * 0.38
    if (road(x, z) < 1.87 + rand() * 1.11 || patch < 0.13 + rand() * 0.48) continue
    const h = (0.09 + 0.23 * patch) * (0.5 + rand() * 0.92) * (outer > 0 ? 1.82 : 1)
    const tint = green
      .clone()
      .lerp(hay, Math.min(1, 0.86 * noise(x * 0.27, z * 0.27) + 0.21 * rand()))
      .multiplyScalar(0.65 + 0.45 * rand())
    const yaw = rand() * Math.PI,
      y = land(x, z) - 0.024
    const spread = 0.68 + 0.78 * noise(x * 2, z * 2)
    tufts.push([x, y, z, h * 1.87 * spread, h, yaw, 0.13 * Math.sin(x), tint])
    if (patch > 0.54) tufts.push([x, y, z, h * 1.7, h * 0.91, yaw + 1.57, -0.15, tint])
  }
  // Static cells let the renderer reject whole patches instead of animating
  // every blade, including those behind the camera or past the fade distance.
  const grass = new T.Group()
  const cells = new Map()
  for (const item of tufts) {
    const key = Math.floor((item[0] + 78) / 26) + 6 * Math.floor((item[2] + 54) / 27)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(item)
  }
  for (const items of cells.values()) {
    const batch = plants(grass, 'grass', items, weather)
    batch.computeBoundingBox()
    batch.boundingBox.expandByScalar(1)
    batch.boundingSphere = batch.boundingBox.getBoundingSphere(new T.Sphere())
  }
  scene.add(grass)
  grass.userData.cull = (camera) => {
    for (const batch of grass.children)
      batch.visible = batch.boundingBox.distanceToPoint(camera.position) < 41
  }
  const wood = new Sculpt(),
    pine = [],
    oak = []
  function cluster(arr, x, y, z, w, h, tint) {
    const a = rand() * 6.28
    for (let i = 0; i < 3; i++)
      arr.push([x, y - h * 0.45, z, w, h, a + i * 2.1, (rand() - 0.5) * 1.45, tint])
  }
  function tree(x, z, h, evergreen) {
    contact(x, z, h * 0.48, h * 0.48, 0.72)
    const y = land(x, z) - 0.19
    const bark = 0x574232
    const base = new T.Color(evergreen ? 0x485f42 : rand() < 0.22 ? 0x996f35 : 0x68743b)
    const lean = (rand() - 0.5) * 0.87
    wood.line(bark, h * 0.026, [x, y, z], [x + lean, y + h, z], true)
    const count = evergreen ? 34 : 17
    for (let j = 0; j < count; j++) {
      const f = j / count,
        angle = j * 2.4 + rand() * 0.6
      const start = evergreen ? 0.22 + 0.76 * f : 0.29 + 0.57 * f
      const l = h * (evergreen ? 0.21 - 0.19 * f : 0.32 - 0.18 * f) * (0.61 + rand() * 0.45)
      const bx = x + lean * start,
        by = y + start * h
      const tx = bx + Math.cos(angle) * l,
        tz = z + Math.sin(angle) * l
      const ty = by + h * (evergreen ? 0.025 : 0.14 + rand() * 0.15)
      wood.line(bark, h * (evergreen ? 0.006 : 0.012), [bx, by, z], [tx, ty, tz], true)
      const size = h * (evergreen ? 0.21 - 0.12 * f : 0.3) * (0.79 + rand() * 0.41)
      const tint = base.clone().multiplyScalar(0.54 + f * 0.73 + rand() * 0.42)
      if (evergreen) {
        pine.push([
          (tx + bx) * 0.5,
          ty - size * 0.29,
          (tz + z) * 0.5,
          size * 1.65,
          size * 0.82,
          1.57 - angle,
          0.33,
          tint,
        ])
        pine.push([tx, ty - size * 0.26, tz, size * 1.27, size * 0.85, -angle, 0.62, tint])
      } else {
        cluster(oak, tx, ty, tz, size, size * 0.82, tint)
        cluster(
          oak,
          tx + l * 0.41 * Math.cos(angle + 1),
          ty + size * 0.13,
          tz + l * 0.41 * Math.sin(angle + 1),
          size * 0.69,
          size * 0.62,
          tint,
        )
      }
    }
    cluster(evergreen ? pine : oak, x + lean, y + h, z, h * (evergreen ? 0.14 : 0.29), h * 0.26, base)
  }
  const planted = []
  const clear = (x, z) =>
    (Math.abs(x) > 78 || Math.abs(z) > 54) &&
    !(Math.abs(z + 64) < 4 && Math.abs(x) < 49) &&
    [
      [-53, -56],
      [48, -58],
      [81, 17],
      [-81, 9],
    ].every(([u, v]) => (x - u) ** 2 + (z - v) ** 2 > 29)
  for (let i = 0; i < 315; i++) {
    const x = rand() * 189 - 94.5,
      z = rand() * 141 - 70.5
    if (!clear(x, z) || road(x, z) < 4) continue
    if (planted.some(([u, v]) => (x - u) ** 2 + (z - v) ** 2 < 12)) continue
    planted.push([x, z])
    tree(x, z, 3.8 + rand() * 5.8, rand() < 0.51)
  }
  for (let i = 0; i < 1350; i++) {
    const x = rand() * 177 - 88.5,
      z = rand() * 129 - 64.5
    if ((Math.abs(x) < 74 && Math.abs(z) < 49) || road(x, z) < 3 || noise(x * 0.17, z * 0.17) < 0.4)
      continue
    const h = 0.35 + rand() * 1.19
    contact(x, z, h * 1.8, h * 1.8, 0.61)
    const tint = new T.Color(rand() < 0.25 ? 0xa07b39 : 0x6a713d)
    for (let j = 0; j < 6; j++) {
      const u = x + (rand() - 0.5) * h * 1.8,
        v = z + (rand() - 0.5) * h * 1.8
      cluster(oak, u, land(u, v) + h * 0.22, v, h, h * (0.65 + rand() * 0.5), tint)
    }
  }
  const trunks = new T.Mesh(wood.build(), new T.MeshLambertMaterial({ vertexColors: true }))
  trunks.castShadow = trunks.receiveShadow = true
  scene.add(trunks)
  plants(scene, 'pine', pine, weather)
  plants(scene, 'oak', oak, weather)
  return grass
}
