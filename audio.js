// Local, synthesised effects. Frames and audio never advance the match.
export function soundscape(button, camera) {
  let ac,
    bus,
    noise,
    enabled = false,
    audible = false,
    previous = null,
    cursor = 0,
    lastHoof = 0,
    count = 0
  function setup() {
    ac = new AudioContext()
    bus = ac.createGain()
    bus.gain.value = 0
    const limiter = ac.createDynamicsCompressor()
    limiter.threshold.value = -16
    bus.connect(limiter).connect(ac.destination)
    noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    const air = ac.createBufferSource(),
      filter = ac.createBiquadFilter(),
      gain = ac.createGain()
    air.buffer = noise
    air.loop = true
    filter.type = 'lowpass'
    filter.frequency.value = 480
    gain.gain.value = 0.16
    air.connect(filter).connect(gain).connect(bus)
    air.start()
  }
  button.onclick = async () => {
    if (!ac) setup()
    enabled = !enabled
    if (enabled) await ac.resume()
    button.setAttribute('aria-pressed', String(enabled))
  }
  function voice(u, hz, duration, volume, offset = 0, noisy = false) {
    let now = ac.currentTime + offset
    const dx = u.x - camera.position.x,
      dz = u.z - camera.position.z
    const dist = Math.hypot(dx, dz, camera.position.y - 1)
    const pan = ac.createStereoPanner(),
      g = ac.createGain()
    pan.pan.value = Math.max(
      -1,
      Math.min(
        1,
        (camera.matrixWorld.elements[0] * dx + camera.matrixWorld.elements[2] * dz) /
          Math.max(4, dist * 0.72),
      ),
    )
    g.gain.setValueAtTime(0.0001, now)
    g.gain.exponentialRampToValueAtTime(volume / (1 + dist * 0.083), now + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    g.connect(pan).connect(bus)
    let src
    if (noisy) {
      src = ac.createBufferSource()
      src.buffer = noise
      const f = ac.createBiquadFilter()
      f.type = 'bandpass'
      f.frequency.value = hz
      f.Q.value = 1
      src.connect(f).connect(g)
      src.start(now, now % 2)
    } else {
      src = ac.createOscillator()
      src.frequency.setValueAtTime(hz, now)
      src.frequency.exponentialRampToValueAtTime(hz * (hz < 500 ? 0.44 : 0.935), now + duration)
      src.connect(g)
      src.start(now)
    }
    src.stop(now + duration + 0.01)
    count++
  }
  function update(b, running, poseTime = b.tick) {
    if (!ac) return
    let play = enabled && running && !document.hidden
    if (play !== audible) {
      audible = play
      bus.gain.setTargetAtTime(play ? 0.46 : 0, ac.currentTime, 0.015)
    }
    // At quarter speed the visible pose can lag by nearly 200 ms.
    let through = b.events.length
    while (through && b.events[through - 1][0] > poseTime) through--
    if (!play || b !== previous || cursor > through) {
      previous = b
      cursor = through
      return
    }
    for (let e of b.events
      .slice(cursor, through)
      .filter((e) => e[4] || e[7] || e[1] === 'fire' || e[1] === 'mount-down')
      .slice(-4)) {
      const [, k, id, target] = e,
        u = b.units[k === 'fire' || k === 'mount-down' ? id : target]
      if (k === 'mount-down') {
        voice(u, 104, 0.38, 0.26, 0.38)
        voice(u, 310, 0.41, 0.33, 0.38, true)
      } else if (e[7]) {
        voice(u, 135, 0.21, 0.29)
        voice(u, 435, 0.17, 0.26, 0, true)
      } else if (k === 'fire') voice(u, 2800, 0.25, 0.22, 0, true)
      else {
        const f = 920 + ((id * 211) % 730)
        voice(u, 160, 0.15, 0.23)
        voice(u, 640, 0.14, 0.35, 0, true)
        if (!k.includes('arrow')) {
          voice(u, f, 0.29, 0.085)
          voice(u, 1.68 * f, 0.18, 0.048)
        }
      }
    }
    cursor = through
    if (ac.currentTime - lastHoof > 0.24) {
      let closest = null,
        d = Infinity
      for (let u of b.units)
        if (u.hp && (u.mounted ?? u.k >= 3) && u.speed > 1) {
          let r = Math.hypot(camera.position.x - u.x, camera.position.z - u.z)
          if (r < d) {
            d = r
            closest = u
          }
        }
      if (closest) {
        lastHoof = ac.currentTime
        for (let a of [0, 0.096]) {
          voice(closest, 125 + a * 280, 0.11, 0.27, a)
          voice(closest, 520, 0.083, 0.37, a, true)
        }
      }
    }
  }
  return {
    update,
    get voices() {
      return count
    },
    get audible() {
      return audible
    },
  }
}
