import * as T from 'three'
import meshes, { kits } from './armour-data.js'
import { appendMesh } from './soldier.js'

// All positions use the unposed Uniform frame. Reuse the headgear draw slot
// and its skeleton so additional lames do not multiply the draw count.
const limb = {
  spauld: 'Upper',
  pauld: 'Upper',
  rerebrace: 'Upper',
  gauntlet: 'Hand',
  vambrace: 'Forearm',
  bracer: 'Forearm',
  couter: 'Forearm',
  tasset: 'Thigh',
  poleyn: 'Calf',
  greave: 'Calf',
}
function piece(model, name, near) {
  const key = name + Number(near)
  appendMesh(model, 'armour-' + key, meshes[key], 20000)
}

// Legacy poses (notably a surviving unseated rider) have a separate torso.
export function fieldKit(model, role, near) {
  for (const part of [...kits[role].slice(0, 3), 'mail']) piece(model, part, near)
}

function shell(slot, role, team, near) {
  const ids = new Map(slot.skeleton.bones.map((bone, index) => [bone.name, index]))
  const model = { p: [], n: [], c: [], i: [] }
  const skin = [],
    weights = [],
    metal = []
  const paint = new T.Color(team ? 0x254768 : 0x81292a)
  const bone = (name) => {
    if (!ids.has(name)) throw Error('Missing armour bone ' + name)
    return ids.get(name)
  }
  function attach(name, side = 0) {
    const start = model.p.length,
      indexStart = model.i.length
    piece(model, name, near)
    if (name === 'gauntlet' && side === -1) {
      for (let j = start + 2; j < model.p.length; j += 3) {
        model.p[j] *= -1
        model.n[j] *= -1
      }
      for (let i = indexStart; i < model.i.length; i += 3) {
        const tmp = model.i[i]
        model.i[i] = model.i[i + 1]
        model.i[i + 1] = tmp
      }
    }
    const joint = limb[name],
      suffix = side === 1 ? 'R' : 'L'
    for (let j = start; j < model.p.length; j += 3) {
      const y = model.p[j + 1]
      let first = 'Pelvis',
        second = first,
        w = 0
      if (joint) {
        model.p[j + 2] += side * (joint === 'Thigh' || joint === 'Calf' ? 0.121 : 0.245)
        first = joint + suffix
        if (joint === 'Upper') {
          second = 'Clavicle' + suffix
          w = 0.66 * T.MathUtils.smoothstep(y, 0.32, 0.49)
        } else if (name === 'couter' || name === 'poleyn') {
          second = (name === 'couter' ? 'Upper' : 'Thigh') + suffix
          w = T.MathUtils.smoothstep(y, name === 'couter' ? 0.048 : -0.52, name === 'couter' ? 0.171 : -0.368)
        }
      } else if (name === kits[role][0]) first = 'Head'
      else if (name === 'mail') {
        first = 'Thorax'
        second = 'Neck'
        w = T.MathUtils.smoothstep(y, 0.47, 0.55)
        const z = model.p[j + 2]
        if (Math.abs(z) > 0.12 && y < 0.49) {
          second = 'Clavicle' + (z > 0 ? 'R' : 'L')
          w = 0.72 * T.MathUtils.smoothstep(Math.abs(z), 0.12, 0.24)
        }
      } else if (name === kits[role][1]) {
        if (y < 0.16) {
          second = 'Lumbar'
          w = T.MathUtils.smoothstep(y, 0.09, 0.16)
        } else if (y < 0.27) {
          first = 'Lumbar'
          second = 'Spine'
          w = T.MathUtils.smoothstep(y, 0.16, 0.27)
        } else {
          first = 'Spine'
          second = 'Thorax'
          w = T.MathUtils.smoothstep(y, 0.27, 0.37)
        }
        const z = model.p[j + 2]
        if (y > 0.37 && Math.abs(z) > 0.12) {
          first = 'Thorax'
          second = 'Clavicle' + (z > 0 ? 'R' : 'L')
          w = 0.72 * T.MathUtils.smoothstep(Math.abs(z), 0.12, 0.24)
        }
      }
      skin.push(bone(first), bone(second), 0, 0)
      weights.push(1 - w, w, 0, 0)
      const alloy = model.c[j + 2] > 1.5
      if (alloy) model.c[j + 2] -= 2
      if (model.c[j] > 1.5) paint.toArray(model.c, j)
      metal.push(name === 'mail' && alloy ? 2 : Number(alloy))
    }
  }
  for (const name of [...kits[role], 'mail']) {
    if (limb[name]) {
      attach(name, -1)
      attach(name, 1)
    } else attach(name)
  }
  const g = new T.BufferGeometry()
  for (const [name, values, size] of [
    ['position', model.p, 3],
    ['normal', model.n, 3],
    ['color', model.c, 3],
    ['skinWeight', weights, 4],
    ['alloy', metal, 1],
  ]) {
    g.setAttribute(name, new T.Float32BufferAttribute(values, size))
  }
  g.setAttribute('skinIndex', new T.Uint16BufferAttribute(skin, 4))
  g.setIndex(model.i)
  return g
}
const finish = new T.MeshStandardMaterial({ vertexColors: true })
finish.customProgramCacheKey = () => 'field-armour-v3'
finish.onBeforeCompile = (shader) => {
  shader.vertexShader =
    'attribute float alloy; varying float vAlloy; varying vec3 vRest;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n vAlloy=alloy; vRest=position;',
    )
  shader.fragmentShader =
    'varying float vAlloy; varying vec3 vRest;\n' +
    shader.fragmentShader
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
    float sheet = step(.5,vAlloy);
    float mail = step(1.5,vAlloy);
    float fine = 1.-smoothstep(.001,.005,length(fwidth(vRest)));
    float rings=sin(870.*vRest.y)*sin(660.*(vRest.x+vRest.z)+sin(vRest.y*440.));
    diffuseColor.rgb *= 1.+fine*(mail*.46*rings+.045*sin(630.*vRest.y+sin(vRest.x*110.)));
    `,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.86,.31+.21*mail,sheet);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=.69*sheet;')
      .replace(
        '#include <opaque_fragment>',
        `
    vec3 refDir=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
    float sky=smoothstep(-.06,.18,refDir.y);
    vec3 bounce=mix(vec3(.19,.145,.095),vec3(.46,.6,.79),sky);
    float horizon=exp(-abs(refDir.y-.13)*7.);
    
    float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
    outgoingLight+=sheet*diffuseColor.rgb*(bounce+vec3(horizon*.47+rim*.58))*(1.-.68*mail);
    outgoingLight*=1.-.23*sheet;
    #include <opaque_fragment>`,
      )
}

