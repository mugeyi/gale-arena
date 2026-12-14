import { departure, releasedHorse, riderPhase, foldHoof, groundHands } from './dismount-motion.js'
import { propFloor, shieldFloor } from './prop-grounding.js'
import { poleRest, beltRest } from './riding-pose.js'
import { isMounted } from './cavalry.js'
import { bowPose, bladeAtRest, bowsAtRest, backShield, turnBow, settleDraw } from './bow-pose.js'
import { bowMesh, tipOfBow, greatBlade, swordHanger, nocked } from './bow-mesh.js'
import { gesture, impacts, ease } from './motion.js'
import { shieldSurface, resolveOverlaps, bowGuards } from './pose-contact.js'
import { plantFeet } from './footwork.js'
import { motionSample, renderFraction, riderAim, saddleYaw, followThrough } from './view-motion.js'
import { contactPose, highGuard, actionFeedback, offhandSocket } from './contact-pose.js'
import { upperBody, elbow as solveElbow } from './body-ik.js'
import { hoofPath, solveLeg, mountedPhase } from './stride.js'
import { rigPool, armJoint } from './rig.js'
import * as T from 'three'
import { ground, stats, clamp, hz, wrap } from './sim.js'
const V = T.Vector3,
  M = T.Matrix4
import {
  portrait,
  plume,
  shieldFace,
  riderShield,
  cavalryBlade,
  cavalryBelt,
  saddleClip,
  horseTrim,
  black,
  strap,
  skin,
  steel,
  dark,
  light,
  gold,
  cloth,
} from './vesture.js'
const wood = 0x6e4729
const mixSeat = (power, air) =>
  power * air.restore + clamp((air.gait?.speed ?? air.h.speed) / 2.6, 0, 1) * air.seat
// Match tessellation to the feature size. A 6 mm stud is only a few pixels
// wide up close, but there are hundreds per rig, also in the shadow pass.
const farBall = new T.SphereGeometry(1, 6, 4),
  farTrim = new T.OctahedronGeometry(1, 0),
  stud = new T.SphereGeometry(1, 6, 4),
  inset = new T.SphereGeometry(1, 7, 5),
  seam = new T.CylinderGeometry(1, 1, 1, 5),
  tuft = new T.ConeGeometry(1, 1, 5),
  sphere = new T.SphereGeometry(1, 9, 7),
  box = new T.BoxGeometry(),
  tube = new T.CylinderGeometry(1, 1, 1, 8),
  cone = new T.ConeGeometry(1, 1, 8)
