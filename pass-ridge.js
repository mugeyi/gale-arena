import * as T from 'three'
import { Sculpt } from './art.js'

// The three folded horizons are entirely outside the simulation. Sample
// Cartesian noise on a closed circle, including the duplicated seam vertex.
function horizons(scene, noise, tile) {
  const key = new T.Vector3(-89, 63, -63).normalize()
  for (let layer = 0; layer < 3; layer++) {
    const segments = 896,
      rows = 25
    const g = new T.PlaneGeometry(1, 1, segments, rows)
    const p = g.attributes.position,
      tones = []
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= segments; i++) {
        const a = ((i % segments) * 2 * Math.PI) / segments,
          t = 1 - j / rows
        const u = Math.cos(a),
          v = Math.sin(a)
        const drift = (1 - t) * (0.19 * Math.sin(6 * a + layer) + 0.045 * Math.cos(17 * a))
        const du = Math.cos(a + drift),
          dv = Math.sin(a + drift)
        const ridge = (s, b) => 1 - Math.abs(2 * noise(du * s + b + layer * 41, dv * s + b) - 1)
        const crest =
          0.28 +
          0.44 * noise(u * 4.8 + 31 + 9 * layer, v * 4.8 + 31) +
          0.21 * ridge(10, 18) +
          0.09 * ridge(33, 43) +
          0.047 * ridge(97, 29)
        const fold = ridge(19, 9) + 0.44 * ridge(48, 7) + 0.2 * ridge(105, 17)
        const r =
          96 +
          layer * 43 +
          t * (40 + 10 * ridge(5, 16)) -
          fold * 7 +
          4 * noise(u * 32 + t * 3, v * 32 + t)
        const h = crest * [31, 47, 66][layer]
        const ravine = noise(du * 37 + t * 4, dv * 37 - t * 3)
        const y =
          -8 +
          t * h +
          (1 - t) * t * (fold * 14 - 11) +
          1.8 * noise(r * u * 0.42, r * v * 0.42) +
          5.5 * (ravine - 0.5)
        p.setXYZ(j * (segments + 1) + i, u * r, y, v * r)
      }
    g.computeVertexNormals()
    const n = g.attributes.normal,
      normal = new T.Vector3()
    for (let i = 0; i < p.count; i++) {
      normal.fromBufferAttribute(n, i).normalize()
      if (normal.y < 0) normal.negate()
      const sun = Math.max(0, normal.dot(key))
      const face = new T.Color(0x344554).lerp(new T.Color(0x958771), sun)
      const grass =
        T.MathUtils.smoothstep(normal.y, 0.64, 0.96) * (1 - T.MathUtils.smoothstep(p.getY(i), 10, 34))
      face.lerp(new T.Color(0x777745).multiplyScalar(0.55 + sun), grass)
      face.lerp(new T.Color(0x728ca4), [0.08, 0.27, 0.54][layer])
      face.lerp(new T.Color(0xccc6b4), 0.42 * (1 - T.MathUtils.smoothstep(p.getY(i), 6, 32)))
      tones.push(face.r, face.g, face.b)
    }
    g.setAttribute('color', new T.Float32BufferAttribute(tones, 3))
    const mat = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true, toneMapped: false })
    // Fine stone detail fades into aerial haze on the outer ranges.
    mat.map = tile
    for (let i = 0; i < p.count; i++) {
      g.attributes.uv.setXY(i, ((i % (segments + 1)) / segments) * 16, p.getY(i) * 0.033)
    }
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        float scree=texture2D(map,vMapUv).r;
        diffuseColor.rgb*=1.+(scree-.5)*.52;
      `,
      )
    }
    scene.add(new T.Mesh(g, mat))
  }
}

// World-space mineral bands and rain streaks cross adjacent blocks. Keep the
// pattern stable while orbiting, and attenuate fine detail with mipmaps.
function weather(material, tile, masonry) {
  material.customProgramCacheKey = () => (masonry ? 'pass-wall' : 'pass-cliff')
  material.onBeforeCompile = (shader) => {
    shader.uniforms.stoneTile = { value: tile }
    shader.vertexShader =
      'varying vec3 site;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nsite=position;')
    shader.fragmentShader =
      'varying vec3 site;uniform sampler2D stoneTile;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 face=vec2(site.x+.74*site.z,site.y+.13*site.z-.065*site.x);
      vec4 patchData=texture2D(stoneTile,face*.037+site.xz*.009);
      vec4 grit=texture2D(stoneTile,face*.214+site.xz*.056);
      float run=texture2D(stoneTile,vec2(face.x*.12,site.y*.016)+.025*patchData.r).r;
      float stain=smoothstep(.49,.71,run+.19*(patchData.r-.5));
      float lichen=smoothstep(.625,.795,patchData.r+.31*(grit.r-.5)+.18*grit.b);
      diffuseColor.rgb*=.72+.54*grit.r+.32*(grit.g-.5)+.36*(patchData.r-.5);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.5,.62,.32),lichen);
      diffuseColor.rgb*=1.-.26*stain;
      #ifdef PASS_MASONRY
        diffuseColor.rgb*=1.-.21*grit.a;
      #else
        float strata=face.y*1.36+2.7*patchData.r+.45*grit.r;
        float fissure=1.-smoothstep(.03,.15,abs(fract(strata)-.5));
        diffuseColor.rgb*=1.-.32*fissure*(1.-smoothstep(.08,.6,fwidth(strata)));
      #endif
    `,
      )
    if (masonry) shader.defines.PASS_MASONRY = 1
  }
}

