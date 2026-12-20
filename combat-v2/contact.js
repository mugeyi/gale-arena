import { sweep, sub, dot, quant } from './geometry.js'
const priority = { ally: 0, screen: 1, shield: 2, body: 3 }
const order = (x, y) => (x === y ? 0 : x < y ? -1 : 1)
function first(a, b) {
  if (!a) return b
  if (!b) return a
  return (a.t - b.t ||
    priority[a.code] - priority[b.code] ||
    a.index - b.index ||
    order(a.part, b.part) ||
    order(a.outer, b.outer)) <= 0
    ? a
    : b
}
const time = (t) => quant(t, 65536)
const lin = (x, y, t) => x + (y - x) * t

// Every source part competes for the same opportunity. An unintended
// recipient stops the path, with no reassignment or speculative damage.
export function interval(win, a, b, forward, initial) {
  let best = null,
    passive = null
  for (let i = 0; i < a.receivers.length; i++) {
    const l = a.receivers[i],
      r = b.receivers[i]
    const target = l.id === win.target
    if (l.dead && l.dead < win.w + a.t) continue
    const check = (u, v, j, bar = -1) => {
      const x = a.parts[j],
        y = b.parts[j]
      const h = sweep(x, y, u, v)
      if (!h) return
      const when = time(lin(a.t, b.t, h.t))
      if (r.dead && win.w + when > r.dead) return
      if (
        target &&
        u.part === 'shield' &&
        (lin(l.face, r.face, h.t) <= (l.zone ? 0.71 : 0.31) || lin(l.toward, r.toward, h.t) <= 0.31)
      )
        return
      const code = !target
        ? l.friend
          ? 'ally'
          : 'screen'
        : x.part === 'shaft'
          ? 'shaft'
          : x.part === 'point' && !forward
            ? 'retract'
            : u.part
      const contact = {
        ...(l.zone ? { zone: l.zone } : {}),
        code,
        t: when,
        who: l.id,
        index: l.idx,
        part: x.part,
        outer: u.part,
        point: h.point.map((z) => quant(z, 1e4)),
        initial: when === initial,
        graze: h.uncertain,
        depth: quant(h.overlap, 1e4),
        spine: j,
        bar,
        source: quant(h.source),
        receiver: quant(h.receiver),
        normal: h.normal.map((y) => quant(y)),
      }
      if (code === 'shaft' || code === 'retract') {
        if (!passive || when < passive.t || (when === passive.t && u.part === 'shield')) passive = contact
      } else best = first(best, contact)
    }
    for (let j = 0; j < a.parts.length; j++) {
      check(l.body, r.body, j)
      if (l.shield)
        for (let m = 0; m < l.shield.rows.length; m++) check(l.shield.rows[m], r.shield.rows[m], j, m)
    }
  }
  return { best, passive }
}
