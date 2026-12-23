// Only render-time skinning crosses the thread boundary. The main thread
// owns all bone objects and finishes IK, contacts and attachment transforms.
export function skinStream() {
  if (!globalThis.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined' ||
      typeof Worker === 'undefined' || navigator.hardwareConcurrency < 4) return null
  const capacity = 200, stride = 72 * 16
  const status = new Int32Array(new SharedArrayBuffer((capacity + 1) * 4))
  const input = new Float64Array(new SharedArrayBuffer(capacity * stride * 8))
  const output = new Float32Array(new SharedArrayBuffer(capacity * stride * 4))
  // Cache views, never their contents. A row may change rig on camera cuts.
  const views = new Map()
  const bindings = new Map(), rigs = new WeakMap(), rows = new Map()
  let worker, sent = 0, active = false
  function disable() {
    worker?.terminate()
    worker = null
    active = false
  }
  try {
    worker = new Worker(new URL('./skin-worker.js', import.meta.url), { type: 'module' })
    worker.onerror = worker.onmessageerror = disable
    worker.postMessage({ input, output, status })
  } catch {
    disable()
    return null
  }
  function flush() {
    if (!active || sent === rows.size) return
    worker.postMessage({ start: sent, end: rows.size, stride })
    sent = rows.size
  }
  return {
    begin() {
      rows.clear()
      // Do not recycle a single byte until the previous frame has drained.
      active = !!worker && Atomics.load(status, 0) === sent
      if (active) {
        Atomics.store(status, 0, 0)
        sent = 0
      }
    },
    submit(skeleton) {
      if (!active || rows.has(skeleton) || rows.size >= capacity || skeleton.bones.length * 16 > stride) return
      let rig = rigs.get(skeleton)
      if (!rig) {
        const inverses = skeleton.boneInverses
        if (!bindings.has(inverses)) {
          const bind = new Float64Array(inverses.length * 16)
          inverses.forEach((m, i) => m.toArray(bind, i * 16))
          bindings.set(inverses, bindings.size)
          worker.postMessage({ bind }, [bind.buffer])
        }
        rig = { layout: bindings.get(inverses), matrices: skeleton.bones.map(b => b.matrixWorld.elements) }
        rigs.set(skeleton, rig)
      }
      const row = rows.size
      rows.set(skeleton, row)
      // Matrix4.elements is a regular JS array. Copy columns directly to
      // avoid a typed-array conversion call for every single joint.
      for (let i = 0, p = row * stride; i < rig.matrices.length; i++, p += 16) {
        const m = rig.matrices[i]
        for (let k = 0; k < 16; k += 4) {
          input[p+k] = m[k]
          input[p+k+1] = m[k+1]
          input[p+k+2] = m[k+2]
          input[p+k+3] = m[k+3]
        }
      }
      Atomics.store(status, row + 1, rig.layout)
      if (rows.size - sent >= 24) flush()
    },
    flush,
    read(skeleton) {
      const row = rows.get(skeleton)
      if (row === undefined || !active || row >= Atomics.load(status, 0)) return false
      const size = skeleton.bones.length * 16
      const key = row * (stride + 1) + size
      let view = views.get(key)
      if (!view) {
        view = output.subarray(row * stride, row * stride + size)
        views.set(key, view)
      }
      skeleton.boneMatrices.set(view)
      if (skeleton.boneTexture) skeleton.boneTexture.needsUpdate = true
      return true
    },
  }
}
