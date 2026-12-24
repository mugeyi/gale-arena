import { clips } from './audio/clips.js'
import { groups, footfalls, spatial, stepCues } from './audio/cues.js'

const tracks = ['pass', 'battle', 'wind', 'field', 'victory', 'return']
const labels = {
  pass: '隘口晨哨',
  battle: '勃艮第战鼓',
  victory: '军旗高扬',
  return: '暮色休兵',
  quiet: '已暂停',
}

function inCombat(events, pose) {
  // Five seconds of quiet before returning to the marching theme. A seek
  // can recover this state directly, without re-playing earlier sounds.
  for (let i = events.length - 1; i >= 0 && events[i][0] > pose - 100; i--) {
    const [tick, kind, , , injury, , , horse] = events[i]
    if (tick <= pose && (kind === 'fire' || injury || horse)) return true
  }
  return false
}

function mixer(button, toggle, change) {
  const mute = document.getElementById('mixMute'),
    status = document.getElementById('mixStatus'),
    sliders = document.querySelectorAll('#mix input')
  const levels = {}
  const key = 'gale-volume'
  let stored
  try {
    stored = JSON.parse(localStorage.getItem(key))
  } catch {
    // Storage can be disabled for local sites.
  }
  function set(slider, value) {
    slider.value = value
    slider.nextElementSibling.textContent = slider.value + '%'
    levels[slider.name] = slider.valueAsNumber
    change(slider.name, slider.valueAsNumber / 100)
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(levels))
    } catch {
      // Continue with the current tab's levels.
    }
  }
  for (const slider of sliders) {
    const value = stored?.[slider.name]
    set(slider, Number.isFinite(value) ? value : slider.defaultValue)
    slider.oninput = () => set(slider, slider.value)
    slider.onchange = save
  }
  document.getElementById('mixReset').onclick = () => {
    for (const slider of sliders) set(slider, slider.defaultValue)
    save()
  }
  button.onclick = mute.onclick = toggle
  return {
    levels,
    show(enabled, description) {
      button.setAttribute('aria-pressed', String(enabled))
      mute.textContent = enabled ? '静音' : '开启声音'
      status.textContent = description + ' · M'
      button.title = description + (enabled ? ' · 静音 (M)' : ' · 开启声音 (M)')
    },
  }
}

