// Plot the measured section and its location. SVG goes to stdout.
import { ground } from '../terrain.js'
import { readFileSync } from 'node:fs'
const { extended } = JSON.parse(readFileSync(new URL('results.json', import.meta.url)))
const out = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1180 456" width="1180" height="456" font-family="Microsoft YaHei, sans-serif" fill="#203544">',
  '<title>长风隘地表与 z = −24 米的几何剖面</title><rect width="1180" height="456" fill="#f8f7f2"/>',
]
function label(x, y, t, size = 15, style = '') {
  out.push(`<text x="${x}" y="${y}" font-size="${size}" ${style}>${t}</text>`)
}
function line(x, y, X, Y, c = '#ccd4d4', w = 1) {
  out.push(`<path d="M${x},${y}L${X},${Y}" stroke="${c}" stroke-width="${w}"/>`)
}
label(32, 38, '长风隘   /   地面高度', 22, 'font-weight="bold"')
label(548, 38, '同一地形剖面，直线穿地，抛物线越岭', 22, 'font-weight="bold"')
label(32, 66, '世界坐标（米）  ·  亮线为右图所取的区段')
label(548, 66, '离弦时目标相距 21 米，预判终点相距 25 米，零散布示意')
const palette = [
  '#305667',
  '#407779',
  '#65998a',
  '#93b394',
  '#b7c79d',
  '#cdd0a3',
  '#e3d7a9',
  '#e9c58b',
  '#d5a774',
  '#b4815e',
  '#986752',
  '#795146',
]
const tiles = palette.map(() => [])
for (let x = -72; x < 72; x++)
  for (let z = -48; z < 48; z++) {
    const i = Math.max(0, Math.min(11, Math.floor(2 * ground(x + 0.5, z + 0.5)) + 2))
    tiles[i].push('M' + (266 + 3 * x) + ' ' + (244 - 3 * z) + 'h3v3h-3z')
  }
tiles.forEach((v, i) => out.push('<path fill="' + palette[i] + '" d="' + v.join('') + '"/>'))
for (const x of [-72, -36, 0, 36, 72]) label(266 + 3 * x, 410, x, 13, 'text-anchor="middle"')
for (const z of [-48, -24, 0, 24, 48]) label(42, 252 - 3 * z, z, 13, 'text-anchor="end"')
label(500, 410, 'x')
label(24, 90, 'z')
line(260, 319, 335, 319, '#152633', 7)
line(260, 319, 335, 319, '#ffed8a', 4)
palette.forEach((c, i) => line(50 + 19 * i, 435, 69 + 19 * i, 435, c, 11))
label(289, 440, '低  −0.6  →  5.1 米  高', 14)
const X = (t) => 596 + t * 538,
  Y = (h) => 388 - h * 96
for (const h of [0, 1, 2, 3]) {
  line(X(0), Y(h), X(1), Y(h))
  label(568, Y(h) + 5, h, 14)
}
for (let d = 0; d <= 25; d += 5) {
  label(X(d / 25), 410, d, 14, 'text-anchor="middle"')
}
label(545, 88, '米', 13)
label(780, 440, '沿剖面的水平距离（米）', 14)
const pts = (i) => extended.rows.map((r) => X(r[0]).toFixed(2) + ',' + Y(r[i]).toFixed(2)).join(' ')
out.push('<polygon fill="#94b4a4" points="596,388 ' + pts(1) + ' 1134,388"/>')
for (const [i, c, name, x] of [
  [1, '#27625e', '地面', 606],
  [2, '#b03c2c', '端点直线', 752],
  [3, '#344ab0', '名义抛射轨迹', 927],
]) {
  out.push(
    `<polyline fill="none" stroke="${c}" stroke-width="3" ${i === 2 ? 'stroke-dasharray="7 5"' : ''} points="${pts(i)}"/>`,
  )
  line(x, 111, x + 27, 111, c, 3)
  label(x + 35, 116, name, 15)
}
line(865, Y(1.5725), 865, Y(2.5211), '#203544', 1.5)
label(873, 190, '中点净空 0.949 米', 14)
out.push('</svg>')
console.log(out.join('\n'))
