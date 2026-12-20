import { sub, dot, unit, cross, mix, len, quant, add } from './geometry.js'
const q = (x) => quant(x, 1000)
// Geometric labels, not damage. "Positive" uses the +X bevel of the
// assembled weapon. It does not infer finger placement or handedness.
export function classify(axis, edge, velocity, normal, fraction) {
  const along = unit(axis)
  const side = unit(cross(edge, along))
  const across = unit(cross(along, side))
  const axial = dot(velocity, along),
    e = dot(velocity, across),
    flat = dot(velocity, side)
  const speed = len(velocity),
    lateral = Math.hypot(e, flat)
  const incoming = dot(normal, velocity)
  const edgeRatio = Math.abs(e) / (lateral || 1),
    tipRatio = axial / (speed || 1)
  // Inclination of the transverse sweep, in the horizontal/vertical frame.
  const swing = add(velocity, along, -axial)
  const angle = (Math.atan2(Math.abs(swing[1]), Math.hypot(swing[0], swing[2])) * 180) / Math.PI
  const form =
    angle < 22.5
      ? '横斩'
      : angle < 67.5
        ? swing[1] < 0
          ? '斜下斩'
          : '斜上斩'
        : swing[1] < 0
          ? '下劈'
          : '上挑'
  let type = 'uncertain'
  if (speed < 0.35) type = 'slow'
  else if (fraction >= 0.915 && tipRatio >= 0.82 && dot(normal, along) > 0.5 && incoming > 0.25)
    type = 'thrust'
  else if (lateral < 0.35 || lateral / speed < 0.35) type = 'slide'
  else if (edgeRatio <= 0.5 || Math.abs(dot(normal, side)) > 0.8) type = 'flat'
  else if (edgeRatio >= 0.8 && Math.sign(e) * dot(normal, across) > 0.4 && incoming > 0.25)
    type = e > 0 ? 'trueEdge' : 'falseEdge'
  return {
    type,
    form: type === 'thrust' ? '直刺' : form,
    speed: q(speed),
    axial: q(axial),
    edge: q(e),
    flat: q(flat),
    incoming: q(incoming),
    edgeRatio: q(edgeRatio),
    tipRatio: q(tipRatio),
    fraction: q(fraction),
    angle: q(angle),
  }
}