// Web Audio runs on its own clock. Nothing here advances or writes to a match.
export function soundscape(button, camera) {
  let ac,
    enabled = false,
    ready = false,
    previous,
    count = 0
  let phase = 'quiet',
    scoreGain,
    finishAt = 0
  const channels = {},
    buffers = {},
    loops = new Map(),
    offsets = new Map(),
    recentTakes = new Map()
  const active = new Set(),
    queue = [],
    cooldown = new Map()
  let move = footfalls(camera)
  const ui = mixer(button, toggle, (name, level) => {
    if (ac) channels[name].gain.setTargetAtTime(level, ac.currentTime, 0.012)
  })

  async function load(name) {
    const response = await fetch(new URL('./audio/' + name + '.ogg', import.meta.url))
    if (!response.ok) throw Error(name)
    buffers[name] = await ac.decodeAudioData(await response.arrayBuffer())
  }
  function setup() {
    ac = new AudioContext()
    const limiter = ac.createDynamicsCompressor(),
      out = ac.createGain()
    limiter.threshold.value = -12
    limiter.knee.value = 7
    limiter.ratio.value = 10
    limiter.attack.value = 0.003
    limiter.release.value = 0.22
    out.gain.value = 0.68
    limiter.connect(out).connect(ac.destination)
    for (const [name, level] of Object.entries(ui.levels)) {
      const node = (channels[name] = ac.createGain())
      node.gain.value = level / 100
      node.connect(limiter)
    }
    // Leave the user's volume control independent of momentary ducking.
    scoreGain = ac.createGain()
    scoreGain.connect(channels.music)
    // A missing take must not block the other channels or the spectator.
    Promise.allSettled(tracks.map(load)).then(() => {
      ready = true
      if (enabled) show()
    })
  }
  function show() {
    const missing = tracks.some((name) => !buffers[name])
    const text = !enabled
      ? '已静音'
      : !ready
        ? '加载中'
        : missing
          ? '部分声音未载入'
          : labels[phase]
    ui.show(enabled, text)
  }
  async function toggle() {
    enabled = !enabled
    if (!enabled) {
      silence()
      show()
      return
    }
    try {
      if (!ac) setup()
      show()
      await ac.resume()
    } catch {
      enabled = false
      silence()
      ui.show(false, '声音不可用')
    }
  }

  function source(name, channel, volume, position) {
    const node = ac.createBufferSource(),
      gain = ac.createGain()
    node.buffer = buffers[name]
    gain.gain.value = volume
    node.connect(gain)
    if (position) {
      const pan = ac.createStereoPanner(),
        filter = ac.createBiquadFilter()
      filter.frequency.value = position.cutoff
      pan.pan.value = position.pan
      if (position.endPan != null) {
        pan.pan.setValueAtTime(position.pan, ac.currentTime)
        pan.pan.linearRampToValueAtTime(position.endPan, ac.currentTime + 0.18)
      }
      gain.connect(filter).connect(pan).connect(channels[channel])
    } else gain.connect(channel === 'score' ? scoreGain : channels[channel])
    const voice = { node, gain: gain.gain }
    active.add(voice)
    node.onended = () => active.delete(voice)
    return voice
  }
  function fade(voice, seconds) {
    const t = ac.currentTime
    voice.gain.cancelScheduledValues(t)
    voice.gain.setTargetAtTime(0, t, seconds / 5)
    voice.node.stop(t + seconds)
  }
  function stopLoop(name, seconds) {
    const voice = loops.get(name)
    offsets.set(
      name,
      (voice.offset + Math.max(0, ac.currentTime - voice.start)) % buffers[name].duration,
    )
    loops.delete(name)
    if (seconds) fade(voice, seconds)
  }
  function silence() {
    queue.length = 0
    if (phase === 'quiet') return
    phase = 'quiet'
    // Save each cursor before fading the entire mix, including outgoing themes.
    for (const name of loops.keys()) stopLoop(name)
    scoreGain.gain.cancelScheduledValues(ac.currentTime)
    scoreGain.gain.setTargetAtTime(1, ac.currentTime, 0.06)
    for (const voice of active) fade(voice, 0.065)
    active.clear()
    cooldown.clear()
    move = footfalls(camera)
    show()
  }
  // requestAnimationFrame may stop entirely when a tab loses visibility.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) silence()
  })

  function score(next) {
    if (phase === next) return
    const t = ac.currentTime
    // Independent tempi. First contact starts the drum intro even after a
    // long deployment. Each theme subsequently resumes on its own clock.
    const theme = buffers[next] ? next : next === 'battle' ? 'pass' : 'battle'
    for (const name of loops.keys()) {
      if (name !== 'wind' && name !== theme) stopLoop(name, 0.84)
    }
    for (const name of [theme, 'wind']) {
      if (!buffers[name]) continue
      const wind = name === 'wind'
      if (!loops.has(name)) {
        const voice = source(name, wind ? 'ambient' : 'score', 0)
        voice.node.loop = true
        voice.start = t + 0.012
        voice.offset = offsets.get(name) ?? 0
        voice.node.start(voice.start, voice.offset)
        loops.set(name, voice)
      }
      const level = wind ? (next === 'battle' ? 0.13 : 0.27) : name === 'battle' ? 0.62 : 0.76
      loops.get(name).gain.setTargetAtTime(level, t, phase === 'quiet' ? 0.09 : 0.23)
    }
    phase = next
    show()
  }
  function finish(winner) {
    phase = winner === -1 ? 'return' : 'victory'
    for (const name of loops.keys()) stopLoop(name, 0.61)
    const track = buffers[phase]
    if (track) source(phase, 'music', 0.78).node.start(ac.currentTime + 0.18)
    finishAt = ac.currentTime + (track?.duration ?? 1) + 0.2
    show()
  }

  function take(name, tick, id) {
    const takes = clips[name]
    const recent = recentTakes.get(name) ?? []
    let index = ((tick * 31 + id * 17) >>> 0) % takes.length
    // A regular stride or attack can repeatedly select the same few takes.
    // Exclude the last half of the bank, without consulting simulation RNG.
    while (recent.includes(index)) index = (index + 1) % takes.length
    recent.push(index)
    if (recent.length > Math.floor(takes.length / 2)) recent.shift()
    recentTakes.set(name, recent)
    return takes[index]
  }

  function play(b, pose, following) {
    const t = ac.currentTime
    const due = []
    let pending = 0
    for (const cue of queue) {
      if (cue.tick > pose) {
        queue[pending++] = cue
        continue
      }
      const u = b.units[cue.id]
      cue.position = spatial(camera, cue.from ?? u)
      if (cue.to) cue.position.endPan = spatial(camera, cue.to).pan
      cue.rank = cue.position.volume + (u.id === following ? 2 : 0) + (u.k === 5 ? 0.35 : 0)
      due.push(cue)
    }
    queue.length = pending
    due.sort((a, b) => b.rank - a.rank)
    for (const { tick, name, group, gain, id, delay, position } of due) {
      if (active.size >= 24) break
      const [channel, interval] = groups[group]
      if (!ui.levels[channel] || t < cooldown.get(group)) continue
      if (channel === 'voices' && !['cry', 'rally'].includes(name) && t < cooldown.get('voice'))
        continue
      if (id !== following && (group === 'step' || group === 'hoof')) position.volume *= 0.8
      const [at, length] = take(name, tick, id)
      const volume = gain * position.volume * (id === following ? 1.18 : 1)
      const { node } = source('field', channel, volume, position)
      const pitch = ((id * 13 + tick) % 17) - 8
      node.playbackRate.value = 1 + pitch * (channel === 'voices' ? 0.006 : 0.009)
      node.start(t + delay, at, length)
      if (name === 'rally' || name === 'cry' || name === 'charge') {
        scoreGain.gain.cancelScheduledValues(t)
        scoreGain.gain.setTargetAtTime(0.68, t, 0.04)
        scoreGain.gain.setTargetAtTime(1, t + 0.8, 0.32)
      }
      cooldown.set(group, t + interval)
      if (channel === 'voices') cooldown.set('voice', t + (name === 'rally' ? 1.45 : 0.52))
      count++
    }
  }

  function update(b, running, pose = b.tick, following, deployment = false) {
    if (!enabled || !ready || document.hidden) return
    if (b !== previous) {
      silence()
      previous = b
      offsets.clear()
      recentTakes.clear()
    }
    const ending = phase === 'victory' || phase === 'return'
    if (b.result) {
      if (ending && ac.currentTime >= finishAt) silence()
      if (!ending && phase !== 'quiet') {
        play(b, pose, following)
        finish(b.result.winner)
      }
      return
    }
    if (!running && !deployment) return silence()
    score(inCombat(b.events, pose) ? 'battle' : 'pass')
    if (running && buffers.field) {
      move(b, pose, following, queue)
      play(b, pose, following)
    }
  }
  return {
    collect(b) {
      if (enabled && ready && buffers.field && !document.hidden) stepCues(b, queue)
    },
    update,
    get voices() {
      return count
    },
    get audible() {
      return phase !== 'quiet'
    },
    get phase() {
      return phase
    },
  }
}
