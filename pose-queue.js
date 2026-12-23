// One producer and one FIFO worker. Rows are never recycled while a previous
// batch is still running. The main thread can always use its own sampler.
export const inputs = 2 + 3 * 24, outputs = 2 + 512
export function poseQueue() {
  if (!globalThis.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined' ||
      typeof Worker === 'undefined' || navigator.hardwareConcurrency < 6) return null
  const capacity = 200
  const input = new Float64Array(new SharedArrayBuffer(capacity * inputs * 8))
  const output = new Float64Array(new SharedArrayBuffer(capacity * outputs * 8))
  const done = new Int32Array(new SharedArrayBuffer(4))
  const banks = new Map()
  let worker, sent = 0, count = 0, active = false
  function disable() {
    active = false
    worker?.terminate()
    worker = null
  }
  try {
    worker = new Worker(new URL('./pose-worker.js', import.meta.url), { type: 'module' })
    worker.onerror = worker.onmessageerror = disable
    worker.postMessage({ input, output, done })
  } catch {
    disable()
    return null
  }
  function flush() {
    if (!active || count === sent) return
    worker.postMessage({ start: sent, end: count })
    sent = count
  }
  const views = new Map()
  const jobs = Array.from({ length: capacity }, (_, row) => ({
    read(targets, layers) {
      if (!active || row >= Atomics.load(done, 0)) return false
      let start = row * outputs + 2
      for (let i = 0; i < targets.length; i++) {
        const end = start + targets[i].length
        if (layers) layers[i].weight = output[row * outputs + i]
        // An absent layer keeps its own previous buffer for rest blending.
        if (!layers || layers[i].weight) {
          // Reuse typed-array views across frames even as the roster changes.
          const key = start * outputs + targets[i].length
          let view = views.get(key)
          if (!view) {
            view = output.subarray(start, end)
            views.set(key, view)
          }
          targets[i].set(view)
        }
        start = end
      }
      return true
    },
  }))
  return {
    begin() {
      active = !!worker && Atomics.load(done, 0) === sent
      if (active) {
        Atomics.store(done, 0, 0)
        count = sent = 0
      }
      return active
    },
    flush,
    submit(bank, rows, horse) {
      if (!active || count >= capacity || rows.length * 3 + 2 > inputs || bank.size + 2 > outputs) return
      if (!banks.has(bank)) {
        const { clips, layers } = bank
        worker.postMessage({ clips, layers })
        banks.set(bank, banks.size)
      }
      let p = count * inputs
      input[p++] = banks.get(bank)
      input[p++] = rows.length
      for (const row of rows) {
        input[p++] = bank.ids.get(horse ? row.getClip() : row[0])
        input[p++] = horse ? row.time : row[1]
        input[p++] = horse ? row.getEffectiveWeight() : row[2]
      }
      const job = jobs[count++]
      if (count - sent >= 16) flush()
      return job
    },
  }
}
