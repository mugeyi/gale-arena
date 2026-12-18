// Orthographic side views. Count frontmost triangles of each proximal limb
// region, including occlusion by tack and other meshes. Units are pixels at 160 px/m.
import * as T from 'three'
export function silhouette(scene) {
  const w = 640,
    h = 300,
    depth = new Float32Array(w * h),
    labels = new Uint8Array(w * h)
  const names = ['UpperFL', 'UpperHL', 'ElbowFL', 'StifleHL', 'UpperFR', 'UpperHR', 'ElbowFR', 'StifleHR']
  const meshes = []
  scene.traverse((m) => {
    if (!m.isSkinnedMesh) return
    const { position, skinIndex, skinWeight } = m.geometry.attributes
    const ids = Array.from({ length: position.count }, (_, i) => {
      if (!/^(fore|hind|Coat)/.test(m.name)) return 0
      let best = -1,
        label = 0
      for (let j = 0; j < 4; j++) {
        const weight = skinWeight.getComponent(i, j)
        if (weight > best) {
          best = weight
          label = names.indexOf(m.skeleton.bones[skinIndex.getComponent(i, j)].name) + 1
        }
      }
      return label
    })
    meshes.push({ m, ids, points: ids.map(() => new T.Vector3()), idx: m.geometry.index.array })
  })
  const min = Object.fromEntries(names.map((n) => [n, Infinity]))
  let frame9
  function sample(frame) {
    for (const { m, points } of meshes)
      for (const [i, p] of points.entries()) {
        m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld)
        p.x = 320 + p.x * 160
        p.y *= 160
      }
    for (const side of [1, -1]) {
      depth.fill(-Infinity)
      labels.fill(0)
      for (const { points, ids, idx } of meshes)
        for (let i = 0; i < idx.length; i += 3) {
          const ia = idx[i],
            ib = idx[i + 1],
            ic = idx[i + 2],
            a = points[ia],
            b = points[ib],
            c = points[ic]
          const left = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x))),
            right = Math.min(w - 1, Math.max(a.x, b.x, c.x))
          const low = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y))),
            high = Math.min(h - 1, Math.max(a.y, b.y, c.y))
          const dx = b.x - a.x,
            dy = b.y - a.y,
            ex = c.x - a.x,
            ey = c.y - a.y,
            det = dx * ey - dy * ex
          if (Math.abs(det) < 1e-8) continue
          for (let y = low; y <= high; y++)
            for (let x = left; x <= right; x++) {
              const u = ((x - a.x) * ey - (y - a.y) * ex) / det,
                v = ((y - a.y) * dx - (x - a.x) * dy) / det,
                t = 1 - u - v
              if (u < 0 || v < 0 || t < 0) continue
              const d = side * (t * a.z + u * b.z + v * c.z),
                p = y * w + x
              if (d > depth[p]) {
                depth[p] = d
                labels[p] = ids[t > u && t > v ? ia : u > v ? ib : ic]
              }
            }
        }
      const count = new Uint32Array(9)
      for (const id of labels) count[id]++
      for (let j = 0; j < names.length; j++)
        if (side > 0 === j >= 4) {
          const name = names[j]
          min[name] = Math.min(min[name], count[j + 1])
          if (frame === 9) {
            frame9 ??= {}
            frame9[name] = count[j + 1]
          }
        }
    }
  }
  return { sample, report: () => ({ min, frame9 }) }
}
