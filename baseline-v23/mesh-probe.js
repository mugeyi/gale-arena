// Inspect actual Float32 instance matrices in Node without drawing GPU pixels.
// Apply the same read-only instrumentation to each renderer, including the frozen v20.
import * as T from 'three'
import { registerHooks } from 'node:module'
import { ground } from './sim.js'
export async function probe(version = 'now') {
  const folder = version === 'now' ? './' : './baseline-' + version + '/'
  const file = new URL(folder + 'art.js', import.meta.url)
  const hooks =
    version === 'v20'
      ? registerHooks({
          resolve(specifier, ctx, next) {
            if (ctx.parentURL === file.href && specifier === './sim.js')
              return { url: new URL('./sim.js', import.meta.url).href, shortCircuit: true }
            return next(specifier, ctx)
          },
          load(url, ctx, next) {
            const r = next(url, ctx)
            if (url === file.href) {
              const src = String(r.source)
              if (!src.includes('mesh.setColorAt(mesh.count++, col)')) throw Error('renderer has changed')
              r.source = src.replace(
                'mesh.setColorAt(mesh.count++, col)',
                'mesh.name=name;mesh.setColorAt(mesh.count++, col)',
              )
            }
            return r
          },
        })
      : null
  const { soldiers } = await import(file.href)
  hooks?.deregister()
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(40, 1.33, 0.02, 250)
  const draw = soldiers(scene)
  return (b, t, id = 0, near = true, settle = 0) => {
    // Keep ID indexing and impact lookup intact. An ordered subset also
    // lets the contact audit measure the actor against their actual foe.
    const ids = Array.isArray(id) ? id : [id]
    const u = b.units[ids[0]] ?? b.units[0],
      units = b.units.slice()
    if (id !== -1)
      units[Symbol.iterator] = function* () {
        for (const i of ids) yield b.units[i]
      }
    camera.position.set(u.x, ground(u.x, u.z) + 1.7, u.z + 6)
    camera.lookAt(u.x, camera.position.y, u.z)
    draw({ ...b, units }, t, settle, camera, near)
    const parts = {}
    for (const mesh of scene.children)
      if (mesh.isInstancedMesh && mesh.count) {
        const list = (parts[mesh.name] = [])
        for (let i = 0; i < mesh.count; i++) {
          const m = new T.Matrix4()
          mesh.getMatrixAt(i, m)
          list.push(m)
        }
      }
    return parts
  }
}
const V = T.Vector3
export const point = (m, x = 0, y = 0, z = 0) => new V(x, y, z).applyMatrix4(m)
export function measure(b, t, parts, id = 0) {
  const u = b.units[id],
    k = u.k,
    pole = k === 1 || k === 3
  const f = Math.max(0, Math.min(1, t - b.tick + 1))
  const anchor = new V(T.MathUtils.lerp(u.px ?? u.x, u.x, f), 0, T.MathUtils.lerp(u.pz ?? u.z, u.z, f))
  anchor.y = ground(anchor.x, anchor.z)
  const gear = parts['gear' + k + '1'][0]
  const glove = parts.fingers1?.[0] ?? parts.hand[1]
  const off = parts['fingers-1']?.[0] ?? parts.hand[0]
  const palm = point(glove),
    local = gear.clone().invert()
  const handle = palm.clone().applyMatrix4(local)
  const left = point(off).applyMatrix4(local)
  const tip = pole ? point(gear, 0, k === 1 ? 2.361 : 2.811) : point(gear, 0.152, 0.933)
  const boneLengths = parts.arm0.concat(parts.arm1).map((m) => new V().setFromMatrixColumn(m, 1).length())
  return {
    t,
    handle: handle.toArray(),
    off: left.toArray(),
    tip: tip.sub(anchor).toArray(),
    palm: palm.sub(anchor).toArray(),
    elbow: point(parts.arm1[1]).sub(anchor).toArray(),
    shoulder: point(parts.arm0[1]).sub(anchor).toArray(),
    upper: boneLengths[1],
    fore: boneLengths[3],
    rightEnd: point(parts.arm1[1], 0, 1).distanceTo(point(glove)),
    gear: gear.elements.slice(0, 12),
  }
}