// Cut stone solids. Opposite quad faces plus four sides form both curved
// tower courses and tapered arch voussoirs, with real recessed joints.
function block(s, color, front, back) {
  const vertices = [...front, ...back]
  const c = new T.Color(color)
  for (const face of [
    [0, 1, 2, 3],
    [7, 6, 5, 4],
    [0, 4, 5, 1],
    [1, 5, 6, 2],
    [2, 6, 7, 3],
    [3, 7, 4, 0],
  ]) {
    const base = s.p.length / 3
    const [a, b, d] = face.map((k) => new T.Vector3(...vertices[k]))
    const normal = b.sub(a).cross(d.sub(a)).normalize()
    for (const k of face) {
      s.p.push(...vertices[k])
      s.n.push(normal.x, normal.y, normal.z)
      s.c.push(c.r, c.g, c.b)
    }
    s.i.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
}

export function ridge(scene, tile, land, noise, contact) {
  let seed = 247
  const roll = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const stone = () => [0xa29987, 0x8e806a, 0x9f907a, 0x93816b, 0x998b76, 0xa99983][Math.floor(roll() * 6)]
  const box = new T.BoxGeometry()
  const wall = new Sculpt(),
    rocks = new Sculpt()
  function build(s, masonry) {
    const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: T.DoubleSide })
    weather(mat, tile, masonry)
    const mesh = new T.Mesh(s.build(), mat)
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
  }
  // Fractured shelves share a dip within each outcrop.
  function shelf(x, y, z, w, h, depth, angle) {
    if (w > .45) contact(x,z,1.3*w,1.3*w,.7)
    const shape = new T.CylinderGeometry(0.82, 1, 1, 8, 1, false)
    const p = shape.attributes.position
    const phase = roll() * 19
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i),
        v = p.getZ(i),
        t = p.getY(i)
      const split = noise(u * 3 + phase, v * 3) - 0.5
      p.setXYZ(i, u * (1 + 0.45 * split) + t * 0.13, t + 0.18 * u + 0.23 * split, v * (1 + 0.47 * split))
    }
    shape.computeVertexNormals()
    rocks.add(
      shape,
      [0x847e70, 0x70695e, 0x908678, 0x766f64][Math.floor(roll() * 4)],
      x,
      y,
      z,
      w,
      h,
      depth,
      new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), angle),
    )
    shape.dispose()
  }
  for (let i = 0; i < 130; i++) {
    const a = roll() * Math.PI * 2
    const r = 1 / Math.max(Math.abs(Math.cos(a)) / 83, Math.abs(Math.sin(a)) / 60) + roll() * 18
    const x = r * Math.cos(a),
      z = r * Math.sin(a)
    if (z < -51 && Math.abs(x) < 58) continue
    const w = 1.1 + roll() ** 2 * 5.3
    const angle = roll() * 0.56 - a + Math.PI / 2
    const y = land(x, z)
    for (let j = 0; j < 3; j++) {
      const scale = w * (1 - j * 0.19)
      shelf(x + j * 0.23, y + w * (j * 0.24 - 0.05), z, scale, w * 0.41, scale * 0.58, angle)
    }
    for (let j = 0; j < 6; j++) {
      const u = x + w * (roll() - 0.5) * 3,
        v = z + w * (roll() - 0.5) * 2.3
      if (Math.abs(u) < 77 && Math.abs(v) < 53) continue
      const d = w * (0.07 + 0.24 * roll())
      shelf(u, land(u, v), v, d, d * 0.86, d * 0.75, angle + roll())
    }
  }
  function rubble(x, z, count, r) {
    for (let j = 0; j < count; j++) {
      const a = roll() * Math.PI * 2,
        d = r * Math.sqrt(roll()),
        u = x + d * Math.cos(a),
        v = z + d * Math.sin(a)
      const w = 0.16 + roll() ** 2 * 0.83
      const q = new T.Quaternion().setFromEuler(new T.Euler(roll() * 0.6, a, roll() * 0.55))
      wall.add(box, stone(), u, land(u, v) + w * 0.06, v, w * 1.48, w * 0.74, w, q)
    }
  }

  const z = -64
  for (let i = -6; i <= 5; i++) {
    const x = i * 7.2 - 2
    const base = land(x, z)
    contact(x,z,3.1,4.2,.93)
    wall.cube(0x514c40, x, 8, z, 1.78, 14, 2.72)
    for (let j = 0; j < 25; j++) {
      const y = 14.25 - j * 0.54
      if (y < base - 2) break
      const w = 1.92 + Math.max(0, 10 - y) * 0.067
      const parts = j % 2 ? 3 : 2
      for (let k = 0; k < parts; k++)
        wall.cube(
          stone(),
          x + w * ((k + 0.5) / parts - 0.5),
          y,
          z,
          w / parts - 0.018,
          0.519,
          2.89 + roll() * 0.09,
        )
    }
    for (const [y, w, h] of [
      [14.57, 2.16, 0.21],
      [14.83, 2.43, 0.27],
      [15.09, 2.64, 0.23],
    ]) {
      wall.cube(stone(), x, y, z, w, h, 3.3)
    }
    rubble(x, z + 1.2, 14, 2.7)
    if (i === 5) continue
    const broken = i === -3
    const centre = x + 3.6
    const point = (a, r) => [centre + Math.cos(a) * r, 15.18 + Math.sin(a) * r]
    const prism = (quad, depth, col) =>
      block(
        wall,
        col,
        quad.map(([u, y]) => [u, y, z + depth]),
        quad.map(([u, y]) => [u, y, z - depth]),
      )
    for (let j = 0; j < 17; j++) {
      if (broken && j >= 3 && j < 15) continue
      const a = (j * Math.PI) / 17,
        b = ((j + 1) * Math.PI) / 17
      const inner = j === 8 ? 2.41 : 2.56,
        outer = 3.6
      prism(
        [
          point(a + 0.003, inner),
          point(a + 0.003, outer),
          point(b - 0.003, outer),
          point(b - 0.003, inner),
        ],
        j === 8 ? 1.81 : 1.55 + roll() * 0.08,
        stone(),
      )
      if (!broken) {
        const l = point(a, outer),
          r = point(b, outer)
        prism([l, [l[0], 18.82], [r[0], 18.82], r], 1.44, stone())
      }
    }
    if (broken) {
      rubble(centre, z, 69, 5)
      continue
    }
    for (let j = 0; j < 6; j++) {
      const u = x + 0.6 + j * 1.2
      wall.cube(stone(), u, 19.05, z, 1.19, 0.47, 3.05)
      wall.cube(0xb1a088, u, 19.42, z, 1.19, 0.24, 3.4)
      for (const sign of [-1, 1]) {
        if (roll() < 0.19) continue
        const h = roll() < 0.22 ? 0.23 : 0.57
        wall.cube(stone(), u, 19.54 + h / 2, z + sign * 1.25, 1.17, h, 0.54, (roll() - 0.5) * 0.065)
      }
    }
  }
  for (const [x, z] of [
    [-53, -56],
    [48, -58],
    [81, 17],
    [-81, 9],
  ]) {
    const y = land(x, z)
    contact(x,z,7,7,.98)
    wall.rings(
      0x3c3429,
      [
        [y - 3, x, 3.98, 3.98, z],
        [y + 11.87, x, 2.73, 2.73, z],
      ],
      32,
    )
    function course(h, height, r, count, shift, mode) {
      for (let i = 0; i < count; i++) {
        const a = ((i + shift) * 2 * Math.PI) / count,
          b = a + (2 * Math.PI) / count
        if (mode === 'crown' && roll() < 0.22) continue
        const gap = mode === 'crown' ? 0.098 : 0.0035
        const top = h + (mode === 'crown' ? height * (0.38 + roll() * 0.69) : height)
        const edge = (angle, rad, t) => [x + Math.cos(angle) * rad, y + t, z + Math.sin(angle) * rad]
        const face = (d) => [
          edge(a + gap, d, h),
          edge(a + gap, d - 0.08 * (top - h), top),
          edge(b - gap, d - 0.08 * (top - h), top),
          edge(b - gap, d, h),
        ]
        block(wall, stone(), face(r + roll() * 0.038), face(r - 0.58))
      }
    }
    for (let i = -6; i < 24; i++) {
      const h = i * 0.5
      course(h, 0.482, 3.92 - h * 0.084, 24, (i % 2) * 0.5)
    }
    for (const h of [1, 2, 9.8, 10.3, 11.6]) course(h, 0.22, 4.11 - h * 0.077, 24, 0.25)
    course(11.82, 0.39, 3.43, 24, 0)
    course(12.21, 1.32, 3.29, 14, 0, 'crown')
    wall.add(new T.CylinderGeometry(3, 3, 0.22, 32), 0x685946, x, y + 12, z, 1, 1, 1)
    for (let j = 0; j < 10; j++) {
      const a = (j * Math.PI) / 5
      const q = new T.Quaternion().setFromEuler(new T.Euler(-0.083, a, 0, 'YXZ'))
      for (const h of [4.48, 8.48]) {
        const r = 3.92 - h * 0.084
        for (const offset of [-0.69, 0.69]) {
          const d = r - 0.083 * offset
          wall.add(
            box,
            0x817563,
            x + Math.sin(a) * d,
            y + h + offset,
            z + Math.cos(a) * d,
            0.67,
            0.16,
            0.42,
            q,
          )
        }
        wall.add(box, 0x29231c, x + Math.sin(a) * r, y + h, z + Math.cos(a) * r, 0.28, 1.26, 0.25, q)
      }
    }
    rubble(x, z, 45, 6)
  }
  build(rocks, false)
  build(wall, true)
  horizons(scene, noise, tile)
}
