import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three'

// The regular closed fist has solid knuckles across the grip axis. Build a
// hollow leather grip only for the pikeman, in the Hand bind frame (+Y shaft).
// Keep the existing Uniform batch, colours and skin for the rest of the body.
export function pikeHands(uniform) {
  const { geometry: g, skeleton } = uniform
  const ids = skeleton.bones.map((b) => b.name)
  const { skinIndex } = g.attributes
  const indices = [],
    near = [],
    far = [],
    vertices = [],
    colours = [],
    bones = [],
    flex = []
  const glove = ids.map((n) => /^(Hand|Finger|Thumb)/.test(n))
  for (let i = 0; i < g.index.count; i += 3) {
    const a = g.index.getX(i)
    if (!glove[skinIndex.getX(a)]) indices.push(a, g.index.getX(i + 1), g.index.getX(i + 2))
  }
  for (const side of [1, -1]) {
    let hands = near
    const bone = ids.indexOf(side === 1 ? 'HandR' : 'HandL')
    const squeeze = ids.indexOf(side === 1 ? 'GripR' : 'GripL')
    const origin = new Vector3().setFromMatrixPosition(skeleton.boneInverses[bone].clone().invert())
    // Closed elliptical sections. The centres follow either the heel of
    // the palm or a knuckle arc. All measurements here are in millimetres.
    function sweep(rows, point, tint, n = hands === far ? 6 : 12) {
      const first = vertices.length / 3
      const colour = new Color(tint)
      for (const [j, row] of rows.entries()) {
        for (let i = 0; i < n; i++) {
          const a = (i * Math.PI * 2) / n
          const [x, y, z] = point(row, Math.cos(a), Math.sin(a))
          vertices.push(origin.x + x / 1000, origin.y + y / 1000, origin.z + (side * z) / 1000)
          const shade = j === 0 || j === rows.length - 1 ? 0.69 : 1
          colours.push(colour.r * shade, colour.g * shade, colour.b * shade)
          bones.push([bone, squeeze])
          flex.push(Math.min(1, Math.max(0, (79 - Math.hypot(x, z)) / 38)))
          if (!j) continue
          const v = first + j * n + i,
            w = first + j * n + ((i + 1) % n)
          if (side > 0) hands.push(v - n, w - n, w, v - n, w, v)
          else hands.push(v - n, w, w - n, v - n, v, w)
        }
      }
    }
    function arc(rows, colour) {
      sweep(
        rows,
        ([angle, y, r, depth, width], c, s) => {
          const d = r + c * depth
          return [d * Math.cos(angle), y - s * width, -d * Math.sin(angle)]
        },
        colour,
      )
    }
    const cross = ([x, y, z, h, w], c, s) => [
      x,
      y + h * c + (side < 0 ? 0.34 : -0.18) * Math.max(0, -x - 5),
      z + w * s,
    ]
    sweep(
      [
        [-118, -40, 0, 1, 1],
        [-109, -37, 0, 40, 40],
        [-93, -32, 0, 44, 42],
        [-78, -23, 3, 41, 37],
        [-64, -10, 7, 49, 34],
        [-51, -3, 12, 54, 30],
        [-38, 1, 14, 49, 21],
        [-32, 5, 14, 1, 1],
      ],
      cross,
      0x593725,
    )
    sweep(
      [
        [-105, -36, 0, 43, 43],
        [-103, -35, 0, 46, 45],
        [-90, -31, 0, 46, 44],
        [-88, -30, 1, 42, 41],
      ],
      cross,
      0x42291f,
    )
    sweep(
      [
        [-93, -32, 0, 46, 44],
        [-91, -31, 0, 47, 45],
        [-89, -30, 0, 45, 44],
      ],
      cross,
      0x996a44,
    )
    arc(
      [
        [-3.85, 4, 45, 1, 1],
        [-3.57, 0, 45, 13, 40],
        [-3.18, 0, 47, 15, 55],
        [-2.7, 0, 47, 15, 57],
        [-2.28, 0, 47, 15, 57],
        [-1.92, 0, 47, 15, 57],
        [-1.54, 0, 47, 15, 56],
        [-1.22, 0, 45, 12, 52],
        [-1.07, 0, 43, 1, 1],
      ],
      0x62402c,
    )
    for (let j = 0; j < 4; j++) {
      const y = (j - 1.5) * 26,
        w = j === 0 ? 12.5 : 14
      const a = 1.52 - (j === 0 ? 0.2 : 0)
      arc(
        [
          [-1.68, y, 47, 1, 1],
          [-1.47, y, 47, 14, w],
          [-1.22, y, 48, 16, w],
          [-0.94, y, 47, 16, w],
          [-0.7, y, 45, 14, w - 1],
          [-0.48, y, 46, 15, w],
          [-0.18, y, 46, 15, w],
          [0.08, y, 45, 14, w - 1],
          [0.34, y, 44, 13, w],
          [0.64, y, 44, 13, w],
          [0.89, y, 43, 12, w - 1],
          [a - 0.32, y, 42, 11, w],
          [a - 0.12, y, 41, 9, w - 2],
          [a, y, 40, 1, 1],
        ],
        j === 0 ? 0x64402c : 0x744c34,
      )
    }
    arc(
      [
        [1.05, 9, 57, 1, 1],
        [1.19, 13, 57, 12, 13],
        [1.49, 20, 55, 14, 15],
        [1.83, 32, 49, 16, 17],
        [2.13, 38, 48, 16, 19],
        [2.46, 38, 47, 15, 19],
        [2.76, 31, 47, 14, 19],
        [3.03, 24, 48, 1, 1],
      ],
      0x795039,
    )
    // For long shots a single padded mitten avoids welding opposite
    // fingers together or welding them onto discarded fist vertices.
    hands = far
    sweep(
      [
        [-116, -40, 0, 1, 1],
        [-106, -37, 0, 44, 44],
        [-87, -28, 0, 46, 42],
        [-62, -9, 7, 49, 35],
        [-47, 0, 12, 52, 29],
        [-34, 4, 14, 1, 1],
      ],
      cross,
      0x593725,
    )
    arc(
      Array.from({ length: 17 }, (_, j) => [(j * Math.PI) / 8, 0, 47, 15, 58]),
      0x69422d,
    )
    arc(
      [
        [1.1, 12, 57, 2, 2],
        [1.42, 18, 57, 14, 15],
        [1.83, 32, 52, 16, 17],
        [2.13, 38, 50, 16, 19],
        [2.46, 38, 49, 15, 19],
        [2.82, 30, 47, 2, 2],
      ],
      0x795039,
    )
  }
  const palms = new BufferGeometry()
  palms.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3))
  palms.setIndex(near.concat(far))
  palms.computeVertexNormals()
  // Discard the old fist vertices as well as their faces. Distant LOD
  // builds its weld cells from every vertex, even an unreferenced one.
  const body = [...new Set(indices)]
  const remap = new Map(body.map((id, i) => [id, i]))
  const result = new BufferGeometry()
  for (const [key, a] of Object.entries(g.attributes)) {
    const array = new a.array.constructor(a.itemSize * (body.length + bones.length))
    const buf = new BufferAttribute(array, a.itemSize, a.normalized)
    for (let j = 0; j < body.length; j++) buf.copyAt(j, a, body[j])
    for (let j = 0; j < bones.length; j++) {
      const i = j + body.length
      if (key === 'color') buf.setXYZW(i, colours[3 * j], colours[3 * j + 1], colours[3 * j + 2], 1)
      else if (key === 'skinIndex') buf.setXY(i, ...bones[j])
      else if (key === 'skinWeight') buf.setXY(i, 1 - flex[j], flex[j])
      else buf.copyAt(i, palms.attributes[key], j)
    }
    result.setAttribute(key, buf)
  }
  result.setIndex(indices.map((i) => remap.get(i)).concat(near.map((i) => i + body.length)))
  result.userData.fieldHands = { start: indices.length, indices: far.map((i) => i + body.length) }
  return result
}
