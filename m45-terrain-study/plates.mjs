// Offline plates: sample explicit heights in Node, draw into an empty canvas in Edge.
import { chromium } from 'playwright'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { sites, terrains, surface } from './shape.mjs'
import r from './results.json' with { type: 'json' }
function plate({ id, data, spawn, field }) {
  const h = new Float32Array(Uint8Array.from(atob(field), (x) => x.charCodeAt(0)).buffer)
  const W = 792,
    H = 528
  const canvas = document.createElement('canvas')
  canvas.width = 1800
  canvas.height = 1824
  const c = canvas.getContext('2d'),
    bg = '#f7f6ee',
    ink = '#122f36',
    sub = '#46616a',
    snow = '#ffffff',
    red = '#b14725',
    navy = '#1a5ea4',
    gold = '#f7b544'
  const rect = (x, y, w, h, color) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  function label(x, y, s, size = 20, color = ink, weight = 500, align = 'left') {
    c.fillStyle = color
    c.textAlign = align
    c.font = weight + ' ' + size + 'px "Microsoft YaHei", "Noto Sans SC", sans-serif'
    c.fillText(s, x, y)
  }
  function path(pts, color, w = 2, dash = [], fill) {
    c.beginPath()
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    if (fill) {
      c.closePath()
      c.fillStyle = fill
      c.fill()
    }
    if (w) {
      c.setLineDash(dash)
      c.strokeStyle = color
      c.lineWidth = w
      c.stroke()
      c.setLineDash([])
    }
  }
  const dot = (x, y, r, col) => {
    c.fillStyle = col
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  const elevation = [
    [34, 84, 94],
    [88, 133, 119],
    [170, 184, 125],
    [214, 191, 132],
    [183, 128, 82],
    [130, 86, 67],
    [254, 235, 208],
  ]
  const grade = [
    [229, 238, 214],
    [138, 188, 170],
    [61, 138, 142],
    [242, 196, 104],
    [224, 116, 61],
    [156, 49, 51],
    [81, 33, 51],
  ]
  function rgb(palette, t, light = 1) {
    t = Math.max(0, Math.min(5.9999, t))
    const i = Math.floor(t)
    return palette[i].map((a, k) =>
      Math.min(255, Math.round(light * (a + (palette[i + 1][k] - a) * (t - i)))),
    )
  }
  const at = (i, j) => h[Math.min(H, Math.max(0, j)) * (W + 1) + Math.min(W, Math.max(i, 0))]
  function shade(i, j, mode) {
    const a = at(i, j),
      dx = (at(i + 1, j) - at(i - 1, j)) * 2.75,
      dz = (at(i, j + 1) - at(i, j - 1)) * 2.75,
      s = Math.hypot(dx, dz)
    if (mode === 1) return rgb(grade, s * 10)
    const light = (1 + 1.05 * dx + 1.6 * dz) / Math.sqrt(1 + s * s)
    let col = rgb(elevation, a + 1, Math.max(0.46, Math.min(1.28, 0.35 + 0.65 * light)))
    if (mode === 0 && [at(i + 1, j), at(i, j + 1)].some((v) => Math.floor(v * 2) !== Math.floor(a * 2)))
      col = col.map((v) => v * 0.73)
    if (mode === 2) col = col.map((v) => v * 0.6 + 83)
    return col
  }
  function raster(x, y, mode) {
    const im = c.createImageData(W, H)
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) im.data.set([...shade(i, j, mode), 255], (j * W + i) * 4)
    c.putImageData(im, x, y)
    for (let m = -60; m <= 60; m += 20) {
      const a = x + W / 2 + 5.5 * m
      path(
        [
          [a, y],
          [a, y + H],
        ],
        '#142c3833',
        1,
        [4, 6],
      )
      label(a, y - 7, m, 15, sub, 500, 'center')
    }
    for (let m = -40; m <= 40; m += 20) {
      const a = y + H / 2 + 5.5 * m
      path(
        [
          [x, a],
          [x + W, a],
        ],
        '#142c3833',
        1,
        [4, 6],
      )
      label(x - 8, a + 5, m, 15, sub, 500, 'right')
    }
  }
  function legend(x, y, pal, origin, step, unit) {
    for (let i = 0; i < 330; i++) rect(x + i, y, 1, 12, 'rgb(' + rgb(pal, (6 * i) / 330) + ')')
    for (let i = 0; i <= 6; i++) label(x + 55 * i, y + 33, origin + i * step, 15, sub, 500, 'center')
    label(x + 350, y + 17, unit, 18, sub)
  }
  function tag(x, y, s) {
    c.font = 'bold 17px "Microsoft YaHei",sans-serif'
    const w = c.measureText(s).width + 18
    rect(x - w / 2, y - 14, w, 28, '#112e36ed')
    label(x, y + 6, s, 17, snow, 650, 'center')
  }
  function tactical(x, y) {
    raster(x, y, 2)
    const P = ([a, b]) => [x + 396 + a * 5.5, y + 264 + b * 5.5]
    const central = data.aprons.center[0]
    const [ax, ay] = P([-4, central[0]])
    rect(ax, ay, 44, central[2] * 5.5, '#c9fc9866')
    path(
      [
        [ax, ay],
        [ax + 44, ay],
        [ax + 44, ay + central[2] * 5.5],
        [ax, ay + central[2] * 5.5],
        [ax, ay],
      ],
      '#405f35',
      2,
    )
    for (const z of [-36, 36]) path([P([-45, z]), P([45, z])], '#175a65', 4, [10, 6])
    for (const [i, [a, b]] of spawn.entries()) {
      const [X, Y] = P([a, b])
      dot(X, Y, 3.6, snow)
      dot(X, Y, 2.7, i % 2 ? navy : red)
    }
    for (const sign of [-1, 1]) {
      tag(...P([sign * 55, -15]), sign > 0 ? '蓝方出生' : '红方出生')
      path([P([sign * 33, sign * 8.5]), P([sign * 33, sign * 14])], ink)
      tag(...P([sign * 33, sign * 14]), '低槽')
    }
    const colors = { direct: '#133e75', over: '#a93f2c', around: '#36682b' }
    for (const [key, t] of Object.entries(data.sites)) {
      const active = id === key || id === 'A'
      if (!active) continue
      const its = t.routes
      const pointOnMap = (pos) => P(id === 'A' && key === 'C2' ? pos.map((a) => -a) : pos)
      for (const k of ['around', 'direct', 'over']) {
        const pts = its[k].points.map(pointOnMap)
        path(pts, '#fff9ea', 7)
        path(pts, colors[k], 3.8, k === 'over' ? [9, 4] : [])
      }
      for (const [j, point] of its.direct.points.entries()) {
        const [a, b] = pointOnMap(point)
        dot(a, b, 9, ink)
        label(a, b + 5, j ? '终' : '起', 13, snow, 600, 'center')
      }
      const crest = its.over.points[1]
      for (const sign of [1, -1]) {
        const [a, b] = P(crest.map((v) => sign * v))
        dot(a, b, 8, snow)
        dot(a, b, 5, red)
        tag(a, b + (sign === 1 ? -24 : 24), id === 'A' ? (key === 'C1' ? '侧脊' : '中场') : '脊线')
      }
    }
    tag(...P([0, id === 'C2' ? 8 : -26]), '展开 ' + central[2] + ' m')
    tag(...P([0, 36]), '骑兵通道')
    for (const [i, k] of ['direct', 'over', 'around'].entries()) {
      const X = x + i * 146
      path(
        [
          [X, y + 560],
          [X + 38, y + 560],
        ],
        colors[k],
        4,
        k === 'over' ? [8, 4] : [],
      )
      label(X + 48, y + 566, ['直进', '跨脊', '绕侧'][i], 18)
    }
    label(x + W, y + 566, '点列为均衡编制 · 示意可通行', 18, sub, 500, 'right')
  }
  function relief(x, y, scale = 2.5) {
    rect(x, y, W, H, '#e8ede7')
    // Orthographic camera, mesh in increasing depth. Same XY & Z metric in each plate.
    const a = 0.93,
      b = Math.sqrt(1 - a * a),
      e = 0.55,
      co = Math.sqrt(1 - e * e)
    const project = (i, j, h) => {
      const X = i / 5.5 - 72,
        Z = j / 5.5 - 48
      return [x + 396 + 4.45 * (a * X - b * Z), y + 270 + 4.45 * (e * (b * X + a * Z) - co * h * scale)]
    }
    const point = (i, j) => project(i, j, at(i, j))
    const wall = (i, j, k, l) =>
      path([point(i, j), point(k, l), project(k, l, -3), project(i, j, -3)], '#87694d', 0.9, [], '#87694d')
    for (let i = 0; i < W; i += 2) wall(i, H, i + 2, H)
    for (let j = 0; j < H; j += 2) wall(W, j, W, j + 2)
    for (let j = 0; j < H; j += 2)
      for (let i = 0; i < W; i += 2) {
        const fill = 'rgb(' + shade(i + 1, j + 1, 3) + ')'
        path([point(i, j), point(i + 2, j), point(i + 2, j + 2), point(i, j + 2)], fill, 0.85, [], fill)
      }
    label(x + 28, y + 39, id + '    /    高程 × ' + scale, 18, sub, 600)
    label(x + W - 25, y + H - 26, '144 × 96 m', 18, sub, 600, 'right')
    label(x, y + 566, '同一视角与色阶。垂向放大仅供读图，边缘切面不代表悬崖。', 18, sub)
  }
  function profile(x, y, key) {
    const s = data.sites[key].shots,
      foot = s[2].center,
      horse = s[4].center
    const g = profiles[key],
      left = x + 42,
      w = W - 54,
      base = y + 226
    const pp = (f, h) => [left + w * f, base - h * 44]
    const line = (h, arc) =>
      g.map((_, i) => {
        const f = i / (g.length - 1)
        return pp(f, (1 - f) * (g[0] + h) + f * (g.at(-1) + 1) + arc * 0.01225 * foot.N ** 2 * f * (1 - f))
      })
    for (let m = 0; m <= 5; m++) {
      const [a, b] = pp(0, m)
      path(
        [
          [a, b],
          [a + w, b],
        ],
        '#bcc9be',
        1,
      )
      label(a - 10, b + 6, m, 16, sub, 500, 'right')
    }
    const earth = g.map((v, i) => pp(i / (g.length - 1), v))
    path([...earth, pp(1, -0.5), pp(0, -0.5)], '', 0, [], '#d2cfac')
    path(earth, '#657344', 3)
    path(line(1.44, 0), '#5a626a', 2, [6, 6])
    path(line(1.44, 1), navy, 4)
    path(line(2.18, 1), red, 4)
    for (let i = 0; i <= 16; i += 4) label(...pp(i / 16, -1.02), i + ' m', 16, sub, 500, 'center')
    label(x + 36, y + 313, '步弓   ' + foot.gap.toFixed(3) + ' m', 20, navy, 700)
    label(x + 286, y + 313, '弓骑   ' + horse.gap.toFixed(3) + ' m', 20, red, 700)
    label(x + W, y + 313, '虚线为步弓端点连线', 17, sub, 500, 'right')
  }
  const profiles = data.profiles
  rect(0, 0, 1800, 1824, bg)
  rect(0, 0, 1800, 100, ink)
  label(62, 66, id, 47, gold, 800)
  label(
    165,
    64,
    { A: '长风隘  /  正式地形', C1: '长风隘  /  双侧脊线深化', C2: '长风隘  /  中央错位脊线' }[id],
    34,
    snow,
    700,
  )
  label(1730, 62, '将弈    /    地形研究     +x 向右    +z 向下    单位 m', 21, '#c6e0d7', 500, 'right')
  const l = 66,
    r = 944
  label(l, 146, '01    地表高程', 25, ink, 700)
  label(r, 146, '02    局部坡度', 25, ink, 700)
  raster(l, 185, 0)
  raster(r, 185, 1)
  legend(l, 731, elevation, -1, 1, '米    /    等高距 0.5 米，叠加地形阴影')
  legend(r, 731, grade, 0, 10, '%    /    地表梯度，非实际减速百分比')
  label(l, 818, '03    展开空间与路线', 25, ink, 700)
  label(r, 818, '04    三维地貌', 25, ink, 700)
  tactical(l, 856)
  relief(r, 856)
  label(l, 1477, '05    侧脊剖面   (32, −10)', 24, ink, 700)
  label(r, 1477, '06    中场剖面   (10, −17)', 24, ink, 700)
  for (const x of [l, r]) label(x + W, 1476, '16 米正穿   /   最小竖直净空', 18, sub, 500, 'right')
  profile(l, 1492, 'C1')
  profile(r, 1492, 'C2')
  const board = canvas.toDataURL().split(',')[1]
  if (id === 'A') {
    window.compare = document.createElement('canvas')
    window.compare.width = 1644
    window.compare.height = 1664
    const panel = window.compare.getContext('2d')
    panel.fillStyle = bg
    panel.fillRect(0, 0, 1644, 1664)
  }
  for (const [i, scale] of [1, 2.5].entries()) {
    relief(0, 0, scale)
    window.compare
      .getContext('2d')
      .drawImage(canvas, 0, 0, W, H, 20 + 812 * i, 20 + 548 * ['A', 'C1', 'C2'].indexOf(id), W, H)
  }
  return board
}
const b = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await b.newPage()
  for (const id of terrains) {
    const g = surface(id),
      data = r.data[id]
    const values = new Float32Array(793 * 529)
    for (let i = 0; i < values.length; i++)
      values[i] = g((i % 793) / 5.5 - 72, Math.floor(i / 793) / 5.5 - 48)
    data.profiles = Object.fromEntries(
      sites.map(({ id }) => {
        const { S, E } = data.sites[id].shots[2].center
        return [
          id,
          Array.from({ length: 129 }, (_, i) =>
            g(S[0] + ((E[0] - S[0]) * i) / 128, S[1] + ((E[1] - S[1]) * i) / 128),
          ),
        ]
      }),
    )
    const out = await page.evaluate(plate, {
      id,
      data,
      spawn: r.spawn,
      field: Buffer.from(values.buffer).toString('base64'),
    })
    const dest = fileURLToPath(new URL(id + '.png', import.meta.url))
    fs.writeFileSync(dest, Buffer.from(out, 'base64'))
    console.log(dest)
  }
  const grid = await page.evaluate(() => window.compare.toDataURL().split(',')[1])
  fs.writeFileSync(new URL('compare.png', import.meta.url), Buffer.from(grid, 'base64'))
} finally {
  await b.close()
}
