import meshes from './soldier-data.js'

// Decode once per part, then append to the existing skinned or instanced batch.
// R > 1.5 selects the team dye. B > 1.5 selects the metal shader.
const parts = new Map()
const linear = Array.from({ length: 256 }, (_, i) =>
  i < 11 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
)
function decode(source, scale, palette) {
  const bytes = Uint8Array.from(atob(source), (x) => x.charCodeAt(0))
  const b = new DataView(bytes.buffer)
  const count = b.getUint16(0, true)
  const p = [],
    n = [],
    c = [],
    indices = []
  let j = 2
  for (let i = 0; i < count; i++, j += 13) {
    for (let d = 0; d < 3; d++) {
      p.push(b.getInt16(j + 2 * d, true) / scale)
      n.push(b.getInt8(j + 6 + d) / 127)
    }
    const tag = bytes[j + 12]
    if (tag === 2) c.push(2, 0, 0)
    else if (tag >= 4) {
      for (let d = 0; d < 3; d++) c.push(Math.min(1, linear[bytes[j + 9 + d]] * palette[tag][d]))
    } else
      c.push(
        linear[bytes[j + 9]],
        linear[bytes[j + 10]] - (tag === 3 ? 2 : 0),
        linear[bytes[j + 11]] + (tag === 1 ? 2 : 0),
      )
  }
  for (; j < bytes.length; j += 2) indices.push(b.getUint16(j, true))
  return { p, n, c, indices }
}

export function dress(model, name, near) {
  const key = name + Number(near)
  appendMesh(model, key, meshes[key], 20000)
}

export function appendMesh(model, key, source, scale, palette) {
  if (!parts.has(key)) parts.set(key, decode(source, scale, palette))
  const { p, n, c, indices } = parts.get(key)
  const base = model.p.length / 3
  model.p.push(...p)
  model.n.push(...n)
  model.c.push(...c)
  for (const i of indices) model.i.push(base + i)
}
