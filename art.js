import { weapon, weaponFinish } from './weapons.js'
import { fieldKit } from './armour.js'
import { poseQueue } from './pose-queue.js'
import { prepareCompany, companyPool } from './company.js'
import { swordRange } from './sword-shield.js'
import { horse, horsePart, bitPosition } from './warhorse.js'
import { prepareHorses, horsePool } from './horse-runtime.js'
import {strideAt} from './horse-clock.js'
import {marchAt,riderMotion} from './locomotion.js'
import { dress } from './soldier.js'
import { departure, releasedHorse, riderPhase, foldHoof, groundHands } from './dismount-motion.js'
import { propFloor, shieldFloor } from './prop-grounding.js'
import { poleRest, beltRest } from './riding-pose.js'
import { isMounted } from './cavalry.js'
import { bowPose, bladeAtRest, bowsAtRest, backShield, turnBow, settleDraw } from './bow-pose.js'
import { bowMesh, bendBow, tipOfBow, greatBlade, swordHanger, nocked } from './bow-mesh.js'
import { arrowLength, arrowRest, pushOff, releaseArrow } from './bow-release.js'
import { gesture, impacts, ease } from './motion.js'
import { shieldSurface, resolveOverlaps, bowGuards } from './pose-contact.js'
import { plantFeet, fitSupport } from './footwork.js'
import { currentGrip, rankAt, motionSample, renderFraction, riderAim, saddleYaw, followThrough, travelSpeed } from './view-motion.js'
import { contactPose, highGuard, actionFeedback } from './contact-pose.js'
import { upperBody, elbow as solveElbow } from './body-ik.js'
import { hoofPath, solveLeg, mountedPhase } from './stride.js'
import { rigPool, armJoint } from './rig.js'
import * as T from 'three'
import { ground, stats, clamp, hz, wrap } from './sim.js'
const V = T.Vector3,
  M = T.Matrix4
import {
  shieldFace,
  riderShield,
  cavalryBlade,
  cavalryBelt,
  saddleClip,
  strap,
  steel,
  dark,
  light,
  gold,
  cloth,
} from './vesture.js'
function arrowPath(b, a, t) {
  const dt = a.end - a.start
  const f = clamp((t - a.start) / dt, 0, 1)
  const x = a.x - a.sx, z = a.z - a.sz
  const h = ground(a.sx, a.sz) + ((a.riding ?? b.units[a.id].k === 4) ? 2.18 : 1.44)
  const dy = (a.flight?.end[1] ?? (ground(a.x, a.z) + 1)) - h
  const rise = dt ** 2 * 0.01225
  const aim = new V(x, dy + rise * (1 - 2 * f), z).normalize()
  return { f, x, z, h, dy, rise, aim, dt, range: Math.max(0.8, Math.hypot(x, z)) }
}
const mixSeat = (power, air) =>
  power * air.restore + clamp((air.gait?.speed ?? air.h.speed) / 2.6, 0, 1) * air.seat
// Match tessellation to the feature size. A 6 mm stud is only a few pixels
// wide up close, but there are hundreds per rig, also in the shadow pass.
const stud = new T.SphereGeometry(1, 6, 4),
  inset = new T.SphereGeometry(1, 7, 5),
  seam = new T.CylinderGeometry(1, 1, 1, 5),
  tuft = new T.ConeGeometry(1, 1, 5),
  sphere = new T.SphereGeometry(1, 9, 7),
  box = new T.BoxGeometry(),
  tube = new T.CylinderGeometry(1, 1, 1, 8),
  cone = new T.ConeGeometry(1, 1, 8)