// Only weld the distant uniform. Preserve the source attributes and original
// skin influences at each representative vertex, including the Mixamo clips.
function distant(source) {
  const { position: p, skinIndex } = source.attributes
  const hands = source.userData.fieldHands
  const cells = new Map(),
    remap = new Uint32Array(p.count)
  for (let i = 0; i < p.count; i++) {
    const step = p.getY(i) > 0.54 ? 0.014 : 0.019
    // Sleeves and fingers touch the hip in the bind pose on every uniform.
    // Never weld across the first skin joint, even without custom pike hands.
    const cell = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v / step)).join(',')
    const key = cell + '/' + skinIndex.getX(i)
    if (!cells.has(key)) cells.set(key, i)
    remap[i] = cells.get(key)
  }
  const idx = [],
    tri = source.index.array
  for (let i = 0; i < (hands?.start ?? tri.length); i += 3) {
    const a = remap[tri[i]],
      b = remap[tri[i + 1]],
      c = remap[tri[i + 2]]
    if (a !== b && b !== c && a !== c) idx.push(a, b, c)
  }
  const g = new T.BufferGeometry()
  for (const [k, v] of Object.entries(source.attributes)) g.setAttribute(k, v)
  g.setIndex(hands ? idx.concat(hands.indices) : idx)
  return g
}
// The helmet and Uniform share a bind frame. Compact only referenced vertices
// and submit a single character for each distant colour/role combination.
function combine(field, armour) {
  const g = new T.BufferGeometry()
  const ids = [...new Set(field.index.array)]
  const remap = new Map(ids.map((id, i) => [id, i]))
  const indices = Array.from(field.index.array, (i) => remap.get(i))
  for (const i of armour.index.array) indices.push(i + ids.length)
  g.setIndex(indices)
  for (const [name, part] of Object.entries(armour.attributes)) {
    const source = field.attributes[name]
    const size = part.itemSize
    const array = new part.array.constructor((ids.length + part.count) * size)
    if (source) {
      for (let i = 0; i < ids.length; i++) {
        for (let d = 0; d < size; d++) array[i * size + d] = source.getComponent(ids[i], d)
      }
    }
    array.set(part.array, ids.length * size)
    g.setAttribute(name, new T.BufferAttribute(array, size))
  }
  return g
}
const pools = new WeakMap()
export function equip(source, root, u) {
  if (!pools.has(source)) pools.set(source, new Map())
  const cache = pools.get(source)
  const uniform = root.getObjectByName('Uniform'),
    slot = root.getObjectByName('sallet1')
  const original = uniform.geometry,
    cloth = uniform.material
  const key = original
  if (!cache.has(key)) cache.set(key, distant(original))
  slot.visible = true
  root.getObjectByName('hood1').visible = false
  slot.material = finish
  let previous
  return (near) => {
    if (previous === near) return
    previous = near
    const id = [u.k, u.team, near].join('/')
    if (!cache.has(id)) {
      const parts = shell(slot, u.k, u.team, near)
      cache.set(id, near ? parts : combine(cache.get(key), parts))
    }
    slot.visible = near
    if (near) slot.geometry = cache.get(id)
    uniform.material = near ? cloth : finish
    uniform.geometry = near ? original : cache.get(id)
  }
}
