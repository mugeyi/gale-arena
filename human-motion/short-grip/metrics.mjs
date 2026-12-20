import * as T from 'three'
import assert from 'node:assert/strict'
const V = T.Vector3
const meshes = new WeakMap()
function triangleSets(mesh) {
  const { geometry: g, skeleton } = mesh
  if (meshes.has(g)) return meshes.get(g)
  const groups = skeleton.bones.map((b) =>
    /^(Hand|Thumb|Finger)/.test(b.name) ? 1 : /^(Wrist|Forearm|Radius)/.test(b.name) ? 2 : 0,
  )
  const points = new Map(),
    faces = []
  const point = (i) => {
    if (!points.has(i)) points.set(i, new V())
    return points.get(i)
  }
  for (let j = 0; j < g.index.count; j += 3) {
    const a = g.index.getX(j),
      b = g.index.getX(j + 1),
      c = g.index.getX(j + 2)
    const skin = g.attributes.skinIndex
    const group = groups[skin.getX(a)] || groups[skin.getX(b)] || groups[skin.getX(c)]
    if (group) faces.push([point(a), point(b), point(c), group])
  }
  const data = { points: [...points], faces }
  meshes.set(g, data)
  return data
}
function edge(a, b) {
  const x = b.x - a.x,
    z = b.z - a.z
  const t = Math.max(0, Math.min(1, -(a.x * x + a.z * z) / (x * x + z * z || 1)))
  return (a.x + t * x) ** 2 + (a.z + t * z) ** 2
}
function radius(a, b, c) {
  const u = a.x * b.z - b.x * a.z,
    w = b.x * c.z - c.x * b.z,
    y = c.x * a.z - a.x * c.z
  if ((u > 0 && w > 0 && y > 0) || (u < 0 && w < 0 && y < 0)) return 0
  return Math.min(edge(a, b), edge(b, c), edge(c, a))
}
// Project actual skinned triangles onto the plane normal to the shaft.
// Bound each face by the thickest section it can overlap (build-weapons.py, shaft).
function envelope(root, mat) {
  const min = [0, 1, 1]
  let margin = 1
  for (const name of ['Uniform', 'sallet1']) {
    const mesh = root.getObjectByName(name)
    if (!mesh.visible) continue
    const { points, faces } = triangleSets(mesh)
    const transform = mat.clone().invert().multiply(mesh.matrixWorld)
    for (const [i, p] of points) mesh.getVertexPosition(i, p).applyMatrix4(transform)
    for (const [a, b, c, key] of faces) {
      const r = radius(a, b, c)
      if (r < min[key]) min[key] = r
      const lo = Math.min(a.y, b.y, c.y),
        hi = Math.max(a.y, b.y, c.y)
      const bound =
        lo > 0.534 && hi < 1.675 ? 0.0241 : lo > -0.927 && hi < 2 ? 0.0292 : hi < 2 ? 0.0311 : 0.0491
      margin = Math.min(margin, Math.sqrt(r) - bound)
    }
  }
  return [...min.slice(1).map((x) => 1000 * Math.sqrt(x)), margin * 1000]
}
// Horizontal lower bound against a friendly torso, extended vertically.
// Shield rims, mounts and other weapons are not part of this measurement.
function clearance(b, u, t, rear, tip, tail) {
  let ahead = Infinity,
    behind = Infinity
  const f = Math.min(1, Math.max(0, t - b.tick + 1))
  for (const other of b.units) {
    if (other === u || other.team !== u.team || other.k > 2 || !other.hp) continue
    const centre = new V(other.px, 0, other.pz).lerp(new V(other.x, 0, other.z), f)
    const hand = rear.clone().sub(centre)
    ahead = Math.min(ahead, Math.sqrt(edge(hand, tip.clone().sub(centre))) - 0.235 - 0.0491)
    behind = Math.min(behind, Math.sqrt(edge(hand, tail.clone().sub(centre))) - 0.235 - 0.0311)
  }
  return [ahead, behind].map((x) => (Number.isFinite(x) ? 1000 * x : null))
}
export function measure(a, t, geometry, distant = false) {
  return readPose(a.frame(t, distant), t, geometry)
}
export function readPose({ root, p, point, u, b }, t, geometry) {
  assert(p.weapon?.kind === '长枪', 'missing pole at ' + t)
  const { mat, tip, base } = p.weapon
  const shaft = mat.clone().invert(),
    R = point('WeaponR'),
    L = point('WeaponL')
  const shift = R.clone().applyMatrix4(shaft)
  const f = L.clone().applyMatrix4(shaft)
  const axes = ['R', 'L'].map((side) => {
    const wrist = point('Wrist' + side),
      elbow = point('Forearm' + side)
    const h = point('Weapon' + side)
    const delta = h.sub(wrist)
    const rotation = new T.Quaternion().setFromRotationMatrix(root.getObjectByName('Hand' + side).matrixWorld)
    const bend = delta.length() > 0.001 ? (delta.angleTo(wrist.clone().sub(elbow)) * 180) / Math.PI : null
    return { elbow: elbow.toArray(), wrist: wrist.toArray(), bend, rotation: rotation.toArray() }
  })
  const bounds = geometry ? envelope(root, mat) : null
  const rear = shift.y,
    spacing = L.distanceTo(R)
  return {
    t,
    grip: u.stroke?.grip,
    rear,
    spacing,
    off: Math.max(Math.hypot(shift.x, shift.z), Math.hypot(f.x, f.z)) * 1000,
    length: tip.distanceTo(base),
    hands: [R.toArray(), L.toArray()],
    tip: tip.toArray(),
    tail: base.toArray(),
    axes,
    bounds,
    allies: clearance(b, u, t, R, tip, base),
  }
}
export function stats(rows, W) {
  const critical = rows.filter((r) => r.t >= W - 3 && r.t <= W)
  let turn = 0,
    angleTime = 0
  for (let k = 1; k < rows.length; k++)
    for (const i of [0, 1]) {
      const rot = (j) => new T.Quaternion().fromArray(rows[j].axes[i].rotation).normalize()
      const angle = (rot(k - 1).angleTo(rot(k)) * 180) / Math.PI
      if (angle > turn) {
        turn = angle
        angleTime = rows[k].t
      }
    }
  const bends = rows.flatMap((r) => r.axes.map((a) => a.bend)).filter(Number.isFinite)
  const minimum = (array) => (array.some(Number.isFinite) ? Math.min(...array.filter(Number.isFinite)) : null)
  return {
    grip: critical.at(-1).rear,
    maxShift: Math.max(...critical.map((r) => Math.abs(r.rear - critical[0].rear))),
    spacing: 1000 * Math.max(...critical.map((r) => Math.abs(r.spacing - 0.424))),
    off: Math.max(...rows.map((r) => r.off)),
    length: 1000 * Math.max(...rows.map((r) => Math.abs(r.length - 3.396))),
    turn,
    angleTime,
    bend: bends.length ? Math.max(...bends) : null,
    ahead: minimum(rows.map((r) => r.allies[0])),
    behind: minimum(rows.map((r) => r.allies[1])),
    margin: minimum(rows.map((r) => r.bounds?.[2])),
    glove: Math.min(...rows.filter((r) => r.bounds).map((r) => r.bounds[0])),
    arm: Math.min(...rows.filter((r) => r.bounds).map((r) => r.bounds[1])),
  }
}