let axis = new V(0, 1, 0)
export class Sculpt {
  constructor(character = false) {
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
      size <= 0.014 ? stud : size <= 0.04 ? inset : sphere,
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
      this.character && r < 0.011 ? (tip ? tuft : seam) : tip ? cone : tube,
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
    const cylinder = new T.CylinderGeometry(r * 0.967, r, 0.03, n)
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
    for (let i = 0; i <= 3 * n; i++) {
      let t = i / (3 * n),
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
function torso(s, k, detail = false, variant = k % 3) {
  const boss = k === 5,
    bow = k === 2 || k === 4
  dress(s, 'doublet', detail)
  dress(s, 'head' + variant, detail)
  fieldKit(s, k, detail)
  backKit(s, bow, boss, detail)
}
function backKit(s, bow, boss, detail) {
  if (bow) weapon(s, 'quiver', detail)
  if (boss) {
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
export function gear(s, k, f, detail = false) {
  // The combat lab and old replays identify these single-batch weapons by name.
  if (f === 1) {
    const name = ['arming', 'pike', null, 'lance', null, 'command'][k]
    const start = s.p.length
    if (name) weapon(s, name)
    // Seat the whole straight sword on the existing grip-to-tip axis.
    if (k === 0 || k === 5) {
      const reach = Math.hypot(.152, .933)
      for (const v of [s.p, s.n]) {
        for (let i = start; i < v.length; i += 3) {
          const x = v[i], y = v[i + 1]
          v[i] = (.933 * x + .152 * y) / reach
          v[i + 1] = (.933 * y - .152 * x) / reach
        }
      }
    }
  } else if (k === 0) shieldFace(s, detail)
  else if (k === 3) riderShield(s, detail)
  else if (k === 2 || k === 4) bowMesh(s, k, detail)
}
const identity = new M()
let temp = new T.Object3D()
function local(x, y, z, a = 0, rx = 0, ry = 0) {
  temp.position.set(x, y, z)
  temp.rotation.set(rx, ry, a, 'YZX')
  temp.updateMatrix()
  return temp.matrix
}
// Browser battles load the animated asset before presenting the first frame.
// Node callers can inject it or exercise the archived V2 geometry probes.
const horseAsset = typeof window === 'undefined' ? null : await prepareHorses()
const companyAsset = typeof window === 'undefined' ? null : await prepareCompany()
export function soldiers(scene, horseSource = horseAsset, people=companyAsset, stream) {
  const sampler = stream && poseQueue()
  const company = people && companyPool(scene, people, true)
  const mounts = horseSource && horsePool(scene, horseSource, ground)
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
  const depth = new T.MeshDepthMaterial({ colorWrite: false })
  depth.onBeforeCompile = fadeProgram
  mat.onBeforeCompile = (shader) => {
    fadeProgram(shader)
    shader.uniforms.time = time
    shader.vertexShader =
      'varying float metal, skinMask; varying vec3 surface; uniform float time;\n' +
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
      'varying float metal, skinMask; varying vec3 surface;\n' +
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
  diffuseColor.rgb*=mix(.91+.18*grain+.076*mottling+.11*weave*(1.-metal)*detail,.99+.02*grain,skinMask);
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
      `skinMask=step(color.g,-1.); metal=step(1.5,color.b); vColor = vec4(color.r>1.5 ? instanceColor : color-vec3(0.,2.*(step(1.5,color.g)-skinMask),metal*2.),1.0);`,
    )
  }
  const fittings = weaponFinish(mat)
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
              if (mount) horse(model, k, true)
              else torso(model, k, true, 0)
              return model.build()
            },
            colors[team],
          ),
        )
      }
  function detailRig(u, isHorse, col, matrix, t, phase, power, hit, twist, chest, motion) {
    return rigs.pose(
      u,
      isHorse,
      () => {
        let model = new Sculpt(true)
        if (isHorse) horse(model, u.k, true)
        else torso(model, u.k, true, u.id % 3)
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
  const partMatrix = new M()
  function part(name, build, base, col, x = 0, y = 0, z = 0, a = 0, rx = 0, ry = 0) {
    let mesh = parts.get(name)
    if (!mesh) {
      let s = new Sculpt(true)
      build(s)
      if (!s.p.length) return
      mesh = new T.InstancedMesh(s.build(), s.weapon ? fittings : mat, 400)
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
      parts.set(name, mesh)
    }
    const dissolve = mesh.geometry.attributes.exitFade
    if (dissolve.array[mesh.count] !== fading) {
      dissolve.array[mesh.count] = fading
      dissolve.needsUpdate = true
    }
    // setMatrixAt copies the elements. Hand-held props already have a full transform.
    const matrix = x || y || z || a || rx || ry
      ? partMatrix.multiplyMatrices(base, local(x, y, z, a, rx, ry))
      : base
    mesh.setMatrixAt(mesh.count, matrix)
    const c = mesh.instanceColor?.array, i = mesh.count * 3
    if (!c || c[i] !== Math.fround(col.r) || c[i+1] !== Math.fround(col.g) || c[i+2] !== Math.fround(col.b)) {
      mesh.setColorAt(mesh.count, col)
      mesh.userData.colorsChanged = true
    }
    mesh.count++
  }
  // The instance buffer copies each segment before the next one is built.
  const linkMatrix = new M(), linkRotation = new T.Quaternion()
  const linkAxis = new V(0, 1, 0), linkDelta = new V(), linkScale = new V()
  const strapTop = new V(), strapBuckle = new V(), reinLoose = new V(), reinWithers = new V()
  function reinLink(a, b, col, stirrup = false) {
    const d = linkDelta.subVectors(b, a)
    const len = d.length()
    const matrix = linkMatrix.compose(
      a,
      linkRotation.setFromUnitVectors(linkAxis, d.normalize()),
      linkScale.set(1, len, 1),
    )
    part(
      stirrup ? 'stirrupLeather' : 'bridleLines',
      (s) => s.line(strap, stirrup ? 0.017 : 0.01, [0, 0, 0], [0, 1, 0]),
      matrix,
      col,
    )
  }
  function stirrup(base, shoe, side, bob, col) {
    part('stirrup', (s) => horsePart(s, 'stirrup', 3), shoe, col)
    const top = strapTop.set(-0.105, 1.55 + 0.034 * bob, 0.295 * side).applyMatrix4(base)
    const buckle = strapBuckle.set(0.097, 0.09, 0).applyMatrix4(shoe)
    reinLink(top, buckle, col, true)
  }
  function reins(rig, base, hands, acting, col, bob) {
    const wrist =
      acting?.left && hands
        ? new V(...acting.left.p).add(new V(-0.015, -0.037, 0)).applyMatrix4(hands)
        : new V(0.08, 1.692 + 0.034 * bob, 0).applyMatrix4(base)
    for (const f of [-1, 1]) {
      const head = rig.bit ? rig.bit(f) : bitPosition(rig, f)
      const loose = reinLoose.set(0.73, 1.717 + 0.012 * bob, 0.264 * f).applyMatrix4(base)
      const withers = reinWithers.set(0.341, 1.724 + 0.022 * bob, f * 0.151).applyMatrix4(base)
      reinLink(head, loose, col)
      reinLink(loose, withers, col)
      reinLink(withers, wrist, col)
    }
  }
  // The detached horse and its former rider never share a body transform.
  // Both mounted and unmounted horses use this same articulated leg chain.
  function drawHorse(state, col, t, usingGait, detached = false) {
    const { u, k, base, near, bob, power, phase, hit, fall, gallop, velocity, acting } = state
    if (mounts) {
      const actor = state.actor ?? mounts.pose(u, base, velocity, state.metres, t/hz, fall, state.alpha,near)
      if (detached && !actor.mesh.material.transparent) stream?.submit(actor.mesh.skeleton)
      if (detached && state.carryLance) {
        const saddle = actor.seat.clone().multiply(local(0, 0.812, 0))
        const slot = poleRest(u, null)
        part('gear31', s => gear(s, 3, 1), saddle, col, ...slot.p, ...slot.r)
        part('carrier3', saddleClip, saddle, col, ...slot.p, ...slot.r)
      }
      reins(actor, actor.seat, state.hands, acting, col, 0)
      if(detached) for(const side of [-1,1]){
        const loose=actor.seat.clone().multiply(local(-.11,1.01,side*.432))
        stirrup(actor.seat,loose,side,0,col)
      }
      return
    }
    if (near) {
      const rig = detailRig(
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
      reins(rig, base, state.hands, acting, col, bob)
      if (detached) {
        for (const side of [-1, 1]) {
          const loose = base.clone().multiply(local(-0.11, 1.01 + 0.034 * bob, side * 0.432))
          stirrup(base, loose, side, bob, col)
        }
      }
    } else part('horse' + k, (s) => horse(s, k), base, col, 0, 0.034 * bob)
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
          (end === 1 ? 'hthigh' : 'hind') + k,
          (s) => horsePart(s, end === 1 ? 'fore' : 'hind', k),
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
        const hoof = base.clone().multiply(local(left + path.x, height + 0.135, lateral, -path.lift * 0.92))
        part('hoof', (s) => horsePart(s, 'hoof', 3), hoof, col)
        part('shin' + k, (s) => horsePart(s, 'cannon', k), foot, col)
      }
  }
  let colors = [new T.Color(0x8f3030), new T.Color(0x294e78)]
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
    mounts?.begin()
    company?.begin()
    stream?.begin()
    if (high && pending.length) pending.shift()()
    time.value = t
    for (let m of parts.values()) m.count = 0
    const recent = impacts(b, t, settle),
      blocks = actionFeedback(b.events, t)
    let si = 0
    const poses = [],
      detached = [],
      guards = [],
      shields = [[], []]
    const queue = sampler?.begin() ? sampler : null
    const pendingPoses = []
    // Prepare gait jobs before the main loop needs saddles and rein anchors.
    // Keep the exact visibility gate: activating a hidden gait changes mix order.
    function movement(u) {
      const air = departure(b, u, t, settle)
      const m = isMounted(u) || !!(air && t < air.h.exit),
        f = renderFraction(u, b, t)
      const x = T.MathUtils.lerp(u.px ?? u.x, u.x, f),
        z = T.MathUtils.lerp(u.pz ?? u.z, u.z, f)
      const fall = u.dead && !air ? clamp((t + settle - u.dead) / 14, 0, 1) : 0
      const motion = motionSample(b, u, f)
      const metres =
        u.path - (1 - f) * (air && m ? Math.hypot(u.x - u.px, u.z - u.pz) : Math.hypot(u.vx, u.vz) / hz)
      const gaitTime = Math.max(0, Math.min(u.dead || Infinity, b.tick - 1 + f)) / hz
      const cycle = m && mounts ? strideAt(u,b.tick,f) : undefined
      const elevation = ground(x, z)
      bounds.center.set(x, elevation + 1.45, z)
      const showMount = mounts && m && (!sun || !outsideCamera(bounds.center, 4.5, sun))
      if (queue && showMount) mounts.queue(queue, u, motion.velocity, metres, gaitTime, fall, cycle)
      return { air, m, f, x, z, fall, motion, metres, gaitTime, cycle, elevation, showMount }
    }
    const rides = []
    if (queue && mounts) {
      for (const u of b.units) {
        if (u.k >= 3 && !(u.dead && t - u.dead > 125)) rides[u.id] = movement(u)
      }
      queue.flush()
    }
    for (let i = 0; i < b.units.length; i++) {
      const u = b.units[i]
      if (u.dead && t - u.dead > 125) continue
      const { air, m, f, x, z, fall, motion, metres, gaitTime, cycle, elevation, showMount } = rides[u.id] ?? movement(u)
      const k = u.k, bow = k === 2 || k === 4, col = colors[u.team]
      const collapse = ease(fall),
        fold = Math.sin(collapse * Math.PI)
      const impact = recent.get(u.id)
      const guard = impact?.guard ?? 0
      const { velocity, bend, braced, cancel, gap, stop, start, mountAhead } = motion
      const lost = air?.h.gesture
      const withheld = cancel && cancel.end===cancel.tick+1 && u.field?.mode==='shoot' && u.field.end===cancel.end
      const interrupt = (cancel?.hurt || withheld) && !air && !u.dead
        ? { tick: Math.min(t, cancel.tick), keep: 1 - ease(cancel.age / (k === 2 || (k === 4 && !m) ? 4 : 3.5)) }
        : null
      const cancelWeight = air ? 1 - ease(air.age / 6) : interrupt?.keep ?? (cancel ? 1 - ease(cancel.age / 4) : 1)
      const pre = lost?.pre || (cancel?.pre ?? u.pre ?? stats[k][5]),
        endTick =
          lost?.animEnd ?? cancel?.end ?? u.animEnd ?? -100
      const gestureTime = air
        ? Math.min(t, air.h.exit)
        : cancel
          ? interrupt?.tick ?? cancel.tick
          : u.dead
            ? Math.min(t, u.dead)
            : t
      const letDown = interrupt && (k === 2||withheld||k===4&&!m) && u.kit === 0 && t >= cancel.tick && gestureTime - endTick >= -pre * 0.4
        ? { rest: tipOfBow(k)[0], relax: ease(cancel.age / 2), lower: ease((cancel.age - 2) / 2) }
        : null
      const keys = gesture(
        k,
        u.id,
        endTick,
        pre,
        gestureTime,
        (1 - collapse) * cancelWeight,
      )
      const breath = Math.sin((u.dead ? u.dead : t) * 0.125 + u.id)
      let power = clamp(velocity / 2.6, 0, 1) * (1 - fall)
      if (air && !m) power = mixSeat(power, air)
      const riding = m
      let phase = (riding ? mountedPhase(metres, gaitTime) : metres * (m ? 1.94 : 3.9)) + u.id * 2.31
      const freedom = ease((gap-4.5)/2)
      const march = freedom && !m && !air && !u.dead ? marchAt(u,b.tick,f) : null
      if(cycle!==undefined)phase=(cycle+u.id*.3677)*Math.PI*2
      if (march) {
        march.approachPhase = phase
        phase += wrap(march.phase-phase)*freedom
      }
      if (air && !m) phase = riderPhase(air, phase, u.id)
      let hit = impact?.weight ?? 0,
        bob =
          power *
          (m || air?.seat ? 0.64 * Math.sin(phase * 2 - 0.32) + 0.36 * Math.sin(phase) : -Math.cos(phase * 2))
      let yaw = u.a + wrap((u.pa ?? u.a) - u.a) * (1 - f)
      yaw = followThrough(u, t, endTick, yaw)
      let base = local(
        x,
        elevation + (m ? 0.35 : 0.17) * fall - Math.max(0, t - (u.dead || Infinity) - 90) * 0.021,
        z,
        0,
        ease((fall - 0.14) / 0.86) * (u.idx % 2 ? 1.56 : -1.56),
        -yaw + (u.team ? Math.PI : 0),
      ).clone()
      bounds.center.set(x, elevation + 1.45, z)
      let near =
        high &&
        Math.hypot(camera.position.x - x, camera.position.z - z, camera.position.y - elevation - 1.5) <
          13 &&
        visible.intersectsSphere(bounds)
      const seatWeight = m ? 1 : (air?.seat ?? 0)
      const ridingSpeed = m ? velocity : (air?.gait?.speed ?? 0)
      const bendRate = m ? bend : (air?.gait?.bend ?? 0)
      const gallop = seatWeight * T.MathUtils.smoothstep(ridingSpeed, 2.6, 6.2) * (1 - fall)
      const bank = seatWeight * clamp(bendRate * ridingSpeed * 0.46, -0.19, 0.19) * (1 - fall)
      const armedBow = bow && u.secondary
      const fighting = k === 1 || k === 3 || k === 0 || armedBow
      const gestureActor = air
        ? {
            ...u,
            level: lost.level * air.seat,
            prevLevel: lost.prevLevel * air.seat,
            buckler: k === 3 || lost.buckler,
            charge: lost.charge,
          }
        : u
      const acting = fighting
        ? (armedBow ? bowPose : contactPose)(gestureActor, keys, {
            air,
            pre,
            cancelled: air ? air.age > 0 : !!cancel,
            cancelWeight,
            gap,
            t,
            f,
            bend,
            phase,
            power,
            gallop,
            braced,
            breath,
            age: (k === 0 || air || interrupt || (armedBow && cancel) ? gestureTime : t) - endTick,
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
          local(0, 0, 0, seatWeight * pitch * (1 - fall) + (mounts ? 0 : 0.032 * gallop * Math.sin(phase)), bank * 0.52),
        )
      }
      const actor = showMount
        ? mounts.pose(u,base,velocity,metres,gaitTime,fall,1,near,cycle) : null
      const rider = actor && !fall ? riderMotion(actor,velocity,bend) : null
      const travel = march ? freedom*(1-ease((draw-.04)/.47)) : 0
      if (march) { march.blend=travel; march.freedom=freedom }
      const pelvis = (actor?.seat ?? base)
        .clone()
        .multiply(
          local(
            shift * (1 - (air?.weight ?? 0)) + (air?.tx ?? 0) - (m ? 0.36 : 0.14) * collapse - 0.045 * hit + (rider ? .59*rider.drive-.018 : 0),
            (air?.y ?? (m ? 1.642 : 0.884)) +
              (actor ? (rider?.rise??0) : (march?.drop??0)*travel + bob * (0.036 + 0.025 * seatWeight)*(1-travel)) +
              breath * 0.007 +
              sink * (1 - (air?.weight ?? 0)) -
              fold * (m ? 0.08 : 0.25) -
              (m ? 0.32 : 0.13) * collapse +
              (actor ? 0 : 0.032 * seatWeight * power * Math.sin(phase * 2 - 1.2)),
            (acting?.sway ?? 0) + (air?.tz ?? 0) + (march?.sway??0)*travel,
            air && !m ? air.bend : 0,
            air?.roll ?? 0,
            (march?.yaw??0)*travel,
          ),
        )
      const frame = local(
        0,
        0,
        0,
        lean + hit * 0.23 - 0.52 * fold - power * 0.091*(1-travel) - gallop * .135 +
        (march?.lean??0)*travel + (rider ? -1.48*rider.tilt-.35*rider.rise : -.036*gallop*Math.sin(phase-.45)),
        roll +
          hit * (impact?.lateral ?? 0) * 0.24 +
          bank * 0.48 +
          (march?.bank??0)*travel + (rider?.bank??0) +
          (m ? 0.12 * collapse * (u.idx % 2 ? 1 : -1) : 0),
        acting?.hipYaw ?? 0,
      ).clone()
      if (march && travel) fitSupport(pelvis,frame,march)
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
        turn + 0.12 * hit * (impact?.lateral ?? 0) + 0.106 * Math.sin(phase) * power + 0.025 * breath - 1.56*(march?.yaw??0)*travel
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
            k === 4 && u.look !== undefined ? u.look + wrap((u.oldLook ?? u.look) - u.look) * (1 - f) : yaw
          settleDraw(acting, root, look, u.sign)
        }
      }
      const foe = b.units[u.aim]
      const tight = foe ? ease((1.7 - Math.hypot(foe.x - x, foe.z - z)) / 0.88) : 0
      const slashWeight = ease(draw) * tight
      const bowHand = [0.371 + hx, 0.116 + hy, 0.167 + hzGrip]

      const state = {
        elevation,
        joint: b,
        rank: rankAt(b, u, f),
        grip: k === 1 && company ? currentGrip(b, u) : null,
        mountAhead,
        lanceShield: k === 3 && (foe?.k === 0 || !!foe?.buckler),
        gap,
        sword: k === 0 && company ? swordRange(b, u, x, z, f, t, gap) : null,
        travelSpeed: travelSpeed(u, b.tick, f),
        transfer: b.tick === 0 && actor ? b.transfer : null,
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
        guardTick: impact?.guardTick,
        hitTick: impact?.hitTick,
        interrupt,
        letDown,
        pre,
        endTick,
        breath,
        power,
        phase,
        hit,
        bob,
        base,
        actor, metres, march, rider,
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
      if (
        company &&
        armedBow &&
        t >= endTick &&
        t < endTick + (k === 2 ? 2 : 1) &&
        acting.primaryGrip &&
        !acting.passing
      ) {
        const arrow = b.arrows.find((a) => a.id === u.id && a.start === endTick)
        if (arrow) state.launch = { arrow, path: arrowPath(b, arrow, t), brace: tipOfBow(k)[0] }
      }
      // Reuse the same shadow-aware test for this actor's equipment pass.
      state.outside = !!sun && outsideCamera(bounds.center, m ? 4.5 : pole ? 3.8 : 2.9, sun)
      if (company && !state.outside && (!air || (company.cavalry && air.down && u.dead === air.h.exit && (k === 3 || k === 4))))
        state.human = company.pose(state, t, queue)
      // Only publish the horse after the rider has finished turning its neck.
      if (typeof state.human === 'function') pendingPoses.push(state)
      else if (actor) stream?.submit(actor.mesh.skeleton)
      poses[u.id] = state
      if ((k === 0 || u.buckler) && fall < 0.72) guards.push(state)
    }
    queue?.flush()
    for (const state of pendingPoses) {
      state.human = state.human()
      if (state.actor) stream?.submit(state.actor.mesh.skeleton)
    }
    bowGuards(poses, t)
    for (const s of guards) shields[1 - s.u.team].push(shieldSurface(s))
    for (let unit of b.units) {
      const state = poses[unit.id]
      // A stowed lance stays on the loose horse when its rider dies with a sword drawn.
      const paired = b.mounts?.[unit.mount]
      const carryLance = mounts && paired?.loose && state?.human?.state.drop &&
        state.k === 3 && unit.secondary && !state.acting.primaryGrip
      if (paired?.exit && t >= paired.exit) {
        const mount = releasedHorse(b, unit, paired, t, settle)
        if (mount) {
          bounds.center.set(mount.x, ground(mount.x, mount.z) + 1, mount.z)
          if (!sun || !outsideCamera(bounds.center, 4.5, sun)) {
            mount.carryLance = carryLance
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
      if (state.outside) continue
      if (acting && fall < 0.7 && (!acting.archery || acting.contactBlend))
        resolveOverlaps(state, shields[u.team], poses[u.aim], t)
      const human = state.human
      human?.contact?.(shields[u.team])
      if (human) company.finishActor(u.id, stream)
      if (m) {
        if (recent.get(u.id)?.mount) state.hit = Math.max(state.hit, recent.get(u.id).mount)
        drawHorse(state, col, t, true)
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
        if (u.secondary) {
          const saddleRest = restSlot(poleRest(u, air), 'pole')
          const belt = restSlot(beltRest, 'blade')
          const haft = acting.primaryGrip && !state.transfer ? acting.right : saddleRest
          const blade = acting.swordPose ? acting.right : belt
          if (human?.longarm) part('gear31', (s) => gear(s, 3, 1), human.longarm, col)
          else if (!carryLance) part('gear31', (s) => gear(s, 3, 1), hands, col, ...haft.p, ...haft.r)
          if (human?.sidearm) part('sabre3', cavalryBlade, human.right, col)
          else part('sabre3', cavalryBlade, hands, col, ...blade.p, ...blade.r)
          part('sheath3', cavalryBelt, hands, col, ...belt.p, ...belt.r)
          if (!carryLance) part('carrier3', saddleClip, hands, col, ...saddleRest.p, ...saddleRest.r)
        }
      }
      if (acting?.archery) {
        const bowSlot = acting.primaryGrip && !state.transfer ? acting.left : restSlot(bowsAtRest(k), 'bow')
        const loop = human && k===2 ? {p:[.018,.06,.261],r:[2.04,.04,0]} : restSlot(bladeAtRest(k), 'blade', seat)
        const bladeSlot = acting.swordPose ? acting.right : loop
        const place = (name, make, space, slot) => human?.sidearm && (name === 'sabre3' || name.startsWith('great')) ? part(name, make, human.right, col) : part(name, make, space, col, ...slot.p, ...slot.r)
        const quality = near ? 'fine' : ''
        if(!human)place('arc' + k + quality, (s) => bowMesh(s, k, near), hands, bowSlot)
        place(
          k === 2 ? 'great' + quality : 'sabre3',
          k === 2 ? (s) => greatBlade(s, near) : cavalryBlade,
          acting.swordPose ? hands : human?.body ?? seat,
          bladeSlot,
        )
        place('bladeLoop' + k, (s) => swordHanger(s, k), human?.body ?? seat, loop)
        if (k === 4) {
          place(
            'round4' + quality,
            (s) => riderShield(s, near),
            // Carry the stowed shield with the turning rider. A shield
            // fixed to the saddle crosses the shaft during a rear shot.
            acting.shieldGrip || (human && m && !groundedKit) ? hands : seat,
            acting.shieldGrip ? acting.left : groundedKit ? shieldFloor(seat, backShield) : backShield,
          )
        }
        const rack = state.human && k === 2 && !acting.primaryGrip
          ? state.human.back.clone().multiply(local(.067,-.29,0)) : hands
        const bowFrame = rack.clone().multiply(local(...bowSlot.p, ...bowSlot.r))
        let [bx, by] = tipOfBow(k)
        const pullTo = new V(...acting.right.p).applyMatrix4(hands)
        const path = state.bowAxis && state.launch?.path
        const shot =
          path &&
          pushOff(
            t - endTick,
            bowFrame,
            state.bowAxis,
            bx,
            path.aim,
            (path.range - 0.72) / path.dt,
            state.guided,
          )
        state.launchPath = path
        if (shot) shot.guided = state.guided?.tip
        state.shot = shot
        // A weapon switch can start while the fingers are still easing
        // the string forward. Keep the held arrow with the drawing hand.
        const { letDown } = state
        const holding = acting.primaryGrip && (!acting.passing || state.interrupt?.keep > 0)
        const taut =
          shot ? shot.tension : letDown ? 1 - letDown.relax : holding
            ? ease((acting.age + pre * 0.66) / (pre * 0.16)) *
              (1 - ease(acting.age / 1.12)) *
              (1 - collapse) *
              acting.release
            : 0
        if(human){
          // Preserve the handle and concentrate curvature towards the tips.
          const spring = acting.age>0 && acting.age<3 ? -.08*Math.sin(acting.age*Math.PI)*(1-acting.age/3) : 0
          const level=Math.round(20*(taut*ease((acting.age+pre*.55)/(pre*.45))+spring))
          const flex=level/20
          const length=by
          part('arc'+k+quality+'-'+level,s=>{
            bowMesh(s,k,near)
            bendBow(s, length, flex)
          },bowFrame,col)
          bx-=.143*flex
          by-=.078*flex
        }
        const middle = new V(bx, 0, 0).applyMatrix4(bowFrame)
        if (shot) middle.lerp(shot.string, 1 - shot.free)
        else if (letDown && human) middle.lerp(pullTo, 1 - ease(letDown.lower / .18))
        else middle.lerp(pullTo, taut)
        for (const edge of [-1, 1]) {
          new V(bx, edge * by, 0).applyMatrix4(bowFrame).toArray(coords, si)
          middle.toArray(coords, si + 3)
          si += 6
        }
        const fetchArrow = human?.state.bow && holding && (acting.age < 0||state.letDown) &&
          (letDown ? letDown.lower < .96 : human.state.attack > .15 && human.state.p >= .14)
        if (fetchArrow && (letDown || taut <= .62)) {
          const aim = arrowRest().applyMatrix4(bowFrame).sub(pullTo).normalize()
          const hand = pullTo.clone()
          if (letDown) {
            const down = new V(.24,-1,.21).transformDirection(state.base)
            const turn = new T.Quaternion().setFromUnitVectors(aim, down)
            aim.applyQuaternion(new T.Quaternion().slerp(turn, letDown.lower))
          } else {
            const shaft = new V(.09,-1,-.39).transformDirection(human.back)
            const lift = ease((human.state.p-.14)/.155)
            hand.lerp(middle,ease(taut/.62))
            aim.copy(shaft.lerp(aim,lift).normalize())
          }
          const q = new T.Quaternion().setFromUnitVectors(new V(1,0,0),aim)
          const mat = new M().makeRotationFromQuaternion(q)
          mat.setPosition(hand.addScaledVector(new V(1,0,0).applyQuaternion(q),arrowLength))
          part('looseArrow', nocked, mat, col)
        } else if ((acting.loaded || fetchArrow) && taut > 0.62) {
          const mid = (human ? arrowRest() : new V(0, 0.017, -0.025)).applyMatrix4(bowFrame)
          const toward = mid.sub(middle).normalize()
          const q = new T.Quaternion().setFromUnitVectors(new V(1, 0, 0), toward)
          const mat = new M()
            .makeRotationFromQuaternion(q)
            .setPosition(middle.clone().addScaledVector(toward, arrowLength))
          part('looseArrow', nocked, mat, col)
        }
      }
      // Optional spectator cue follows the same animated torso, including a fall.
      if (pin?.id === u.id && u.hp) {
        pin.point.set(0, 0.98, 0).applyMatrix4(root)
        pin.drawn = true
      }
      if(human){
        if (bow || k === 5)
          part('backKit' + k + (near && bow ? 'fine' : ''), s => backKit(s, bow, k === 5, near),
            human.back.clone().multiply(local(0, -.29, 0)), col)
        if (near && k === 0)
          part('armingCase', s => weapon(s, 'armingCase'), human.body, col, .077, .151, -.252, 2.26)
        if (near && !m && !air)
          part('beltPurse', s => weapon(s, 'purse'), human.body, col, -.086, .005, -.224, 0, 0, 1.91)
        if(m&&state.actor)for(const [side,shoe] of human.shoes)stirrup(state.actor.seat,shoe,side,0,col)
        if(!acting?.archery){
          if(!bow&&!(k===3&&u.secondary))part('gear'+k+'1',s=>gear(s,k,1),human.longarm ?? human.shaft ?? human.right,col)
          if(k===0||u.buckler)part('gear'+k+'-1'+(near?'fine':''),s=>gear(s,k,-1,near),human.buckler??human.left,col)
          if(bow){
            part('gear'+k+'-1',s=>gear(s,k,-1),human.left,col)
            const [tipX, tipY] = tipOfBow(k)
            const center=new V(tipX,0,0).applyMatrix4(human.left).lerp(new V().setFromMatrixPosition(human.right),ease(draw))
            for(const sign of [-1,1]){
              new V(tipX,tipY*sign,0).applyMatrix4(human.left).toArray(coords,si)
              center.toArray(coords,si+3);si+=6
            }
          }
        }
        continue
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
        // One ordered instance batch per joint keeps motion probes and mixed-distance ranks aligned.
        part('leg', (s) => dress(s, 'thigh', true), leg, col)
        part('boot', (s) => dress(s, 'shin', true), boot, col)
        part('shoe', (s) => dress(s, 'shoe', true), grounded.shoe, col)
        if (m && (near || state.actor)) stirrup(state.actor?.seat ?? base, grounded.shoe, side, state.actor ? 0 : bob, col)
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
          ;[ax, ay, az] = sw ? bowHand : [0.391 + 0.188 * draw, 0.116 + draw * 0.452, -0.237 + 0.171 * draw]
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
          part('arm' + i, (s) => dress(s, i ? 'lower' : 'upper', true), joint, col)
        }
        const orientation = anchor?.r ?? [0, 0, 0]
        if (near)
          part(
            'fingers' + side,
            (s) => dress(s, side === 1 ? 'right' : 'left', true),
            hands,
            col,
            ...end,
            ...orientation,
          )
        else
          part('hand', (s) => s.oval(strap, 0, 0, 0, 0.079, 0.078, 0.065), hands, col, ...end, ...orientation)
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
          const [tipX, tipY] = tipOfBow(k)
          let bowMat = root.clone().multiply(local(...end, angle))
          for (let a of [-1, 1]) {
            new V(tipX, a * tipY, 0).applyMatrix4(bowMat).toArray(coords, si)
            si += 3
            new V(tipX, 0, 0)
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
      const actor = poses[a.id]
      const path = actor?.endTick === a.start && actor.launchPath
      const { f, x, z, h, dy, rise, aim, dt, range } = path || arrowPath(b, a, t)
      if (b.units[a.id].secondary && (b.units[a.id].k === 2 || b.units[a.id].k === 4)) {
        const along = f + ((1 - f) * 0.72) / range
        const center = new V(a.sx + x * along, h + dy * f + rise * f * (1 - f), a.sz + z * along)
        if (actor?.acting?.archery && t - a.start < 1) {
          if (path) {
            const flat = 1 - 0.72 / range
            const velocity = new V(x * flat, dy + rise * (1 - f - 1 / dt), z * flat).divideScalar(dt)
            releaseArrow(actor.shot, t - a.start, center, aim, velocity)
          } else {
            const from = new V(...actor.acting.right.p).applyMatrix4(actor.hands)
            center.lerp(from.addScaledVector(aim, arrowLength), 1 - ease(t - a.start))
          }
        }
        const travel = new M()
          .makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(new V(1, 0, 0), aim))
          .setPosition(center)
        part('looseArrow', nocked, travel, colors[0])
        continue
      }
      part(
        'arrow',
        nocked,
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
    stream?.flush()
    stringGeo.setDrawRange(0, si / 3)
    stringGeo.attributes.position.needsUpdate = true
    for (let m of parts.values()) {
      if (!m.count) continue
      m.instanceMatrix.clearUpdateRanges()
      m.instanceMatrix.addUpdateRange(0, m.count * 16)
      m.instanceMatrix.needsUpdate = true
      if (m.userData.colorsChanged) {
        m.instanceColor.clearUpdateRanges()
        m.instanceColor.addUpdateRange(0, m.count * 3)
        m.instanceColor.needsUpdate = true
        m.userData.colorsChanged = false
      }
    }
    return detached
  }
}
