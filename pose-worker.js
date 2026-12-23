// Module workers do not inherit the page's import map.
import { Quaternion } from '/node_modules/three/build/three.core.js'
import { poseKernel } from './pose-kernel.js'
import { inputs, outputs } from './pose-queue.js'

const { sample, blend } = poseKernel(Quaternion)
const banks = []
let input, output, done
self.onmessage = ({ data }) => {
  if (data.input) {
    ;({ input, output, done } = data)
    return
  }
  if (data.clips) {
    for (const layer of data.layers) {
      layer.out = new Float64Array(layer.size)
      layer.tmp = new Float64Array(layer.size)
    }
    banks.push(data)
    return
  }
  for (let row = data.start; row < data.end; row++) {
    let p = row * inputs
    const { clips, layers } = banks[input[p++]]
    const n = input[p++]
    for (const layer of layers) layer.weight = 0
    for (let i = 0; i < n; i++) {
      const clip = clips[input[p++]], phase = input[p++], w = input[p++]
      if (w <= 0) continue
      const b = layers[clip.layer]
      sample(clip, phase * clip.duration, b.weight ? b.tmp : b.out)
      const total = b.weight + w
      if (b.weight) blend(b.out, b.tmp, w / total, b.position, b.end)
      b.weight = total
    }
    let offset = row * outputs + 2
    for (let i = 0; i < layers.length; i++) {
      const b = layers[i]
      output[row * outputs + i] = b.weight
      output.set(b.out, offset)
      offset += b.size
    }
  }
  Atomics.store(done, 0, data.end)
}
