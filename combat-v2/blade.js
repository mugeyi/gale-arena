import { classify } from './cutting.js'
import { interval } from './contact.js'
import { add, sub, cross, mix, dot, unit, len, quant } from './geometry.js'
import { bevels } from './bevel-data.js'

// A two-sided cutting plane has a transverse bevel direction and a
// distinct face normal. Test velocity and the surface presented to the
// receiver independently, at the same material point.
export function contact(axis, edge, velocity, normal, fraction) {
  const along = unit(axis)
  const flat = unit(cross(edge, along)),
    bevel = unit(cross(along, flat))
  const speed = len(velocity)
  const vn = dot(velocity, normal),
    tip = dot(along, normal)
  const flatness = Math.abs(dot(flat, normal))
  const axial = dot(along, velocity),
    e = dot(bevel, velocity),
    f = dot(flat, velocity)
  const ratio = Math.abs(e) / (Math.hypot(e, f) || 1)
  const leading = Math.sign(e) * dot(bevel, normal)
  const measure = classify(axis, edge, velocity, normal, fraction)
  let type = 'uncertain'
  if (speed < 0.35 || vn <= 0.25) type = 'slow'
  else if (flatness >= 0.72) type = 'flat'
  else if (fraction >= 0.965 && axial / speed >= 0.82 && tip >= 0.72) type = 'thrust'
  else if (fraction >= 0.965 && axial / speed >= 0.82) type = 'uncertain'
  else if (Math.hypot(e, f) < 0.35 || Math.hypot(e, f) / speed < 0.35) type = 'slide'
  else if (ratio < 0.5) type = 'flat'
  else if (ratio >= 0.8 && leading >= 0.5) type = e > 0 ? 'trueEdge' : 'falseEdge'
  return {
    ...measure,
    type,
    form: type === 'thrust' ? '直刺' : measure.form === '直刺' ? '偏擦' : measure.form,
    tipFacing: quant(tip),
    faceFacing: quant(flatness),
    leading: quant(leading),
  }
}

export function pose(k, t, latest = false) {
  const d = Math.min(24, Math.max(0, (t + 3) * 8)),
    i = Math.min(23, Math.floor(d))
  const rows = latest ? data.arms[k] : bevels[k],
    point = (f) => mix(rows[i][f], rows[i + 1][f], d - i)
  return { a: point('base'), mid: point('mid'), c: point('tip'), edge: sub(point('edge'), point('mid')) }
}
// A missed graze in an earlier empty cell may change which face arrived
// first. The enlarged envelope can ONLY veto full weight, never hit,
// switch targets or interrupt. Remember it across physics step boundaries.
export function checkGap(s, a, b) {
  if (s.earlier) return
  const cell = Math.round((a.t - s.end + 3) * 8)
  const extra = Math.max(...(s.fit.latest ? data.arms : bevels)[s.clip][cell].error) + 0.000002
  const expand = (f) => ({ ...f, parts: [{ ...f.parts[0], r: f.parts[0].r + extra }] })
  const { best } = interval({ w: 0, target: s.target }, expand(a), expand(b), true, s.end - 3)
  if (best) s.earlier = { t: best.t, who: best.who, outer: best.outer, extra: quant(extra) }
}
export function refine(s, a, b, h, coarse) {
  const time = h.t - s.end
  const at = pose(s.clip, time, s.fit.latest)
  // Differentiate a short interval on the baked material path. Include
  // the relative translation of the two roots and of the receiving row.
  const p = Math.max(-3, time - 1 / 16),
    q = Math.min(0, time + 1 / 16)
  const material = (t) => {
    const v = pose(s.clip, t, s.fit.latest)
    return mix(v.a, v.c, h.source)
  }
  const orient = ([x, y, z]) => [
    x * a.forward[0] - z * a.forward[2],
    y,
    x * a.forward[2] + z * a.forward[0],
  ]
  const local = sub(material(q), material(p)).map((x) => x / (q - p))
  const other = (f) => {
    const target = f.receivers.find((r) => r.id === h.who && (!h.zone || r.zone === h.zone))
    const r = h.bar < 0 ? target.body : target.shield.rows[h.bar]
    return sub(f.centre, mix(r.a, r.b, h.receiver))
  }
  const velocity = add(orient(local), sub(other(b), other(a)), 1 / (b.t - a.t)).map((x) => x * 20)
  const axis = orient(sub(at.c, at.a))
  const result = contact(axis, orient(at.edge), velocity, h.normal, h.source)
  const cell = Math.min(23, Math.max(0, Math.floor((time + 3) * 8)))
  const [near, far] = (s.fit.latest ? data.arms : bevels)[s.clip][cell].error
  const residual = near * (1 - h.source) + far * h.source
  const receiver = a.receivers.find((r) => r.id === h.who && (!h.zone || r.zone === h.zone))
  const radius = h.bar < 0 ? receiver.body.r : receiver.shield.rows[h.bar].r
  // Sensitivity heuristic, not a proof of angular error. A smaller
  // receiver is more sensitive to the same millimetres of path error.
  const marginLoss = (2 * residual) / (radius + 0.032)
  // No full damage on disputed entries or a disagreement about the
  // signed cutting edge. The original contact is still consumed once.
  const full = ['trueEdge', 'falseEdge', 'thrust'].includes(result.type)
  const margin =
    result.type === 'thrust'
      ? result.tipFacing >= 0.8 && result.tipRatio >= 0.88
      : result.leading >= 0.58 &&
        result.edgeRatio >= 0.85 &&
        Math.hypot(result.edge, result.flat) >= 0.4 * result.speed
  const stable =
    result.faceFacing + marginLoss < 0.72 &&
    (result.type === 'thrust' ? result.tipFacing - marginLoss > 0.72 : result.leading - marginLoss > 0.5)
  const trustworthy =
    full &&
    margin &&
    stable &&
    result.faceFacing <= 0.6 &&
    result.incoming >= 0.7 &&
    !h.initial &&
    !s.earlier &&
    result.type === coarse.type
  const flat = [coarse.type, result.type].some((t) => ['slow', 'slide', 'flat'].includes(t))
  const risk = result.faceFacing + marginLoss >= 0.72
  return {
    ...result,
    type: full && (!stable || s.earlier) ? 'uncertain' : result.type,
    measured: result.type,
    earlier: s.earlier,
    coarse: coarse.type,
    residual: quant(residual),
    marginLoss: quant(marginLoss),
    trustworthy,
    cap: flat || risk || h.initial || s.earlier ? 0.5 : trustworthy ? 1 : 0.75,
  }
}

import { data } from './path-data.js'
