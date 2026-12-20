import * as T from 'three'

// Rest coordinates are in model space. Bones drive soft transitions at the neck, waist and tail.
const smooth = (x, a, b) => T.MathUtils.smoothstep(x, a, b)
export function rigPool(scene, baseMaterial) {
  const templates = new Map(),
    actors = new Map()
  function template(make, horse, col) {
    const geo = make()
    let ids = [],
      weights = []
    const p = geo.attributes.position,
      c = geo.attributes.color
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i)
      let pair, weight
      if (horse) {
        if (x < -0.8) {
          pair = [0, 3]
          weight = smooth(-x, 0.91, 1.12) * smooth(1.63 - y, 0, 0.38)
        } else if (y > 1.86 && x > 0.76) {
          pair = [1, 2]
          weight = smooth(x, 0.76, 1.08) * smooth(y, 1.86, 2)
          if (x > 1.23) weight = 1
        } else {
          pair = [0, 1]
          weight = smooth(x, 0.24, 0.84) * smooth(y, 1.31, 1.87)
          if (x > 1.3 && y > 1.65) {
            pair = [1, 2]
            weight = 1
          }
        }
      } else if (x < -0.28 && y < 0.48) {
        pair = [1, 3]
        weight = smooth(-x, 0.3, 0.76)
      } else if (y > 0.5 && x > -0.275 && y < 1.26) {
        pair = [1, 2]
        weight = smooth(y, 0.5, 0.63)
      } else {
        pair = [0, 1]
        weight = smooth(y, 0.02, 0.34)
      }
      ids.push(pair[0], pair[1], 0, 0)
      weights.push(1 - weight, weight, 0, 0)
      if (c.getX(i) > 1.5) c.setXYZ(i, col.r, col.g + (c.getY(i) > 1.5 ? 2 : 0), col.b)
    }
    geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(ids, 4))
    geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
    return geo
  }
  const mat = baseMaterial.clone()
  mat.customProgramCacheKey = () => 'skin-v3'
  mat.onBeforeCompile = (shader) => {
    baseMaterial.onBeforeCompile(shader)
    shader.vertexShader = shader.vertexShader.replace('color.r>1.5 ? instanceColor : ', '')
  }
  const finishes = [0.73, 1, 0.85, 1.13].map((value) => {
    const finish = mat.clone()
    finish.onBeforeCompile = mat.onBeforeCompile
    finish.customProgramCacheKey = mat.customProgramCacheKey
    finish.color.setRGB(value, value ** 1.12, value ** 1.24)
    return finish
  })
  function spawn(key, make, horse, col) {
    if (!templates.has(key)) templates.set(key, template(make, horse, col))
    const mesh = new T.SkinnedMesh(templates.get(key), mat)
    const [base, chest, head, tail] = Array.from({ length: 4 }, () => new T.Bone())
    mesh.add(base)
    base.add(chest)
    chest.add(head)
    ;(horse ? base : chest).add(tail)
    if (horse) {
      chest.position.set(0.51, 1.39, 0)
      head.position.set(0.48, 0.72, 0)
      tail.position.set(-0.9, 1.45, 0)
    } else {
      chest.position.set(0, 0.04, 0)
      head.position.set(0, 0.49, 0)
      tail.position.set(-0.22, 0.36, 0)
    }
    mesh.bind(new T.Skeleton([base, chest, head, tail]))
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    return { mesh, chest, head, tail }
  }
  function pose(u, horse, make, col, base, t, phase, power, hit, twist, upper, motion) {
    let key = [u.k, u.team, +horse, horse ? 0 : u.id % 3].join('-')
    if (!actors.has(key)) actors.set(key, [])
    let list = actors.get(key),
      actor = list.find((a) => !a.mesh.visible)
    if (!actor) {
      actor = spawn(key, make, horse, col)
      list.push(actor)
    }
    const { mesh, chest, head, tail } = actor
    mesh.material = finishes[u.k === 5 ? 1 : (u.idx * 7 + u.team) % 4]
    mesh.visible = true
    mesh.matrix.copy(base)
    mesh.matrixWorldNeedsUpdate = true
    if (u.dead) t = Math.min(t, u.dead + 12)
    const rest = Math.sin(0.095 * t + u.id * 2.4)
    if (horse) {
      chest.rotation.z = -0.09 * hit + 0.034 * rest + 0.076 * Math.sin(phase * 2 - 0.5) * power
      head.rotation.z = -0.04 * rest + 0.095 * Math.cos(phase * 2) * power
      const turn = T.MathUtils.clamp(Math.sin(u.a - (u.pa ?? u.a)) * 1.35, -0.17, 0.17)
      const crowd = motion?.tight ?? 0
      chest.rotation.x = 0.1 * crowd
      chest.rotation.z += 0.063 * crowd + 0.044 * (motion?.rebound ?? 0)
      chest.rotation.y = -turn * 0.42 + 0.135 * crowd
      head.rotation.y = -turn + 0.18 * crowd + 0.044 * Math.sin(t * 0.087 + u.id)
      tail.rotation.x = -turn + 0.18 * Math.sin(t * 0.17 + u.id)
      tail.rotation.z = -0.48 * power + 0.08 * rest - 0.084 * power * Math.sin(phase - 0.66)
    } else {
      if (upper) chest.rotation.copy(upper)
      else chest.rotation.set(0.022 * power * Math.cos(phase), twist, 0.017 * rest + 0.09 * hit)
      head.rotation.set(
        0.025 * rest - (motion?.roll ?? 0) * 0.53,
        -twist * (upper ? 0.84 : 0.64) -
          (motion?.hipYaw ?? 0) * 0.55 +
          0.053 * Math.cos(t * 0.081 + u.id) -
          0.065 * (motion?.watch ?? 0) -
          0.9 * (motion?.sight ?? 0),
        -0.02 - 0.08 * hit - 0.55 * (motion?.lean ?? 0) - 0.044 * (motion?.ready ?? 0),
      )
      tail.rotation.x = 0.068 * rest + 0.13 * power * Math.cos(phase)
    }
    return actor
  }
  return {
    pose,
    prepare(k, team, horse, make, col) {
      const key = [k, team, +horse, 0].join('-')
      if (!templates.has(key)) templates.set(key, template(make, horse, col))
    },
    begin() {
      for (const list of actors.values()) for (let a of list) a.mesh.visible = false
    },
  }
}

// Two-bone inverse kinematics. Keep elbow in the natural bend plane even near full extension.
export function armJoint(start, end, side, draw) {
  const s = new T.Vector3(...start),
    dir = new T.Vector3(...end).sub(s)
  const d = dir.length()
  dir.normalize()
  const pole = new T.Vector3(-0.48, -1 + draw * 0.83, side * (0.38 + draw * 0.54))
  pole.addScaledVector(dir, -pole.dot(dir)).normalize()
  return s
    .addScaledVector(dir, d * 0.5)
    .addScaledVector(pole, Math.sqrt(Math.max(0.0006, 0.302 ** 2 - (d * 0.5) ** 2)))
    .toArray()
}
