// All dimensions are in the local rest space used by the skinned templates.
export const steel = 0x596670,
  light = 0xbac4c9,
  dark = 0x252e35,
  gold = 0xc09754,
  cloth = -1,
  skin = 0xb77c53,
  strap = 0x472d21,
  black = 0x211a19
export function portrait(s, k) {
  const hair = [0x38261e, 0x271c18, 0x442b20, 0x362820, 0x39251d, 0x504038][k]
  // Recessed orbit, cheek and jaw follow the same continuous surface.
  s.rings(
    skin,
    [
      [0.545, 0.077, 0.032, 0.038],
      [0.57, 0.075, 0.07, 0.066],
      [0.603, 0.063, 0.091, 0.081],
      [0.635, 0.052, 0.102, 0.093],
      [0.664, 0.046, 0.111, 0.106],
      [0.684, 0.044, 0.108, 0.107],
      [0.697, 0.04, 0.103, 0.107],
      [0.716, 0.044, 0.11, 0.106],
      [0.76, 0.032, 0.104, 0.108],
    ],
    28,
  )
  s.rings(
    skin,
    [
      [0.642, 0.153, 0.01, 0.017],
      [0.653, 0.166, 0.021, 0.019],
      [0.666, 0.167, 0.019, 0.016],
      [0.701, 0.15, 0.008, 0.012],
      [0.72, 0.142, 0.009, 0.02],
    ],
    14,
  )
  s.oval(0x64392c, 0.155, 0.612, 0, 0.006, 0.005, 0.032)
  const beard = k === 5 ? 0.046 : k === 2 ? 0.003 : 0.019
  s.rings(
    hair,
    [
      [0.57 - beard, 0.096, 0.047, 0.04],
      [0.582, 0.084, 0.069, 0.073],
      [0.609, 0.061, 0.092, 0.089],
      [0.629, 0.043, 0.099, 0.098],
    ],
    22,
  )
  for (const f of [-1, 1]) {
    s.oval(0x754431, 0.136, 0.693, f * 0.042, 0.006, 0.011, 0.024)
    s.oval(0xd6b597, 0.139, 0.692, f * 0.042, 0.005, 0.005, 0.019)
    s.oval(black, 0.144, 0.692, 0.04 * f, 0.004, 0.005, 0.007)
    s.line(hair, 0.007, [0.152, 0.705, f * 0.019], [0.125, 0.714, f * 0.075])
    s.oval(0x693e30, 0.172, 0.649, f * 0.012, 0.007, 0.004, 0.006)
    for (let j = 0; j < 11; j++) {
      const a = 0.115 * j
      s.line(
        j % 3 ? hair : 0x473126,
        0.005,
        [0.066 + 0.091 * Math.cos(a), 0.611 + 0.029 * a, Math.sin(a) * 0.092 * f],
        [0.085 + 0.065 * Math.cos(a), 0.567 - beard + 0.031 * a, 0.074 * Math.sin(a) * f],
        true,
      )
    }
    for (let i = 0; i < 6; i++)
      s.line(
        hair,
        0.0045,
        [0.158, 0.636 - i * 0.002, 0],
        [0.146 - i * 0.002, 0.625 - i * 0.004, (0.041 + i * 0.003) * f],
        true,
      )
    // Curved segmented cheek and neck lames
    for (let j = 0; j < 4; j++) {
      const x = 0.021 + j * 0.007,
        y = 0.708 - 0.033 * j,
        z = f * (0.12 - 0.003 * j)
      s.oval(j % 2 ? steel : dark, x, y, z, 0.077 - j * 0.007, 0.047, 0.015, 0.08)
      s.line(gold, 0.003, [x - 0.046, y - 0.024, z + f * 0.012], [x + 0.046, y - 0.02, z + f * 0.012])
      s.oval(gold, x + 0.039, y, z + 0.016 * f, 0.006, 0.006, 0.004)
    }
  }
  for (let i = 0; i < 4; i++) {
    const y = 0.578 + i * 0.04
    s.rings(
      steel,
      [
        [y, -0.068, 0.115, 0.143 - i * 0.003],
        [y + 0.038, -0.059, 0.115, 0.138 - i * 0.003],
      ],
      18,
    )
  }
}
export function plume(s, k, detail) {
  // Swept locks with lighter sun-bleached tips.
  const count = detail ? 23 : 6
  for (let j = 0; j < count; j++) {
    const u = j / (count - 1),
      w = (u - 0.5) * 0.075,
      length = k === 3 ? 0.33 : k === 1 ? 0.25 : 0.17
    const a = [0, 0.91, 0],
      b = [-0.066, 0.996 + Math.sin(j * 2.6) * 0.016, w],
      c = [-length * 0.63, 0.97 + w * 0.9, w * 0.89],
      d = [-length, 0.846 + w + Math.sin(j * 3.3) * 0.028, w * 0.88]
    const r = detail ? 0.009 : 0.019,
      col = j % 7 === 4 && detail ? 0x74402b : cloth
    s.line(col, r, a, b)
    s.line(col, r, b, c)
    s.line(col, r, c, d, true)
  }
}
export function shieldFace(s, detail) {
  const n = detail ? 48 : 20
  // Multiple concentric convex surfaces, bevelled rim and embossed compass rose.
  for (const [col, x, r] of [
    [strap, 0.027, 0.435],
    [gold, 0.046, 0.432],
    [cloth, 0.068, 0.404],
    [dark, 0.083, 0.327],
    [gold, 0.095, 0.161],
    [steel, 0.11, 0.132],
  ])
    s.loftShield(col, x, r, n)
  for (let i = 0; i < (detail ? 24 : 12); i++) {
    const a = (i * 2 * Math.PI) / (detail ? 24 : 12),
      y = Math.sin(a),
      z = Math.cos(a)
    s.oval(gold, 0.081, y * 0.373, z * 0.373, 0.009, 0.013, 0.013)
    if (detail) {
      const b = a + Math.PI / 24
      const outer = i % 3 ? 0.237 : 0.308
      for (let d of [-1, 1])
        s.line(
          i % 3 ? steel : gold,
          0.008,
          [0.105, 0.149 * Math.sin(b + d * 0.176), 0.149 * Math.cos(b + d * 0.176)],
          [0.096, outer * Math.sin(b), outer * Math.cos(b)],
          true,
        )
    }
  }
  s.oval(steel, 0.115, 0, 0, 0.086, 0.131, 0.131)
  s.oval(gold, 0.2, 0, 0, 0.007, 0.024, 0.024)
}
export function horseTrim(s, hide) {
  for (const f of [-1, 1]) {
    // Soft inner ears, browband fittings and dark lash line
    s.line(0x5e4231, 0.039, [1.068, 2.27, 0.108 * f], [1.0, 2.465, 0.155 * f], true)
    s.line(strap, 0.008, [1.161, 2.155, 0.176 * f], [1.237, 2.132, 0.18 * f])
    for (let j = 0; j < 6; j++)
      s.oval(
        gold,
        1.03 + j * 0.038,
        2.163 - j * 0.041,
        (0.161 + 0.019 * Math.sin(j * 0.56)) * f,
        0.009,
        0.009,
        0.008,
      )
    const path = [
      [0.17, 1.47, 0.352],
      [0.46, 1.39, 0.365],
      [0.7, 1.33, 0.354],
      [0.9, 1.31, 0.237],
      [0.974, 1.29, 0],
    ]
    for (let i = 1; i < path.length; i++) {
      const [x, y, z] = path[i - 1],
        [a, b, c] = path[i]
      s.line(strap, 0.04, [x, y, z * f], [a, b, c * f])
      s.line(gold, 0.008, [x, y + 0.036, z * f], [a, b + 0.036, c * f])
      s.oval(gold, x + 0.015, y, (z + 0.032) * f, 0.022, 0.022, 0.014)
    }
    // Two skirt bands and woven edge on the saddle cloth
    for (let i = 0; i < 15; i++) {
      const a = (i * Math.PI) / 15
      s.line(
        gold,
        0.008,
        [-0.134 + 0.447 * Math.cos(a), 1.39 - 0.248 * Math.sin(a), 0.348 * f],
        [-0.134 + 0.447 * Math.cos(a + 0.21), 1.39 - 0.248 * Math.sin(a + 0.21), 0.348 * f],
      )
    }
    for (let j = 0; j < 18; j++) {
      const a = j / 18
      s.line(
        j % 4 ? black : 0x46342b,
        0.017,
        [0.34 + a * 0.635, 1.69 + a * 0.589, 0.022 * f],
        [0.18 + a * 0.643, 1.454 + a * 0.674, 0.128 * f],
        true,
      )
    }
  }
  s.oval(gold, 0.989, 1.29, 0, 0.031, 0.093, 0.092)
  s.oval(dark, 1.013, 1.29, 0, 0.018, 0.071, 0.071)
  s.oval(gold, 1.028, 1.29, 0, 0.009, 0.037, 0.037)
  s.oval(hide, 1.345, 1.81, 0, 0.145, 0.078, 0.14, -0.64)
}

