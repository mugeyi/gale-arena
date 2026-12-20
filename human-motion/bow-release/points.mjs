import { Matrix4, Vector3 as V } from 'three'

// Read both ends of the two drawn lines, not the animation's requested
// hand position. Several bows and arrows may share one instanced mesh.
export function points({ group, p, unit, b }, t) {
  const at = (m, x = 0, y = 0, z = 0) => new V(x, y, z).applyMatrix4(m)
  let frame,
    level,
    best = 0.001
  for (const o of group.children) {
    if (!o.name.startsWith('arc' + unit.k)) continue
    for (let i = 0; i < o.count; i++) {
      const m = new Matrix4()
      o.getMatrixAt(i, m)
      const gap = at(m).distanceTo(p.left)
      if (gap < best) {
        best = gap
        frame = m
        level = Number(o.name.match(/-(-?\d+)$/)?.[1] ?? 0)
      }
    }
  }
  if (!frame) return null
  const short = unit.k === 4
  const x = (short ? -0.135 : -0.168) - (0.143 * level) / 20
  const y = (short ? 0.616 : 0.76) - (0.078 * level) / 20
  const g = group.children.find((o) => o.isLineSegments).geometry
  const vertex = (i) => new V().fromBufferAttribute(g.attributes.position, i)
  let string, ends
  for (let i = 0; i < g.drawRange.count; i += 4) {
    if (vertex(i).distanceTo(at(frame, x, -y)) > 0.001 || vertex(i + 2).distanceTo(at(frame, x, y)) > 0.001)
      continue
    string = vertex(i + 1)
    if (string.distanceTo(vertex(i + 3)) > 1e-5) throw Error('split string')
    ends = [vertex(i), vertex(i + 2)]
    break
  }
  if (!string) throw Error('missing string')
  const handle = at(frame)
  const loose = group.getObjectByName('looseArrow')
  const flying = p.weapon?.kind === '飞箭'
  const count = b.arrows.filter((a) => t >= a.start && t < a.end).length
  let held = null,
    dist = 0.4,
    nearby = 0
  for (let i = 0; i < (loose?.count ?? 0) - count; i++) {
    const m = new Matrix4()
    loose.getMatrixAt(i, m)
    const d = at(m, -0.689).distanceTo(string)
    if (d < 0.005) nearby++
    if (d < dist) {
      dist = d
      held = m
    }
  }
  const arrow = flying ? p.weapon.mat : held
  const common = { string, handle, ends, level, flying, nearby, hand: p.hand }
  if (!arrow) return common
  const tip = at(arrow),
    tail = at(arrow, -0.689)
  const axis = tip.clone().sub(tail).normalize()
  const brace = handle.clone().sub(tail)
  return {
    ...common,
    tip,
    tail,
    axis,
    overhang: tip.clone().sub(handle).dot(axis),
    clearance: brace.cross(axis).length(),
    lag: string.clone().sub(tail).dot(axis),
    gap: string.distanceTo(tail),
  }
}
