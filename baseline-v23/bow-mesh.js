import { strap, black, steel, gold, cloth, dark, light } from './vesture.js'
const yew = 0x774a2b
export const tipOfBow = (k) => (k === 2 ? [-0.168, 0.76] : [-0.135, 0.616])
// Handles are at the local origin. The same instanced prop is used in
// both carrying positions, and the end points also anchor the string.
export function bowMesh(s, k, detail) {
  const [x, y] = tipOfBow(k)
  const kx = k === 2 ? 0.265 : 0.225
  const horn = k === 2 ? dark : 0xd1ba88
  s.line(strap, 0.029, [0, -0.105, 0], [0, 0.105, 0])
  for (const side of [-1, 1]) {
    const p = [
      [0, 0.09],
      [-0.018, 0.285],
      [-kx * 0.37, 0.59],
      [-kx * 0.82, 0.81],
      [x * 1.22, 0.919],
      [x, 1],
    ].map(([u, v]) => [u, v * y * side, 0])
    for (let i = 1; i < p.length; i++) {
      s.line(i === 3 ? horn : i === 5 ? gold : yew, 0.028 - 0.0027 * i, p[i - 1], p[i])
      if (detail && i < 5)
        for (const f of [-1, 1])
          s.line(0xc6975f, 0.0065, [p[i - 1][0], p[i - 1][1], 0.014 * f], [p[i][0], p[i][1], 0.014 * f])
    }
    s.line(gold, 0.031, [0, 0.085 * side, 0], [0, 0.115 * side, 0])
    s.line(strap, 0.018, p[5], [x - 0.009, side * (y - 0.032), 0])
    if (detail)
      for (const i of [1, 2, 4]) {
        const [a, b] = p[i]
        s.oval(i === 4 ? gold : strap, a, b, 0, 0.025, 0.026, 0.022)
      }
  }
}
export function greatBlade(s, detail) {
  s.line(black, 0.025, [0, -0.257, 0], [0, 0.094, 0])
  for (const h of [-0.253, -0.089, 0.078]) {
    s.line(gold, 0.032, [0, h - 0.01, 0], [0, h + 0.011, 0])
  }
  s.oval(steel, 0, -0.283, 0, 0.044, 0.046, 0.032)
  s.oval(gold, 0, -0.286, 0, 0.029, 0.025, 0.037)
  s.rings(
    light,
    [
      [0.104, 0, 0.057, 0.015],
      [0.22, 0, 0.047, 0.017],
      [0.68, 0, 0.039, 0.012],
      [0.897, 0, 0.03, 0.009],
      [1.04, 0, 0.001, 0.001],
    ],
    6,
  )
  s.line(steel, 0.009, [0, 0.126, 0], [0, 0.854, 0])
  for (const i of [-1, 1]) {
    s.line(steel, 0.025, [0, 0.092, 0], [0.138 * i, 0.102, 0])
    s.line(gold, 0.019, [i * 0.131, 0.102, 0], [i * 0.173, 0.128, 0])
    if (detail) {
      s.line(0x506373, 0.005, [0.021 * i, 0.166, 0.012], [0.012 * i, 0.774, 0.008])
      s.line(0x506373, 0.005, [0.021 * i, 0.166, -0.012], [0.012 * i, 0.774, -0.008])
      s.oval(gold, 0.173 * i, 0.128, 0, 0.021, 0.02, 0.023)
    }
  }
  s.oval(gold, 0, 0.1, 0, 0.054, 0.051, 0.026)
  s.oval(cloth, 0, 0.103, 0, 0.031, 0.031, 0.03)
}
// The leather cradle stays on the belt. Its two leather faces, ferrules
// and suspension bridge share one instance, with no second sword.
export function swordHanger(s, k) {
  const z = k === 2 ? -0.107 : -0.14
  const h = k === 2 ? 1.057 : 0.842
  const width = k === 2 ? 0.066 : 0.052
  for (const sign of [-1, 1]) {
    const side = 0.023 * sign
    s.rings(
      strap,
      [
        [0.126, 0, width, 0.011, side],
        [0.36, 0, width * 0.98, 0.011, side],
        [h * 0.84, 0, width * 0.73, 0.011, side * 0.8],
        [h, 0, 0.019, 0.009, side * 0.37],
      ],
      8,
    )
    for (const i of [-1, 1]) {
      const x = i * (width - 0.01)
      s.line(0x9c633b, 0.005, [x, 0.148, side], [x * 0.8, h * 0.82, side * 0.91])
    }
  }
  for (const d of [0.137, 0.204, 0.465, h - 0.061]) {
    const w = d > h * 0.86 ? 0.038 : width * (d > 0.4 ? 0.93 : 1.07)
    s.rings(
      d === 0.204 ? black : gold,
      [
        [d - 0.015, 0, w, 0.036],
        [d + 0.012, 0, w, 0.036],
      ],
      8,
    )
  }
  s.rings(
    steel,
    [
      [h - 0.082, 0, 0.039, 0.028],
      [h + 0.009, 0, 0.021, 0.016],
    ],
    8,
  )
  s.oval(gold, 0, h, 0, 0.021, 0.027, 0.019)
  s.line(strap, 0.028, [-0.018, 0.21, z], [-0.036, 0.208, -0.034])
  s.line(strap, 0.021, [-0.043, 0.218, -0.024], [0.045, 0.218, -0.024])
  for (const d of [-1, 1]) {
    s.line(gold, 0.017, [d * 0.052, 0.219, -0.021], [d * 0.052, 0.219, 0.022])
    s.oval(steel, d * 0.05, 0.22, 0.019, 0.021, 0.031, 0.012)
  }
}
export function nocked(s) {
  s.line(yew, 0.011, [-0.689, 0, 0], [-0.019, 0, 0])
  s.line(light, 0.023, [-0.084, 0, 0], [0, 0, 0], true)
  for (const i of [-1, 1]) s.line(0xccbf99, 0.012, [-0.658, i * 0.018, 0], [-0.562, 0, 0])
}
