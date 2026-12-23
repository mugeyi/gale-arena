import { step } from './sim.js'
import { applyFrame } from './match-frames.js'

// A short bounded lead hides worker latency, including at accelerated playback.
// The UI clock alone decides when to consume a tick. A late frame is discarded
// after the same kernel has supplied that tick locally.
export function matchRunner() {
  const lead = 8
  const ready = new Map()
  let worker, current, requested, received
  function stop() {
    worker?.terminate()
    worker = current = null
    ready.clear()
  }
  function start(b) {
    if (current === b || b.result) return
    stop()
    if (typeof Worker === 'undefined') return
    try {
      const source = new Worker(new URL('./match-worker.js', import.meta.url), { type: 'module' })
      worker = source
      current = b
      received = b.tick
      requested = b.tick + lead
      source.onmessage = ({ data }) => {
        if (source !== worker) return
        received = data.state.tick
        if (received > b.tick) ready.set(received, data)
      }
      source.onerror = source.onmessageerror = () => {
        if (source === worker) stop()
      }
      source.postMessage({ battle: b, until: requested })
    } catch {
      stop()
    }
  }
  function advance(b) {
    if (b !== current || b.result) return step(b)
    const tick = b.tick + 1
    const frame = ready.get(tick)
    ready.delete(tick)
    if (!frame || !applyFrame(b, frame)) step(b)
    if (b.result || b.tick - received > 3 * lead) stop()
    else if (requested - b.tick <= lead / 2 && received >= requested - lead / 2) {
      requested = b.tick + lead
      worker.postMessage({ until: requested })
    }
  }
  return { start, stop, advance }
}
