// The worker and synchronous path must use identical interpolation and sum order.
export function poseKernel(Quaternion) {
  function sample(clip, time, out) {
    out.set(clip.initial)
    for (const { times, tracks } of clip.groups) {
      let lo = 0,
        hi = times.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (times[mid] <= time) lo = mid + 1
        else hi = mid
      }
      const clamp = lo === 0 || lo === times.length
      const index = Math.max(0, lo - 1)
      const f = clamp ? 0 : (time - times[index]) / (times[lo] - times[index])
      for (const { offset, values, size, discrete } of tracks) {
        const k = index * size
        if (clamp || discrete) {
          for (let j = 0; j < size; j++) out[offset + j] = values[k + j]
        } else if (size === 4) {
          Quaternion.slerpFlat(out, offset, values, k, values, k + 4, f)
        } else {
          for (let j = 0; j < 3; j++) out[offset + j] = values[k + j] * (1 - f) + values[k + j + 3] * f
        }
      }
    }
  }

  function blend(out, src, f, position, end = position + 4) {
    for (let i = 0; i < out.length; i += 4) {
      if (i >= position && i < end) {
        for (let j = i; j < i + 3; j++) out[j] = out[j] * (1 - f) + src[j] * f
      } else Quaternion.slerpFlat(out, i, out, i, src, i, f)
    }
  }
  return { sample, blend }
}
