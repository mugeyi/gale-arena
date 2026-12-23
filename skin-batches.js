import * as T from 'three'

// One texture row per visible skin. Keep the CPU-computed matrices (including
// each camera's model-view product) in the same precision as Three's uniforms.
const width = 320
const stride = width * 4
const header = 5
const identity = new T.Matrix4()
const skin = `
#define USE_SKINNING
attribute vec4 skinIndex;
attribute vec4 skinWeight;
attribute float poseRow;
uniform highp sampler2D poses;
mat4 readPose(int i) {
  ivec2 p = ivec2(i * 4, int(poseRow));
  return mat4(texelFetch(poses,p,0), texelFetch(poses,p+ivec2(1,0),0),
              texelFetch(poses,p+ivec2(2,0),0), texelFetch(poses,p+ivec2(3,0),0));
}
mat4 getBoneMatrix(float i) { return readPose(int(i) + ${header}); }
`

function batchMaterial(source, poses, shadow = false) {
  const material = source.clone()
  material.customProgramCacheKey = () => 'pose-rows/' + source.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer)
    shader.uniforms.poses = poses
    shader.vertexShader = shader.vertexShader
      .replace('#include <skinning_pars_vertex>', skin)
      .replace('void main() {', `
        #define modelMatrix readPose(1)
        #define normalMatrix mat3(readPose(2))
        #define modelViewMatrix readPose(${shadow ? 4 : 3})
        void main() {
          const mat4 bindMatrix = mat4(1.0);
          mat4 bindMatrixInverse = readPose(0);
      `)
      .replace('#include <skinbase_vertex>', shadow ? '' : `
        mat4 boneMatX = getBoneMatrix(skinIndex.x);
        mat4 boneMatY = skinWeight.y == 0.0 ? mat4(0.0) : getBoneMatrix(skinIndex.y);
        mat4 boneMatZ = skinWeight.z == 0.0 ? mat4(0.0) : getBoneMatrix(skinIndex.z);
        mat4 boneMatW = skinWeight.w == 0.0 ? mat4(0.0) : getBoneMatrix(skinIndex.w);
      `)
    // Depth has no normal transform. Accumulate only the influences that
    // actually contribute, keeping Three's multiplication and sum order.
    if (shadow) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <skinning_vertex>', `
          vec4 skinVertex = vec4(transformed, 1.0);
          vec4 skinned = getBoneMatrix(skinIndex.x) * skinVertex * skinWeight.x;
          if (skinWeight.y != 0.0) skinned += getBoneMatrix(skinIndex.y) * skinVertex * skinWeight.y;
          if (skinWeight.z != 0.0) skinned += getBoneMatrix(skinIndex.z) * skinVertex * skinWeight.z;
          if (skinWeight.w != 0.0) skinned += getBoneMatrix(skinIndex.w) * skinVertex * skinWeight.w;
          transformed = (bindMatrixInverse * skinned).xyz;
        `)
    }
  }
  return material
}

export function skinBatches(scene, sun, stream, grass) {
  const poses = { value: null }
  const depth = batchMaterial(new T.MeshDepthMaterial({ colorWrite: false }), poses, true)
  const materials = new Map(), batches = new Map(), actors = new WeakMap()
  const mv = new T.Matrix4(), normal = new T.Matrix3(), packed = new T.Matrix4()
  const hidden = [], hiddenRoots = []
  const updated = new Set()
  let fadePrepared = false, grassPrepared = false

  // ANGLE can defer pipeline creation until a real draw. The opening
  // camera is above the grass cutoff. Warm one blade alongside the fading
  // mount before the first auto-cleared frame, with the same light setup.
  function prepare(renderer, camera, mesh) {
    const warmup = new T.Scene()
    warmup.matrixWorldAutoUpdate = false
    warmup.fog = scene.fog
    warmup.environment = scene.environment
    // Borrow references for this draw without reparenting any world object.
    warmup.children.push(...scene.children.filter(o => o.isLight))
    const original = mesh?.material
    const patch = !grassPrepared && grass?.visible && grass.children[0]
    const visible = patch?.visible, count = patch?.count, culled = patch?.frustumCulled
    try {
      if (mesh) {
        mesh.material = original.clone()
        mesh.material.transparent = true
        mesh.material.opacity = 0.5
        warmup.children.push(mesh)
      }
      if (patch) {
        patch.visible = true
        patch.count = 1
        patch.frustumCulled = false
        warmup.children.push(patch)
      }
      renderer.render(warmup, camera)
    } finally {
      if (mesh) mesh.material = original
      if (patch) {
        patch.visible = visible
        patch.count = count
        patch.frustumCulled = culled
      }
    }
    if (mesh) fadePrepared = true
    if (patch) grassPrepared = true
  }

  function batchFor(mesh) {
    const source = mesh.geometry
    let batch = batches.get(source)
    if (batch) return batch
    const g = new T.InstancedBufferGeometry()
    g.setIndex(source.index)
    for (const [name, attr] of Object.entries(source.attributes)) g.setAttribute(name, attr)
    g.setAttribute('poseRow', new T.InstancedBufferAttribute(new Float32Array(100), 1).setUsage(T.DynamicDrawUsage))
    g.instanceCount = 0
    const mat = mesh.material
    if (!materials.has(mat)) materials.set(mat, batchMaterial(mat, poses))
    batch = new T.Mesh(g, materials.get(mat))
    batch.name = 'Batch-' + mesh.name
    batch.frustumCulled = false
    batch.castShadow = batch.receiveShadow = true
    batch.customDepthMaterial = depth
    batch.visible = false
    scene.add(batch)
    batches.set(source, batch)
    return batch
  }

  function collect(mesh) {
    if (!mesh.visible || mesh.material.transparent || mesh.material.opacity !== 1 || !mesh.bindMatrix.equals(identity) ||
        mesh.skeleton.bones.length + header > width / 4) return
    const batch = batchFor(mesh)
    const g = batch.geometry
    if (g.instanceCount === g.attributes.poseRow.count || batch.material !== materials.get(mesh.material)) return
    const row = g.attributes.poseRow
    if (row.getX(g.instanceCount) !== hidden.length) {
      row.setX(g.instanceCount, hidden.length)
      batch.userData.rowsChanged = true
    }
    g.instanceCount++
    hidden.push(mesh)
    mesh.visible = false
  }

  return (renderer, camera) => {
    try {
      for (const root of scene.children) {
        if (!root.visible || !root.userData.posedWorld) continue
        let meshes = actors.get(root)
        if (!meshes) {
          meshes = []
          root.traverse(o => {
            if (o.isMesh || o.isLine || o.isPoints || o.isSprite) meshes.push(o)
          })
          actors.set(root, meshes)
        }
        // Fully batched rigs have no remaining draws. Skip walking their
        // bones again in both render passes. Fading mounts still render alone.
        let remaining = false
        for (const mesh of meshes) {
          if (!fadePrepared && mesh.name === 'Coat' && mesh.visible && renderer.autoClear) prepare(renderer, camera, mesh)
          if (mesh.isSkinnedMesh) collect(mesh)
          if (mesh.visible) remaining = true
        }
        if (!remaining) {
          hiddenRoots.push(root)
          root.visible = false
        }
      }
      if (!grassPrepared && grass?.visible && grass.children.length && renderer.autoClear) prepare(renderer, camera)
      if (hidden.length) {
        if (!poses.value || poses.value.image.height < hidden.length) {
          poses.value?.dispose()
          // WebGL2 float textures allow non-power-of-two dimensions. A
          // close-up just over 128 rows need not double every later upload.
          const height = Math.ceil(hidden.length / 32) * 32
          poses.value = new T.DataTexture(new Float32Array(height * stride), width, height, T.RGBAFormat, T.FloatType)
        }
        sun.shadow.updateMatrices(sun, camera)
        const data = poses.value.image.data
        for (let i = 0; i < hidden.length; i++) {
          const m = hidden[i], offset = i * stride
          m.bindMatrixInverse.toArray(data, offset)
          m.matrixWorld.toArray(data, offset + 16)
          mv.multiplyMatrices(camera.matrixWorldInverse, m.matrixWorld).toArray(data, offset + 48)
          packed.setFromMatrix3(normal.getNormalMatrix(mv)).toArray(data, offset + 32)
          mv.multiplyMatrices(sun.shadow.camera.matrixWorldInverse, m.matrixWorld).toArray(data, offset + 64)
          const skeleton = m.skeleton
          // Near armour and cloth may share one palette. Keep separate
          // per-mesh headers, but compute the skin only once per draw.
          if (!updated.has(skeleton)) {
            if (!stream?.read(skeleton)) skeleton.update()
            updated.add(skeleton)
          }
          const count = skeleton.bones.length * 16
          const bones = skeleton.boneMatrices
          data.set(bones.length === count ? bones : bones.subarray(0, count), offset + header * 16)
        }
        poses.value.needsUpdate = true
        for (const batch of batches.values()) {
          if (batch.geometry.instanceCount) {
            batch.visible = true
            if (batch.userData.rowsChanged) {
              batch.geometry.attributes.poseRow.needsUpdate = true
              batch.userData.rowsChanged = false
            }
          }
        }
      }
      renderer.render(scene, camera)
    } finally {
      // Keep probes, roster changes and actor logic on the original hierarchy.
      for (const m of hidden) m.visible = true
      for (const root of hiddenRoots) root.visible = true
      hiddenRoots.length = 0
      updated.clear()
      hidden.length = 0
      for (const batch of batches.values()) {
        batch.visible = false
        batch.geometry.instanceCount = 0
      }
    }
  }
}