let axis = new V(0, 1, 0)
export class Sculpt {
  constructor(character = false, distant = false) {
    this.distant = distant
    this.character = character
    this.p = []
    this.n = []
    this.c = []
    this.i = []
  }
  add(geo, col, x, y, z, w, h, d, q) {
    let mat = new M().compose(new V(x, y, z), q || new T.Quaternion(), new V(w, h, d))
    let g = geo.clone().applyMatrix4(mat),
      off = this.p.length / 3
    let color = col === cloth ? new T.Color(2, 0, 0) : new T.Color(col)
    if ([steel, light, gold, dark].includes(col)) color.b += 2
    this.p.push(...g.attributes.position.array)
    this.n.push(...g.attributes.normal.array)
    for (let j = 0; j < g.attributes.position.count; j++) this.c.push(color.r, color.g, color.b)
    if (g.index) for (let v of g.index.array) this.i.push(off + v)
    else for (let j = 0; j < g.attributes.position.count; j++) this.i.push(off + j)
    g.dispose()
  }
  oval(col, x, y, z, w, h, d, roll = 0) {
    const size = this.character ? Math.max(w, h, d) : 1
    this.add(
      this.distant ? (size <= 0.04 ? farTrim : farBall) : size <= 0.014 ? stud : size <= 0.04 ? inset : sphere,
      col,
      x,
      y,
      z,
      w,
      h,
      d,
      new T.Quaternion().setFromAxisAngle(new V(0, 0, 1), roll),
    )
  }
  cube(col, x, y, z, w, h, d, roll = 0) {
    this.add(box, col, x, y, z, w, h, d, new T.Quaternion().setFromAxisAngle(new V(0, 0, 1), roll))
  }
  line(col, r, a, b, tip = false) {
    let p = new V(...a),
      v = new V(...b).sub(p),
      h = v.length()
    p.addScaledVector(v, 0.5)
    this.add(
      this.distant || (this.character && r < 0.011) ? (tip ? tuft : seam) : tip ? cone : tube,
      col,
      p.x,
      p.y,
      p.z,
      r,
      h,
      r,
      new T.Quaternion().setFromUnitVectors(axis, v.normalize()),
    )
  }
  rings(col, rows, n = 12) {
    if (this.distant) n = Math.min(n, 8)
    let g = new T.BufferGeometry(),
      pos = [],
      idx = []
    rows.forEach(([y, x, w, d, z = 0], j) => {
      for (let i = 0; i < n; i++) {
        let a = (i * Math.PI * 2) / n,
          k = j * n + i,
          l = j * n + ((i + 1) % n)
        pos.push(x + w * Math.cos(a), y, z + d * Math.sin(a))
        if (j) idx.push(k - n, k, l, l, l - n, k - n)
      }
    })
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    this.add(g, col, 0, 0, 0, 1, 1, 1)
    g.dispose()
  }
  // Cross-sections normal to the long axis. Subdivide with a centripetal spline.
  loftShield(col, x, r, n) {
    const cylinder = new T.CylinderGeometry(r * 0.967, r, 0.03, this.distant ? Math.min(n, 12) : n)
    this.add(
      cylinder,
      col,
      x,
      0,
      0,
      1,
      1,
      1,
      new T.Quaternion().setFromAxisAngle(new V(0, 0, 1), -Math.PI / 2),
    )
    cylinder.dispose()
  }
  loft(col, rows) {
    let sections = [],
      n = rows.length
    const position = new T.CatmullRomCurve3(rows.map(([x, y]) => new V(x, y, 0)))
    const radii = new T.CatmullRomCurve3(rows.map(([, , h, d]) => new V(h, d, 0)))
    const steps = (this.distant ? 2 : 3) * n
    for (let i = 0; i <= steps; i++) {
      let t = i / steps,
        p = position.getPoint(t),
        r = radii.getPoint(t)
      sections.push([p.x, -p.y, Math.max(0.002, r.x), Math.max(0.002, r.y)])
    }
    const start = this.p.length
    this.rings(col, sections, 24)
    for (let a of [this.p, this.n])
      for (let j = start; j < a.length; j += 3) {
        let x = a[j + 1],
          y = -a[j]
        a[j] = x
        a[j + 1] = y
      }
  }
  build() {
    let g = new T.BufferGeometry()
    for (let [k, a] of [
      ['position', this.p],
      ['normal', this.n],
      ['color', this.c],
    ])
      g.setAttribute(k, new T.Float32BufferAttribute(a, 3))
    g.setIndex(this.i)
    return g
  }
}
function torso(s, k, detail = false) {
  let boss = k === 5,
    bow = k === 2 || k === 4
  s.rings(cloth, [
    [-0.26, 0, 0.21, 0.269],
    [-0.24, 0, 0.21, 0.27],
    [0.08, 0, 0.14, 0.17],
    [0.42, 0, 0.135, 0.22],
    [0.53, 0, 0.08, 0.11],
  ])
  for (let i = 0; i < 5; i++) {
    let y = i * 0.102 - 0.135,
      w = 0.18 - Math.sin(i * 0.91) * 0.025
    s.rings(bow ? strap : steel, [
      [y, 0, w, 0.244 - i * 0.008],
      [y + 0.112, 0.01, w - 0.02, 0.217 - i * 0.006],
    ])
    s.rings(boss ? gold : dark, [
      [y, 0, w + 0.003, 0.247 - i * 0.008],
      [y + 0.016, 0, w, 0.243 - i * 0.008],
    ])
  }
  s.oval(boss ? gold : dark, 0.014, 0.39, 0, 0.177, 0.164, 0.24)
  s.rings(strap, [
    [0.015, 0, 0.173, 0.234],
    [0.09, 0, 0.163, 0.221],
  ])
  s.cube(gold, 0.17, 0.055, 0, 0.028, 0.068, 0.08)
  for (let f of [-1, 1]) {
    s.line(strap, 0.022, [0.146, 0.12, -f * 0.119], [0.161, 0.467, f * 0.139])
    if (k === 0 || k === 1 || k === 3) continue
    s.oval(cloth, 0, 0.425, f * 0.215, 0.144, 0.114, 0.117)
    for (let j = 0; j < 3; j++)
      s.oval(j === 1 ? gold : steel, 0, 0.43 + j * 0.024, f * (0.24 - 0.011 * j), 0.161, 0.077, 0.113)
  }
  s.oval(gold, 0.191, 0.298, 0, 0.019, 0.051, 0.049)
  s.oval(cloth, 0, 0.533, 0, 0.158, 0.072, 0.19)
  if (detail) {
    // Punched lamellae, belt studs, scalloped skirt and a folded collar.
    for (let j = 0; j < 22; j++) {
      const a = (j * Math.PI) / 11,
        co = Math.cos(a),
        si = Math.sin(a)
      for (let i = 0; i < 4; i++) {
        let y = i * 0.102 - 0.135,
          w = 0.18 - Math.sin(i * 0.91) * 0.025
        s.line(
          dark,
          0.0035,
          [(w + 0.004) * co, y, (0.245 - i * 0.008) * si],
          [(w - 0.01) * co + 0.01, y + 0.1, (0.217 - i * 0.006) * si],
        )
        s.oval(
          i === 1 ? gold : light,
          (w + 0.005) * co,
          y + 0.019,
          (0.245 - i * 0.008) * si,
          0.006,
          0.007,
          0.006,
        )
      }
      s.line(boss ? gold : strap, 0.009, [0.208 * co, -0.25, 0.268 * si], [0.18 * co, -0.136, 0.241 * si])
      s.oval(gold, 0.21 * co, -0.235, 0.268 * si, 0.009, 0.01, 0.009)
    }
    for (let f of [-1, 1]) {
      s.line(gold, 0.009, [0.167, 0.373, 0], [0.133, 0.468, 0.169 * f])
      s.line(gold, 0.008, [0.167, 0.237, 0], [0.133, 0.354, 0.169 * f])
      for (let j = 0; j < 6; j++)
        s.oval(
          gold,
          0.145 * Math.cos(j * 0.5),
          0.469,
          f * (0.242 + 0.095 * Math.sin(j * 0.5)),
          0.011,
          0.012,
          0.011,
        )
    }
  }
  // face, coif, helmet bowl, brow band, cheek guards and finial
  s.oval(black, -0.033, 0.679, 0, 0.135, 0.166, 0.129)
  if (detail) portrait(s, k)
  else s.oval(skin, 0.042, 0.678, 0, 0.119, 0.157, 0.113)
  if (!detail) {
    s.oval(strap, 0.085, 0.598, 0, 0.086, 0.069, 0.095)
    s.oval(skin, 0.157, 0.666, 0, 0.032, 0.042, 0.023)
    for (let f of [-1, 1]) {
      if (!detail) s.oval(black, 0.151, 0.705, 0.046 * f, 0.01, 0.007, 0.019)
      s.oval(strap, 0.152, 0.719, 0.048 * f, 0.011, 0.008, 0.036, 0.08)
      s.line(strap, 0.011, [0.171, 0.646, 0], [0.131, 0.618, 0.073 * f])
      s.cube(steel, 0.047, 0.662, f * 0.114, 0.122, 0.151, 0.026, 0.12)
      s.oval(gold, 0.079, 0.704, 0.132 * f, 0.018, 0.018, 0.009)
    }
  }
  s.rings(
    boss ? gold : steel,
    [
      [0.723, 0, 0.184, 0.165],
      [0.772, 0, 0.155, 0.144],
      [0.854, 0, 0.108, 0.106],
      [0.891, 0, 0.032, 0.03],
      [0.92, 0, 0.004, 0.004],
    ],
    detail ? 32 : 14,
  )
  s.rings(boss ? light : gold, [
    [0.726, 0, 0.187, 0.17],
    [0.749, 0, 0.185, 0.166],
  ])
  s.oval(gold, 0, 0.9, 0, 0.038, 0.044, 0.038)
  s.line(gold, 0.014, [0.186, 0.753, 0], [0.16, 0.675, 0])
  for (let i = -4; i <= 4; i++) {
    let a = i * 0.33
    s.line(
      boss ? light : dark,
      0.006,
      [0.158 * Math.cos(a), 0.763, 0.144 * Math.sin(a)],
      [0.102 * Math.cos(a), 0.86, 0.105 * Math.sin(a)],
    )
    s.oval(gold, 0.176 * Math.cos(a), 0.392, 0.235 * Math.sin(a), 0.011, 0.011, 0.011)
  }
  if (!bow && !boss) plume(s, k, detail)
  if (bow) {
    s.line(strap, 0.09, [-0.15, 0.01, -0.14], [-0.198, 0.61, 0.169])
    for (let i = -2; i <= 2; i++) {
      let a = -0.19 + i * 0.025
      s.line(wood, 0.009, [a, 0.56, 0.15], [a, 0.82, 0.29])
      s.line(light, 0.018, [a, 0.74, 0.24], [a, 0.835, 0.3])
    }
  }
  if (boss) {
    for (let j = 0; j < 15; j++) {
      let a = j / 7 - 1
      s.line(
        j % 3 ? cloth : 0x9d773b,
        0.023,
        [0, 0.889, 0],
        [-0.167 - 0.23 * a, 1.14 - 0.154 * a * a - 0.084 * a, 0],
      )
    }
    s.rings(cloth, [
      [-0.62, -0.81, 0.07, 0.44],
      [-0.16, -0.43, 0.111, 0.355],
      [0.48, -0.14, 0.081, 0.271],
    ])
    s.line(gold, 0.023, [-0.28, 0, -0.12], [-0.28, 2.37, -0.12])
    s.line(gold, 0.069, [-0.28, 2.27, -0.12], [-0.28, 2.56, -0.12], true)
    const banner = s.c.length
    for (let j = 0; j < 36; j++) {
      let x = -0.293 - j * 0.032,
        h = 0.78 - j * 0.005,
        z = -0.12 + 0.091 * Math.sin(j * 0.214),
        y = 2.21 + 0.05 * Math.sin(j * 0.141)
      s.cube(cloth, x, y - h / 2, z, 0.034, h, 0.031)
      for (let v of [y, y - h]) s.cube(gold, x, v, z, 0.034, 0.03, 0.039)
      if (j > 6 && j < 22)
        for (let f of [-1, 1])
          s.cube(gold, x, y - 0.35, z + f * 0.019, 0.034, 0.424 - Math.abs(j - 14) * 0.052, 0.013)
    }
    for (let i = banner + 1; i < s.c.length; i += 3) s.c[i] += 2
  }
}
function horse(s, k, detail = false) {
  let hide = k === 5 ? 0xe3d5bd : k === 4 ? 0x935438 : 0x5a372a
  if (detail) {
    horseTrim(s, hide)
    s.loft(hide, [
      [-1.073, 1.29, 0.015, 0.015],
      [-1, 1.29, 0.23, 0.237],
      [-0.79, 1.286, 0.364, 0.347],
      [-0.59, 1.259, 0.407, 0.358],
      [-0.36, 1.248, 0.383, 0.316],
      [-0.08, 1.224, 0.39, 0.34],
      [0.28, 1.236, 0.427, 0.347],
      [0.57, 1.272, 0.469, 0.338],
      [0.799, 1.26, 0.366, 0.261],
      [0.928, 1.272, 0.195, 0.154],
      [0.979, 1.315, 0.008, 0.008],
    ])
    for (let f of [-1, 1]) {
      s.oval(hide, 0.563, 1.302, 0.234 * f, 0.23, 0.316, 0.114, -0.42)
      s.oval(hide, -0.69, 1.282, 0.243 * f, 0.271, 0.331, 0.129, 0.31)
      s.line(strap, 0.018, [-0.24, 1.643, 0.246 * f], [-0.105, 1.024, 0.425 * f])
      s.line(gold, 0.019, [-0.113, 1.032, 0.422 * f], [0.106, 1.036, 0.422 * f])
      for (let j = 0; j < 10; j++) {
        s.line(
          j % 2 ? gold : cloth,
          0.012,
          [-0.465 + j * 0.065, 1.188, 0.348 * f],
          [-0.47 + j * 0.065, 1.064, 0.358 * f],
          true,
        )
      }
    }
  } else {
    s.oval(hide, 0, 1.245, 0, 0.889, 0.403, 0.344)
    s.oval(hide, -0.61, 1.305, 0, 0.446, 0.401, 0.367)
    s.oval(hide, 0.56, 1.275, 0, 0.404, 0.476, 0.336)
  }
  s.rings(hide, [
    [1.32, 0.501, 0.34, 0.299],
    [1.65, 0.686, 0.322, 0.232],
    [2.05, 0.89, 0.209, 0.175],
    [2.23, 1, 0.157, 0.123],
  ])
  if (!detail)
    for (let i = 0; i < 9; i++)
      s.oval(black, 0.3 + i * 0.064, 1.63 + i * 0.065, 0, 0.143, 0.076, 0.1, 0.69)
  if (detail) {
    s.loft(hide, [
      [0.878, 2.126, 0.03, 0.035],
      [0.956, 2.157, 0.139, 0.135],
      [1.05, 2.148, 0.177, 0.171],
      [1.155, 2.087, 0.191, 0.179],
      [1.24, 2.034, 0.176, 0.151],
      [1.326, 1.942, 0.152, 0.134],
      [1.414, 1.854, 0.122, 0.122],
      [1.491, 1.813, 0.044, 0.057],
      [1.506, 1.806, 0.005, 0.005],
    ])
    for (let j = 0; j < 28; j++) {
      let a = j / 27
      s.line(
        j % 3 ? black : 0x46342b,
        0.022,
        [0.36 + a * 0.615, 1.669 + a * 0.596, 0.038],
        [0.153 + a * 0.692, 1.45 + a * 0.7, 0.132],
        true,
      )
      s.line(
        j % 3 ? black : 0x46342b,
        0.033,
        [-0.963, 1.467, 0.07 * Math.sin(j)],
        [-1.19 - a * 0.18, 0.48 + 0.28 * Math.abs(a - 0.5), 0.14 * Math.sin(j)],
        true,
      )
    }
  } else s.oval(hide, 1.19, 2.049, 0, 0.393, 0.194, 0.184, -0.766)
  s.oval(0x3b2a24, 1.425, 1.824, 0, 0.157, 0.139, 0.142, -0.666)
  s.oval(k === 5 ? 0xcdbfa8 : 0xba986d, 1.356, 2.026, 0, 0.042, 0.205, 0.041, 0.65)
  s.line(strap, 0.031, [1.29, 1.694, 0], [1.535, 1.921, 0])
  for (let f of [-1, 1]) {
    s.rings(
      hide,
      [
        [2.202, 1.04, 0.077, 0.061, 0.09 * f],
        [2.31, 1.025, 0.048, 0.064, 0.116 * f],
        [2.407, 1.015, 0.028, 0.049, 0.137 * f],
        [2.462, 0.99, 0.004, 0.003, 0.158 * f],
      ],
      10,
    )
    s.oval(black, 1.204, 2.123, 0.161 * f, 0.033, 0.021, 0.025, -0.18)
    s.oval(hide, 1.196, 2.161, 0.15 * f, 0.075, 0.029, 0.035, -0.24)
    s.oval(black, 1.522, 1.839, 0.093 * f, 0.048, 0.032, 0.024, -0.48)
    s.oval(gold, 1.048, 2.202, 0.17 * f, 0.034, 0.038, 0.014)
    s.line(strap, 0.021, [1.047, 2.243, 0.141 * f], [1.048, 1.91, 0.148 * f])
    s.oval(light, 1.216, 2.129, 0.185 * f, 0.005, 0.005, 0.005)
    s.line(strap, 0.024, [1.045, 2.197, 0.15 * f], [1.227, 2.198, 0.126 * f])
    s.line(gold, 0.013, [1.227, 2.198, 0.126 * f], [1.251, 2.186, 0])
    s.line(strap, 0.025, [0.986, 2.23, 0.129 * f], [1.357, 1.815, 0.15 * f])
    s.line(gold, 0.023, [1.32, 1.742, 0.13 * f], [1.492, 1.911, 0.13 * f])
    s.oval(gold, 1.35, 1.792, 0.164 * f, 0.048, 0.048, 0.021)
    if (k !== 3) s.line(strap, 0.014, [1.35, 1.792, 0.168 * f], [0.245, 1.925, 0.216 * f])
    s.oval(gold, -0.134, 1.39, 0.301 * f, 0.515, 0.317, 0.071)
    s.oval(cloth, -0.134, 1.39, 0.302 * f, 0.498, 0.294, 0.078)
    s.line(strap, 0.025, [0.231, 1.37, 0.334 * f], [0.861, 1.259, 0.211 * f])
    for (let j = 0; j < 7; j++)
      s.oval(gold, 0.26 + j * 0.083, 1.369 - 0.014 * j, (0.35 - j * 0.018) * f, 0.017, 0.018, 0.012)
    s.oval(gold, -0.418, 1.345, 0.37 * f, 0.047, 0.051, 0.012)
    s.line(strap, 0.04, [0.24, 1.565, 0.291 * f], [0.216, 0.944, 0.209 * f])
  }
  s.oval(strap, -0.026, 1.59, 0, 0.375, 0.116, 0.311)
  if (!detail) s.oval(black, -1.122, 1.055, 0, 0.118, 0.551, 0.122, -0.316)
}
function shoulderScale(s, side, near) {
  s.oval(cloth, 0, 0.006, -side * 0.017, 0.138, 0.12, 0.126)
  // Hinged shoulder lames. Inner cloth lobes run under the collar.
  for (let i = 0; i < 3; i++) {
    const y = i * 0.049 - 0.051,
      z = side * (0.029 - 0.01 * i)
    s.oval(i === 1 ? dark : steel, 0.01, y, z, 0.145 + i * 0.006, 0.069 + 0.006 * i, 0.11)
    s.oval(i === 1 ? gold : dark, 0.01, y - 0.018, z, 0.148 + i * 0.006, 0.055, 0.114)
    if (near)
      for (let j = -1; j <= 1; j++)
        s.oval(gold, 0.01 + j * 0.087, y - 0.022, z + side * (j ? 0.088 : 0.114), 0.011, 0.011, 0.009)
  }
  s.oval(steel, 0.008, 0.089, 0, 0.129, 0.044, 0.096)
}
function glove(s, side) {
  s.oval(strap, -0.021, 0, side * 0.017, 0.056, 0.076, 0.055)
  for (let j = 0; j < 4; j++) {
    const h = 0.031 * j - 0.046
    s.oval(0x62422e, 0.031, h, side * 0.018, 0.035, 0.018, 0.04)
    s.oval(0x3c281d, 0.025, h, -side * 0.028, 0.032, 0.015, 0.023)
    s.oval(0x825c3c, 0.042, h, side * 0.026, 0.019, 0.013, 0.026)
  }
  s.oval(0x5e402d, 0.004, 0.046, -side * 0.044, 0.048, 0.024, 0.02, -0.55)
  s.oval(dark, -0.026, 0.008, side * 0.061, 0.038, 0.051, 0.01)
}
function gear(s, k, f, detail = false) {
  if (f === -1 && k === 0) shieldFace(s, detail)
  if (f === -1 && k === 3) riderShield(s, detail)
  if (f === 1 && [0, 5].includes(k)) {
    s.line(strap, 0.023, [0, -0.18, 0], [0, 0.115, 0])
    s.line(gold, 0.025, [-0.12, 0.086, 0], [0.12, 0.086, 0])
    s.rings(
      light,
      [
        [0.1, 0, 0.049, 0.017],
        [0.729, 0.068, 0.054, 0.014],
        [0.933, 0.152, 0.001, 0.001],
      ],
      6,
    )
    s.line(steel, 0.011, [0, 0.098, 0], [0.081, 0.769, 0])
  }
  if (f === 1 && [1, 3].includes(k)) {
    let end = k === 3 ? 2.45 : 2
    s.line(wood, 0.03, [0, -1.035, 0], [0, end, 0])
    for (const center of k === 1 ? [0, offhandSocket] : [0]) {
      s.line(strap, 0.035, [0, center - 0.106, 0], [0, center + 0.106, 0])
      for (const edge of [-1, 1]) {
        const h = center + 0.102 * edge
        s.line(gold, 0.037, [0, h - 0.009, 0], [0, h + 0.009, 0])
      }
    }
    s.line(light, 0.077, [0, end, 0], [0, end + 0.361, 0], true)
    s.line(gold, 0.039, [0, end - 0.176, 0], [0, end, 0])
    s.line(cloth, 0.065, [0, end - 0.011, 0], [-0.124, end - 0.382, 0.011], true)
  }
  if (f === -1 && [2, 4].includes(k)) {
    for (let a of [-1, 1]) {
      s.line(wood, 0.027, [0, 0, 0], [-0.067, 0.351 * a, 0])
      s.line(gold, 0.021, [-0.067, 0.351 * a, 0], [-0.224, 0.663 * a, 0])
      s.line(wood, 0.016, [-0.224, 0.663 * a, 0], [-0.168, 0.76 * a, 0])
    }
  }
}
const identity = new M()
let temp = new T.Object3D()
function local(x, y, z, a = 0, rx = 0, ry = 0) {
  temp.position.set(x, y, z)
  temp.rotation.set(rx, ry, a, 'YZX')
  temp.updateMatrix()
  return temp.matrix
}
export function soldiers(scene) {
  const parts = new Map(),
    mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.53, metalness: 0.17 })
  const time = { value: 0 }
  let fading = 0
  function fadeProgram(shader) {
    shader.vertexShader =
      '#ifdef USE_INSTANCING\nattribute float exitFade;\n#endif\nvarying float vExitFade;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
       #include <begin_vertex>
       vExitFade=0.;
       #ifdef USE_INSTANCING
       vExitFade=exitFade;
       #endif
     `,
      )
    shader.fragmentShader =
      'varying float vExitFade;\n' +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `
       #include <clipping_planes_fragment>
       if (vExitFade>0. && fract(52.982*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))))<vExitFade)discard;
     `,
      )
  }
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  depth.onBeforeCompile = fadeProgram
  mat.onBeforeCompile = (shader) => {
    fadeProgram(shader)
    shader.uniforms.time = time
    shader.vertexShader =
      'varying float metal; varying vec3 surface; uniform float time;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
  #include <begin_vertex>
  surface=position;
  if(color.g>1.5){
   transformed.z+=.13*(-.3-position.x)*sin(time*.27+position.x*6.);
  }`,
      )
    shader.fragmentShader =
      'varying float metal; varying vec3 surface;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
  #include <color_fragment>
  vec3 cell=fract(floor(surface*147.)*vec3(.1531,.1278,.1373));
  cell+=dot(cell,cell.yzx+33.33);
  float grain=fract((cell.x+cell.y)*cell.z);
  float weave=sin(402.*surface.y)*sin(352.*(surface.x+surface.z));
  float detail=1.-smoothstep(.001,.007,length(fwidth(surface)));
  float mottling=sin(surface.x*34.+sin(surface.y*47.))*sin(surface.z*41.+surface.y*21.);
  diffuseColor.rgb*=.91+.18*grain+.076*mottling+.11*weave*(1.-metal)*detail;
  diffuseColor.rgb+=metal*vec3(.09,.073,.051)*detail*step(.975,grain);
  diffuseColor.rgb*=1.-.11*metal*pow(.5+.5*sin(162.*surface.y+sin(47.*surface.x)),5.);
  
  `,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor=mix(.83,.36,metal)+.105*(grain-.5);',
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor=mix(.025,.48,metal);',
      )
    shader.vertexShader = shader.vertexShader.replace(
      '#include <color_vertex>',
      `metal=step(1.5,color.b); vColor = vec4(color.r>1.5 ? instanceColor : color-vec3(0.,2.*step(1.5,color.g),metal*2.),1.0);`,
    )
  }
  const rigs = rigPool(scene, mat)
  const pending = []
  for (const team of [0, 1])
    for (let k = 0; k < 6; k++)
      for (const mount of k >= 3 ? [true, false] : [false]) {
        pending.push(() =>
          rigs.prepare(
            k,
            team,
            mount,
            () => {
              const model = new Sculpt(true)
              ;(mount ? horse : torso)(model, k, true)
              return model.build()
            },
            colors[team],
          ),
        )
      }
  function detailRig(u, isHorse, col, matrix, t, phase, power, hit, twist, chest, motion) {
    rigs.pose(
      u,
      isHorse,
      () => {
        let model = new Sculpt(true)
        ;(isHorse ? horse : torso)(model, u.k, true)
        return model.build()
      },
      col,
      matrix,
      t,
      phase,
      power,
      hit,
      twist,
      chest,
      motion,
    )
  }
  // Use the same joints, pose, colours, shield coverage and contact shadows.
  // Only the tessellation of sub-pixel features changes at long range.
  let eye, threshold
  const coarse = new Map()
  function part(name, build, base, col, x = 0, y = 0, z = 0, a = 0, rx = 0, ry = 0) {
    const p = base.elements
    const distant = (p[12]-eye.x)**2 + (p[13]-eye.y)**2 + (p[14]-eye.z)**2 > threshold
    const bucket = distant ? coarse : parts
    let mesh = bucket.get(name)
    if (!mesh) {
      let s = new Sculpt(true, distant)
      build(s)
      if (!s.p.length) return
      mesh = new T.InstancedMesh(s.build(), mat, 400)
      mesh.name = name
      mesh.customDepthMaterial = depth
      mesh.geometry.setAttribute(
        'exitFade',
        new T.InstancedBufferAttribute(new Float32Array(400), 1).setUsage(T.DynamicDrawUsage),
      )
      mesh.frustumCulled = false
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      scene.add(mesh)
      mesh.count = 0
      bucket.set(name, mesh)
    }
    const dissolve = mesh.geometry.attributes.exitFade
    if (dissolve.array[mesh.count] !== fading) {
      dissolve.array[mesh.count] = fading
      dissolve.needsUpdate = true
    }
    mesh.setMatrixAt(mesh.count, new M().multiplyMatrices(base, local(x, y, z, a, rx, ry)))
    mesh.setColorAt(mesh.count++, col)
  }
  function reinLink(a, b, col) {
    const d = b.clone().sub(a)
    const len = d.length()
    const matrix = new M().compose(
      a,
      new T.Quaternion().setFromUnitVectors(new V(0, 1, 0), d.normalize()),
      new V(1, len, 1),
    )
    part('bridleLines', (s) => s.line(strap, 0.012, [0, 0, 0], [0, 1, 0]), matrix, col)
  }
  function reins(base, hands, acting, col, bob) {
    const wrist = new V(...acting.left.p)
    wrist.x -= 0.015
    wrist.y -= 0.037
    wrist.applyMatrix4(hands)
    for (const f of [-1, 1]) {
      const head = new V(1.35, 1.792 + 0.034 * bob, 0.168 * f).applyMatrix4(base)
      const loose = new V(0.73, 1.717 + 0.012 * bob, 0.264 * f).applyMatrix4(base)
      const withers = new V(0.341, 1.724 + 0.022 * bob, f * 0.151).applyMatrix4(base)
      reinLink(head, loose, col)
      reinLink(loose, withers, col)
      reinLink(withers, wrist, col)
    }
  }
  // The detached horse and its former rider never share a body transform.
  // Both mounted and unmounted horses use this same articulated leg chain.
  function drawHorse(
    { u, k, base, near, bob, power, phase, hit, fall, gallop, velocity, acting },
    col,
    t,
    usingGait,
    detached = false,
  ) {
    if (near)
      detailRig(
        u,
        true,
        col,
        base.clone().multiply(local(0, 0.034 * bob, 0)),
        t,
        phase,
        power,
        hit,
        0,
        undefined,
        acting,
      )
    else part('horse' + k, (s) => horse(s, k), base, col, 0, 0.034 * bob)
    for (let side of [-1, 1])
      for (let end of [-1, 1]) {
        const path = hoofPath(
          phase,
          side,
          end,
          power,
          gallop,
          1 - ease((velocity - 0.8) / 1.65),
          usingGait ? velocity : null,
          1 - fall,
        )
        const folded = detached ? foldHoof(path, side, end, fall) : 0
        const left = 0.59 * end,
          top = 1.31 + 0.034 * bob,
          lateral = 0.201 * side
        const point = new V(left + path.x, 0, lateral).applyMatrix4(base)
        const height = detached
          ? (ground(point.x, point.z) - point.y) * (1 - folded) + path.lift
          : (ground(point.x, point.z) - point.y + path.lift) * (1 - fall)
        const stride = solveLeg(path.x, top - 0.135 - height, end)
        const thigh = base.clone().multiply(local(left, top, lateral, stride.upper))
        thigh.scale(new V(1, (0.626 * stride.scale) / 0.612, 1))
        part(
          'hthigh' + k,
          (s) => {
            s.oval(k === 5 ? 0xe3d5bd : k === 4 ? 0x935438 : 0x5a372a, 0, -0.194, 0, 0.203, 0.38, 0.172)
            s.line(k === 5 ? 0xe3d5bd : strap, 0.093, [0, -0.27, 0], [0, -0.62, 0])
          },
          thigh,
          col,
        )
        const foot = base
          .clone()
          .multiply(
            local(
              left + 0.626 * stride.scale * Math.sin(stride.upper),
              top - 0.626 * stride.scale * Math.cos(stride.upper),
              lateral,
              stride.lower,
            ),
          )
        foot.scale(new V(1, (0.613 * stride.scale) / 0.56, 1))
        const hoof = base
          .clone()
          .multiply(local(left + path.x, height + 0.135, lateral, -path.lift * 0.92))
        part(
          'hoof',
          (s) => {
            s.rings(black, [
              [-0.135, 0.021, 0.112, 0.092],
              [-0.116, 0.021, 0.113, 0.094],
              [-0.029, 0, 0.082, 0.078],
              [0.014, -0.002, 0.073, 0.069],
            ])
            s.oval(0x362823, -0.013, 0.008, 0, 0.077, 0.077, 0.072)
            s.rings(0x766451, [
              [-0.136, 0.021, 0.114, 0.093],
              [-0.124, 0.021, 0.115, 0.094],
            ])
          },
          hoof,
          col,
        )
        part(
          'shin' + k,
          (s) => {
            s.oval(k === 5 ? 0x99836d : 0x382923, 0, 0, 0, 0.088, 0.112, 0.089)
            s.rings(k === 5 ? 0x99836d : 0x382923, [
              [-0.56, 0, 0.068, 0.067],
              [-0.43, -0.016, 0.071, 0.074],
              [-0.33, 0.003, 0.053, 0.049],
              [-0.06, 0, 0.068, 0.069],
              [0.05, 0, 0.08, 0.081],
            ])
            s.line(k === 5 ? 0x99836d : 0x352723, 0.055, [0, -0.43, 0], [0, -0.57, 0])
          },
          foot,
          col,
        )
      }
  }
  let colors = [new T.Color(0xac2630), new T.Color(0x214f94)]
  const stringGeo = new T.BufferGeometry()
  const coords = new Float32Array(100 * 4 * 3)
  stringGeo.setAttribute('position', new T.BufferAttribute(coords, 3))
  let string = new T.LineSegments(stringGeo, new T.LineBasicMaterial({ color: 0xc5ad7b }))
  string.frustumCulled = false
  scene.add(string)
  const visible = new T.Frustum(),
    bounds = new T.Sphere(new V(), 2.55),
    projection = new M()
  const shadowTip = new V()
  function outsideCamera(center, reach, sun) {
    // Retain off-screen casters whose shadows could still reach the picture.
    // Test a capsule swept down the sunlight direction beyond the tallest banner.
    shadowTip.copy(center).addScaledVector(sun, -6.5 / sun.y)
    for (const plane of visible.planes)
      if (plane.distanceToPoint(center) < -reach && plane.distanceToPoint(shadowTip) < -reach) return true
    return false
  }
  return (b, t, settle, camera, high, sun, pin) => {
    camera.updateMatrixWorld()
    visible.setFromProjectionMatrix(
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    rigs.begin()
    if (high && pending.length) pending.shift()()
    time.value = t
    eye = camera.position
    threshold = (high ? 46 : 28) ** 2
    for (const bucket of [parts,coarse]) for (const m of bucket.values()) m.count = 0
    const recent = impacts(b, t, settle),
      blocks = actionFeedback(b.events, t)
    let si = 0
    const poses = [],
      detached = [],
      guards = [],
      shields = [[], []]
    for (let i = 0; i < b.units.length; i++) {
      const u = b.units[i]
      const air = departure(b, u, t, settle)
      let k = u.k,
        m = isMounted(u) || !!(air && t < air.h.exit),
        bow = k === 2 || k === 4,
        col = colors[u.team],
        f = renderFraction(u, b, t)
      let x = T.MathUtils.lerp(u.px ?? u.x, u.x, f),
        z = T.MathUtils.lerp(u.pz ?? u.z, u.z, f)
      let fall = u.dead && !air ? clamp((t + settle - u.dead) / 14, 0, 1) : 0
      if (u.dead && t - u.dead > 125) continue
      const collapse = ease(fall),
        fold = Math.sin(collapse * Math.PI)
      const impact = recent.get(u.id)
      const guard = impact?.guard ?? 0
      const { velocity, bend, braced, cancel, gap, stop, start } = motionSample(b, u, f)
      const lost = air?.h.gesture
      const pre = lost?.pre || (cancel?.pre ?? u.pre ?? stats[k][5]),
        endTick =
          lost?.animEnd ??
          cancel?.end ??
          u.animEnd ??
          (u.secondary ? -100 : u.ready - stats[k][4] - 1 + pre)
      const keys = gesture(
        k,
        u.id,
        endTick,
        pre,
        air ? Math.min(t, air.h.exit) : cancel ? cancel.tick : u.dead ? Math.min(t, u.dead) : t,
        (1 - collapse) * (air ? 1 - ease(air.age / 6) : cancel ? 1 - ease(cancel.age / 4) : 1),
      )
      const breath = Math.sin((u.dead ? u.dead : t) * 0.125 + u.id)
      let power = clamp(velocity / 2.6, 0, 1) * (1 - fall)
      if (air && !m) power = mixSeat(power, air)
      const metres =
        u.path - (1 - f) * (air && m ? Math.hypot(u.x - u.px, u.z - u.pz) : Math.hypot(u.vx, u.vz) / hz)
      const riding = m && !!b.ruleset
      const gaitTime = Math.max(0, Math.min(u.dead || Infinity, b.tick - 1 + f)) / hz
      let phase = (riding ? mountedPhase(metres, gaitTime) : metres * (m ? 1.94 : 3.9)) + u.id * 2.31
      if (air && !m) phase = riderPhase(air, phase, u.id)
      let hit = impact?.weight ?? 0,
        bob =
          power *
          (m || air?.seat
            ? 0.64 * Math.sin(phase * 2 - 0.32) + 0.36 * Math.sin(phase)
            : -Math.cos(phase * 2))
      let yaw = u.a + wrap((u.pa ?? u.a) - u.a) * (1 - f)
      yaw = followThrough(u, t, endTick, yaw)
      let base = local(
        x,
        ground(x, z) + (m ? 0.35 : 0.17) * fall - Math.max(0, t - (u.dead || Infinity) - 90) * 0.021,
        z,
        0,
        ease((fall - 0.14) / 0.86) * (u.idx % 2 ? 1.56 : -1.56),
        -yaw + (u.team ? Math.PI : 0),
      ).clone()
      bounds.center.set(x, ground(x, z) + 1.45, z)
      let near =
        high &&
        Math.hypot(camera.position.x - x, camera.position.z - z, camera.position.y - ground(x, z) - 1.5) <
          13 &&
        visible.intersectsSphere(bounds)
      const seatWeight = m ? 1 : (air?.seat ?? 0)
      const ridingSpeed = m ? velocity : (air?.gait?.speed ?? 0)
      const bendRate = m ? bend : (air?.gait?.bend ?? 0)
      const gallop = seatWeight * T.MathUtils.smoothstep(ridingSpeed, 2.6, 6.2) * (1 - fall)
      const bank = seatWeight * clamp(bendRate * ridingSpeed * 0.46, -0.19, 0.19) * (1 - fall)
      const armedBow = bow && u.secondary
      const fighting = k === 1 || k === 3 || k === 0 || armedBow
      const actor = air
        ? {
            ...u,
            level: lost.level * air.seat,
            prevLevel: lost.prevLevel * air.seat,
            buckler: k === 3 || lost.buckler,
            charge: lost.charge,
          }
        : u
      const acting = fighting
        ? (armedBow ? bowPose : contactPose)(actor, keys, {
            air,
            pre,
            cancelled: air ? air.age > 0 : !!cancel,
            cancelWeight: air ? 1 - ease(air.age / 6) : cancel ? 1 - ease(cancel.age / 4) : 1,
            gap,
            t,
            f,
            bend,
            phase,
            power,
            gallop,
            braced,
            breath,
            age: (air ? Math.min(t, air.h.exit) : armedBow && cancel ? cancel.tick : t) - endTick,
            guard,
            high: k === 0 && gap < 4.8 ? highGuard(b, u, x, z, yaw, f, t) : 0,
            collapse,
            blocked: blocks.has(u.id),
            aimHigh: +(b.units[u.aim]?.mounted ?? b.units[u.aim]?.k >= 3),
            variantTick: endTick,
          })
        : null
      const [, , , , , draw, hx, hy, hzGrip, arc, sweep, pull] = keys
      const shift = acting?.shift ?? keys[0],
        sink = acting?.sink ?? keys[1],
        roll = acting?.roll ?? keys[2],
        lean = acting?.lean ?? keys[3],
        turn = acting?.turn ?? keys[4]
      if (seatWeight) {
        const dx = 0.69 * Math.cos(yaw) * u.sign,
          dz = 0.69 * Math.sin(yaw) * u.sign
        const pitch = Math.atan2(ground(x + dx, z + dz) - ground(x - dx, z - dz), 1.38)
        base.multiply(
          local(0, 0, 0, seatWeight * pitch * (1 - fall) + 0.032 * gallop * Math.sin(phase), bank * 0.52),
        )
      }
      const pelvis = base
        .clone()
        .multiply(
          local(
            shift * (1 - (air?.weight ?? 0)) +
              (air?.tx ?? 0) -
              (m ? 0.36 : 0.14) * collapse -
              0.045 * hit,
            (air?.y ?? (m ? 1.642 : 0.884)) +
              bob * (0.036 + 0.025 * seatWeight) +
              breath * 0.007 +
              sink * (1 - (air?.weight ?? 0)) -
              fold * (m ? 0.08 : 0.25) -
              (m ? 0.32 : 0.13) * collapse +
              0.032 * seatWeight * power * Math.sin(phase * 2 - 1.2),
            (acting?.sway ?? 0) + (air?.tz ?? 0),
            air && !m ? air.bend : 0,
            air?.roll ?? 0,
          ),
        )
      const frame = local(
        0,
        0,
        0,
        lean +
          hit * 0.23 -
          0.52 * fold -
          power * 0.091 -
          gallop * (0.135 + 0.036 * Math.sin(phase - 0.45)),
        roll +
          hit * (impact?.lateral ?? 0) * 0.24 +
          bank * 0.48 +
          (m ? 0.12 * collapse * (u.idx % 2 ? 1 : -1) : 0),
        acting?.hipYaw ?? 0,
      ).clone()
      let root = pelvis.clone().multiply(frame)
      const seat = root
      if (k === 4 && u.look !== undefined && (m || air)) {
        const look = u.look + wrap((u.oldLook ?? u.look) - u.look) * (1 - f)
        const sight = armedBow
          ? (1 - ease(acting.portion / 0.35)) * riderAim(u, b.tick, f) * (air ? 1 - ease(air.age / 6) : 1)
          : 0
        const turnInSeat = armedBow ? saddleYaw(sight) : clamp(wrap(look - yaw), -2.15, 2.15)
        if (armedBow) turnBow(acting, sight - turnInSeat)
        root = seat.clone().multiply(local(0, 0, 0, 0, 0, -turnInSeat))
      }
      const twist =
        turn + 0.12 * hit * (impact?.lateral ?? 0) + 0.106 * Math.sin(phase) * power + 0.025 * breath
      const pole = k === 1 || (k === 3 && !acting.swordPose)
      const hands = fighting && !armedBow ? pelvis : root
      let chest
      if (acting) {
        if (!armedBow) acting.linked = k === 1
        if (air) {
          acting.contactBlend *= air.seat + air.restore
          groundHands(air, hands, acting, k)
        }
        const rest = Math.sin(0.095 * (u.dead ? Math.min(t, u.dead + 12) : t) + u.id * 2.4)
        chest = upperBody(armedBow ? identity : frame, acting, twist, power, phase, hit, rest, collapse)
        if (armedBow && acting.draw > 0.58) {
          const look =
            k === 4 && u.look !== undefined
              ? u.look + wrap((u.oldLook ?? u.look) - u.look) * (1 - f)
              : yaw
          settleDraw(acting, root, look, u.sign)
        }
      }
      const foe = b.units[u.aim]
      const tight = foe ? ease((1.7 - Math.hypot(foe.x - x, foe.z - z)) / 0.88) : 0
      const slashWeight = ease(draw) * tight
      const bowHand = [0.371 + hx, 0.116 + hy, 0.167 + hzGrip]

      const state = {
        air,
        u,
        k,
        m,
        bow,
        col,
        stop,
        start,
        x,
        z,
        fall,
        collapse,
        fold,
        guard,
        pre,
        endTick,
        breath,
        power,
        phase,
        hit,
        bob,
        base,
        gallop,
        velocity,
        near,
        fighting,
        acting,
        draw,
        hx,
        hy,
        hzGrip,
        arc,
        sweep,
        pull,
        shift,
        root,
        seat,
        twist,
        pole,
        hands,
        chest,
        slashWeight,
        bowHand,
      }
      poses[u.id] = state
      if ((k === 0 || u.buckler) && fall < 0.72) guards.push(state)
    }
    bowGuards(poses, t)
    for (const s of guards) shields[1 - s.u.team].push(shieldSurface(s))
    for (let unit of b.units) {
      const paired = b.mounts?.[unit.mount]
      if (paired?.exit && t >= paired.exit) {
        const mount = releasedHorse(b, unit, paired, t, settle)
        if (mount) {
          bounds.center.set(mount.x, ground(mount.x, mount.z) + 1, mount.z)
          if (!sun || !outsideCamera(bounds.center, 4.5, sun)) {
            detached.push(mount)
            mount.near =
              high &&
              mount.alpha >= 0.999 &&
              camera.position.distanceTo(bounds.center) < 13 &&
              visible.intersectsSphere(bounds)
            fading = 1 - mount.alpha
            drawHorse(
              mount,
              colors[unit.team],
              Math.min(t, paired.dead ? paired.dead + 15 : Infinity),
              true,
              true,
            )
            fading = 0
          }
        }
      }
      const state = poses[unit.id]
      const seatWeight = state?.m ? 1 : (state?.air?.seat ?? 0)
      if (!state) continue
      const {
        air,
        u,
        k,
        m,
        bow,
        col,
        x,
        z,
        fall,
        collapse,
        fold,
        guard,
        pre,
        endTick,
        breath,
        power,
        phase,
        hit,
        bob,
        base,
        gallop,
        velocity,
        near,
        fighting,
        acting,
        draw,
        hx,
        hy,
        hzGrip,
        arc,
        sweep,
        pull,
        shift,
        root,
        seat,
        twist,
        pole,
        hands,
        chest,
        slashWeight,
        bowHand,
      } = state
      if (sun) {
        bounds.center.set(x, ground(x, z) + 1.45, z)
        if (outsideCamera(bounds.center, m ? 4.5 : pole ? 3.8 : 2.9, sun)) continue
      }
      if (acting && fall < 0.7 && (!acting.archery || acting.contactBlend))
        resolveOverlaps(state, shields[u.team], poses[u.aim], t)
      if (m) {
        if (recent.get(u.id)?.mount) state.hit = Math.max(state.hit, recent.get(u.id).mount)
        drawHorse(state, col, t, !!b.ruleset)
      }
      const groundedKit = !m && u.mount != null && (air || u.fall)
      const restSlot = (slot, type, frame = hands) =>
        groundedKit ? propFloor(frame, slot, type, true) : slot
      if (groundedKit && acting) {
        if (k === 5) acting.right = propFloor(hands, acting.right, 'captain')
        if (k === 3 && acting.primaryGrip) acting.right = propFloor(hands, acting.right, 'pole')
        if (k === 4 && acting.primaryGrip) acting.left = propFloor(hands, acting.left, 'bow')
        if (acting.swordPose) acting.right = propFloor(hands, acting.right, 'blade')
        if (k === 3 || acting.shieldGrip) acting.left = shieldFloor(hands, acting.left)
      }
      if (k === 3 && (m || u.secondary)) {
        if (near && m) reins(base, hands, acting, col, bob)
        if (u.secondary) {
          const saddleRest = restSlot(poleRest(u, air), 'pole')
          const belt = restSlot(beltRest, 'blade')
          const haft = acting.primaryGrip ? acting.right : saddleRest
          const blade = acting.swordPose ? acting.right : belt
          part('gear31', (s) => gear(s, 3, 1), hands, col, ...haft.p, ...haft.r)
          part('sabre3', cavalryBlade, hands, col, ...blade.p, ...blade.r)
          part('sheath3', cavalryBelt, hands, col, ...belt.p, ...belt.r)
          part('carrier3', saddleClip, hands, col, ...saddleRest.p, ...saddleRest.r)
        }
      }
      if (acting?.archery) {
        const bowSlot = acting.primaryGrip ? acting.left : restSlot(bowsAtRest(k), 'bow')
        const loop = restSlot(bladeAtRest(k), 'blade', seat)
        const bladeSlot = acting.swordPose ? acting.right : loop
        const place = (name, make, space, slot) => part(name, make, space, col, ...slot.p, ...slot.r)
        const quality = near ? 'fine' : ''
        place('arc' + k + quality, (s) => bowMesh(s, k, near), hands, bowSlot)
        place(
          k === 2 ? 'great' + quality : 'sabre3',
          k === 2 ? (s) => greatBlade(s, near) : cavalryBlade,
          acting.swordPose ? hands : seat,
          bladeSlot,
        )
        place('bladeLoop' + k, (s) => swordHanger(s, k), seat, loop)
        if (k === 4) {
          place(
            'round4' + quality,
            (s) => riderShield(s, near),
            acting.shieldGrip ? hands : seat,
            acting.shieldGrip ? acting.left : groundedKit ? shieldFloor(seat, backShield) : backShield,
          )
          if (near && m) reins(base, hands, acting, col, bob)
        }
        const bowFrame = hands.clone().multiply(local(...bowSlot.p, ...bowSlot.r))
        const [bx, by] = tipOfBow(k)
        const pullTo = new V(...acting.right.p).applyMatrix4(hands)
        const taut =
          acting.primaryGrip && !acting.passing
            ? ease((acting.age + pre * 0.66) / (pre * 0.16)) *
              (1 - ease(acting.age / 1.12)) *
              (1 - collapse) *
              acting.release
            : 0
        const middle = new V(bx, 0, 0).applyMatrix4(bowFrame).lerp(pullTo, taut)
        for (const edge of [-1, 1]) {
          new V(bx, edge * by, 0).applyMatrix4(bowFrame).toArray(coords, si)
          middle.toArray(coords, si + 3)
          si += 6
        }
        if (acting.loaded && taut > 0.62) {
          const mid = new V(0, 0.017, -0.025).applyMatrix4(bowFrame)
          const toward = mid.sub(middle).normalize()
          const q = new T.Quaternion().setFromUnitVectors(new V(1, 0, 0), toward)
          const mat = new M()
            .makeRotationFromQuaternion(q)
            .setPosition(middle.clone().addScaledVector(toward, 0.689))
          part('looseArrow', nocked, mat, col)
        }
      }
      // Optional spectator cue follows the same animated torso, including a fall.
      if (pin?.id === u.id && u.hp) {
        pin.point.set(0, 0.98, 0).applyMatrix4(root)
        pin.drawn = true
      }
      if (near) detailRig(u, false, col, root, t, phase, power, hit, twist, chest, acting)
      else part('body' + k, (s) => torso(s, k), root, col, 0, 0, 0, 0, 0, fighting ? 0.79 * twist : 0)
      for (let side of [-1, 1]) {
        let step = Math.sin(phase) * side * power
        const inSeat = m || !!(air && air.feet < 1)
        let leg = seat
          .clone()
          .multiply(
            local(
              0,
              0,
              side * 0.121,
              inSeat
                ? 0.71 + 0.065 * power * Math.sin(phase - 0.36) + 0.34 * fold
                : 0.58 * step + 0.074 * side + 0.88 * fold + 0.23 * side * collapse,
              inSeat ? -0.66 * side : -0.086 * side,
            ),
          )
        let boot = leg
          .clone()
          .multiply(
            local(
              0,
              -0.424,
              0,
              inSeat
                ? -0.91 - 0.11 * power * Math.sin(phase - 0.73) - 0.5 * fold
                : -1.34 * fold - 0.36 * collapse - 0.65 * Math.max(0, -Math.cos(phase) * side) * power,
              inSeat ? 0.45 * side : 0,
            ),
          )
        const grounded = plantFeet(state, side, leg, boot)
        leg = grounded.thigh
        boot = grounded.shin
        part(
          'leg',
          (s) => {
            s.rings(dark, [
              [-0.493, 0, 0.066, 0.072],
              [-0.395, 0, 0.1, 0.094],
              [-0.22, 0, 0.114, 0.109],
              [-0.05, 0, 0.128, 0.114],
              [0.019, 0, 0.103, 0.092],
            ])
            s.oval(steel, 0.051, -0.41, 0, 0.079, 0.097, 0.091)
          },
          leg,
          col,
        )
        part(
          'boot',
          (s) => {
            s.rings(strap, [
              [-0.405, 0, 0.068, 0.073],
              [-0.314, 0, 0.075, 0.077],
              [-0.14, -0.013, 0.097, 0.087],
              [-0.039, 0, 0.087, 0.078],
              [0.033, 0, 0.074, 0.07],
            ])
            for (let j of [-0.28, -0.32]) s.line(black, 0.082, [0, j, 0], [0, j + 0.024, 0])
            s.line(steel, 0.106, [0, 0, 0], [0, -0.079, 0])
            s.oval(strap, 0, -0.35, 0, 0.074, 0.058, 0.08)
          },
          boot,
          col,
        )
        part(
          'shoe',
          (s) => {
            s.oval(black, 0.045, -0.003, 0, 0.156, 0.076, 0.092)
            s.cube(strap, 0.051, -0.066, 0, 0.26, 0.033, 0.169)
            s.oval(strap, 0.155, -0.053, 0, 0.055, 0.027, 0.084)
            s.cube(black, -0.032, -0.066, 0, 0.114, 0.035, 0.166)
            s.oval(0x463026, 0.137, -0.002, 0, 0.067, 0.047, 0.088)
          },
          grounded.shoe,
          col,
        )
        let sw = side === 1,
          shield = !sw && (k === 0 || u.buckler || (air && k === 3))
        let [ax, ay, az] = [0.28 - 0.136 * step, 0.085, side * 0.286]
        const anchor = acting ? (sw ? acting.right : acting.left) : null
        if (anchor) {
          ;[ax, ay, az] = anchor.p
        } else if (seatWeight && !sw && !bow) {
          ax += (0.35 - 0.055 * bob - ax) * seatWeight
          ay += (0.194 + 0.025 * bob - ay) * seatWeight
          az += (-0.164 - az) * seatWeight
        } else if (bow) {
          ;[ax, ay, az] = sw
            ? bowHand
            : [0.391 + 0.188 * draw, 0.116 + draw * 0.452, -0.237 + 0.171 * draw]
        } else if (sw) {
          ax = 0.312 + hx - 0.155 * slashWeight - 0.12 * step * (1 - draw)
          ay = 0.094 + hy + 0.023 * breath
          az = 0.28 + hzGrip
        }
        if (!anchor) {
          ay -= 0.06 * collapse
          ax -= 0.14 * collapse
        }
        if (!anchor && air && air.age > 4) {
          const wrist = new V(ax, ay, az).applyMatrix4(hands)
          const delta = ground(wrist.x, wrist.z) + 0.093 - wrist.y
          if (delta > 0) {
            wrist.y += delta * ease((air.age - 4) / 4)
            ;[ax, ay, az] = wrist.applyMatrix4(hands.clone().invert()).toArray()
          }
        }
        let start = [0, 0.412, side * 0.245],
          end = [ax, ay, az]
        if (anchor) start = anchor.start
        else if (near) {
          start[0] += 0.245 * side * Math.sin(twist)
          start[2] *= Math.cos(twist)
        }
        let elbow = anchor
          ? solveElbow(start, end, side, sw ? acting.elbow : k === 1 ? 0.32 : guard * 0.8, pole)
          : armJoint(start, end, side, bow && sw ? pull : 0)
        if (acting) {
          const sleeve = new V(...elbow).sub(new V(...start)).normalize()
          const orientation = acting.shoulders.clone()
          sleeve.applyQuaternion(orientation.clone().invert())
          const lift = new T.Quaternion().setFromUnitVectors(new V(0, -1, 0), sleeve)
          const follow = new T.Quaternion().slerp(lift, 0.41)
          const basePad = hands
            .clone()
            .multiply(new M().compose(new V(...start), orientation.multiply(follow), new V(1, 1, 1)))
          part('pad' + side + (near ? 'fine' : ''), (s) => shoulderScale(s, side, near), basePad, col)
        }
        for (let [i, v, w] of [
          [0, start, elbow],
          [1, elbow, end],
        ]) {
          let p = new V(...v),
            d = new V(...w).sub(p),
            len = d.length()
          let joint = hands
            .clone()
            .multiply(
              new M().compose(
                p,
                new T.Quaternion().setFromUnitVectors(axis, d.normalize()),
                new V(1, len, 1),
              ),
            )
          part(
            'arm' + i,
            (s) => {
              s.rings(i ? strap : cloth, [
                [0, 0, 0.076, 0.074],
                [0.16, 0, 0.094, 0.09],
                [0.44, 0, 0.089, 0.084],
                [0.94, 0, i ? 0.055 : 0.069, i ? 0.058 : 0.072],
                [1.04, 0, 0.055, 0.054],
              ])
              s.oval(i ? strap : cloth, 0, 0.04, 0, 0.078, 0.236, 0.079)
              s.line(i ? steel : dark, 0.075, [0, 0.56, 0], [0, 0.77, 0])
              s.line(i ? gold : steel, 0.083, [0, 0.18, 0], [0, 0.36, 0])
            },
            joint,
            col,
          )
        }
        const orientation = anchor?.r ?? [0, 0, 0]
        if (near) part('fingers' + side, (s) => glove(s, side), hands, col, ...end, ...orientation)
        else
          part(
            'hand',
            (s) => s.oval(strap, 0, 0, 0, 0.079, 0.078, 0.065),
            hands,
            col,
            ...end,
            ...orientation,
          )
        const angle = bow ? -0.52 + arc : -0.42 + arc + 0.18 * step * (1 - draw)
        if (!acting?.archery && (sw ? !bow && !u.secondary : bow || shield)) {
          const orientation = anchor?.r ?? [
            angle - (k === 5 ? 0.61 : 0) * ease(draw),
            0,
            bow ? 0 : sweep - 0.84 * slashWeight,
          ]
          part(
            'gear' + k + side + (shield && near ? 'fine' : ''),
            (s) => gear(s, k, side, near),
            hands,
            col,
            ...end,
            ...orientation,
          )
        }
        if (bow && !sw && !acting?.archery) {
          let bowMat = root.clone().multiply(local(...end, angle))
          for (let a of [-1, 1]) {
            new V(-0.168, a * 0.76, 0).applyMatrix4(bowMat).toArray(coords, si)
            si += 3
            new V(-0.168, 0, 0)
              .applyMatrix4(bowMat)
              .lerp(
                new V(...bowHand).applyMatrix4(root),
                ease((t - endTick + pre * 0.62) / (pre * 0.16)) *
                  (1 - ease((t - endTick) / 1.12)) *
                  (1 - collapse),
              )
              .toArray(coords, si)
            si += 3
          }
        }
      }
    }
    for (let a of b.arrows) {
      if (t < a.start) continue
      let f = clamp((t - a.start) / (a.end - a.start), 0, 1),
        x = a.x - a.sx,
        z = a.z - a.sz,
        h = ground(a.sx, a.sz) + ((a.riding ?? b.units[a.id].k === 4) ? 2.18 : 1.44),
        dy = ground(a.x, a.z) + 1 - h,
        rise = (a.end - a.start) ** 2 * 0.01225
      if (b.units[a.id].secondary && (b.units[a.id].k === 2 || b.units[a.id].k === 4)) {
        const along = f + ((1 - f) * 0.72) / Math.max(0.8, Math.hypot(x, z))
        const actor = poses[a.id]
        const from =
          actor?.acting?.archery && t - a.start < 1
            ? new V(...actor.acting.right.p).applyMatrix4(actor.hands)
            : null
        const aim = new V(x, dy + rise * (1 - 2 * f), z).normalize()
        const center = new V(a.sx + x * along, h + dy * f + rise * f * (1 - f), a.sz + z * along)
        if (from) center.lerp(from.addScaledVector(aim, 0.689), 1 - ease(t - a.start))
        const travel = new M()
          .makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(new V(1, 0, 0), aim))
          .setPosition(center)
        part('looseArrow', nocked, travel, colors[0])
        continue
      }
      part(
        'arrow',
        (s) => {
          s.line(wood, 0.021, [-0.65, 0, 0], [0, 0, 0])
          s.line(light, 0.041, [-0.73, 0, 0], [-0.57, 0, 0])
        },
        local(
          a.sx + x * f,
          h + dy * f + rise * f * (1 - f),
          a.sz + z * f,
          Math.atan2(dy + rise * (1 - 2 * f), Math.hypot(x, z)),
          0,
          -Math.atan2(z, x),
        ).clone(),
        colors[0],
      )
    }
    stringGeo.setDrawRange(0, si / 3)
    stringGeo.attributes.position.needsUpdate = true
    for (const bucket of [parts,coarse]) for (const m of bucket.values()) {
      m.visible = m.count > 0
      if (!m.visible) continue
      m.instanceMatrix.needsUpdate = true
      m.instanceColor.needsUpdate = true
    }
    return detached
  }
}
