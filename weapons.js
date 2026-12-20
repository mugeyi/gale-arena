import meshes from './weapons-data.js'
import { appendMesh } from './soldier.js'

// The holder supplies the transform. Both detail levels have identical sockets.
export function weapon(model, name, fine = true) {
  model.weapon = true
  const key = name + Number(fine)
  appendMesh(model, 'weapon-' + key, meshes[key], 10000)
}

// Keep the renderer's instancing and dismount fade. Only the metal faces
// sample this analytic approximation to the pass's sky and earth.
export function weaponFinish(base) {
  const mat = base.clone()
  mat.customProgramCacheKey = () => 'weapons-v4'
  mat.onBeforeCompile = (shader) => {
    base.onBeforeCompile(shader)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 viewRay = normalize(vViewPosition);
      vec3 reflected = inverseTransformDirection(reflect(-viewRay,normal), viewMatrix);
      float horizon = exp(-abs(reflected.y - .12)*6.);
      float rim = pow(1.-abs(dot(viewRay, normal)), 3.);
      vec3 sky = mix(vec3(.22,.18,.13),vec3(.53,.64,.77),smoothstep(-.05,.22,reflected.y));
      outgoingLight += metal * diffuseColor.rgb * (sky + horizon*.52 + rim*.47);
      #include <opaque_fragment>`,
    )
  }
  return mat
}