// A shallow stamped cavalry roundel with raised rim, four enamel leaves and studs.
// Its perimeter is 0.66 of the foot soldier's disk, matching the contact solver.
export function riderShield(s, detail) {
  const n = detail ? 36 : 16
  for (const [material, x, r] of [
    [strap, 0.006, 0.277],
    [gold, 0.027, 0.287],
    [dark, 0.045, 0.269],
    [cloth, 0.058, 0.245],
    [gold, 0.068, 0.139],
    [steel, 0.079, 0.121],
  ])
    s.loftShield(material, x, r, n)
  for (let j = 0; j < 12; j++) {
    const a = (j * Math.PI) / 6,
      cy = Math.cos(a),
      sz = Math.sin(a)
    s.oval(gold, 0.072, 0.253 * cy, 0.253 * sz, 0.011, 0.012, 0.012)
    if (j % 3 === 0 || detail) {
      for (const dir of [-1, 1]) {
        const b = a + dir * 0.2,
          dist = j % 3 === 0 ? 0.238 : 0.184
        s.line(
          j % 3 === 0 ? gold : light,
          0.009,
          [0.085, 0.131 * Math.cos(b), 0.131 * Math.sin(b)],
          [0.079, dist * cy, dist * sz],
          true,
        )
      }
    }
  }
  s.oval(steel, 0.078, 0, 0, 0.074, 0.096, 0.096)
  s.oval(gold, 0.148, 0, 0, 0.009, 0.025, 0.025)
  for (const side of [-1, 1]) s.line(strap, 0.022, [-0.053, side * 0.087, 0], [-0.001, side * 0.119, 0])
}
export function cavalryBlade(s) {
  s.line(strap, 0.024, [0, -0.125, 0], [0, 0.09, 0])
  s.oval(gold, 0, -0.129, 0, 0.032, 0.028, 0.032)
  s.line(steel, 0.022, [-0.119, 0.085, 0], [0.116, 0.085, 0])
  s.oval(gold, 0, 0.086, 0, 0.051, 0.041, 0.026)
  s.rings(
    light,
    [
      [0.1, 0, 0.042, 0.014],
      [0.6, 0, 0.033, 0.012],
      [0.738, 0, 0.024, 0.009],
      [0.826, 0, 0.001, 0.001],
    ],
    6,
  )
  s.line(steel, 0.009, [0, 0.13, 0], [0, 0.684, 0])
}
export function cavalryBelt(s) {
  s.rings(
    strap,
    [
      [0.116, 0, 0.054, 0.03],
      [0.724, 0, 0.045, 0.027],
      [0.866, 0, 0.016, 0.017],
    ],
    10,
  )
  for (const [y, r] of [
    [0.124, 0.056],
    [0.168, 0.055],
    [0.443, 0.05],
    [0.742, 0.04],
  ])
    s.oval(gold, 0, y, 0, r, 0.012, r * 0.64)
  s.line(steel, 0.022, [0, 0.826, 0], [0, 0.86, 0])
}
export function saddleClip(s) {
  for (const y of [-0.73, -0.52]) {
    s.line(steel, 0.046, [0, y, 0], [0, y + 0.049, 0])
    s.line(gold, 0.05, [0, y - 0.008, 0], [0, y, 0])
    s.line(strap, 0.019, [0, y, 0], [0.059, y + 0.014, -0.145])
  }
}
