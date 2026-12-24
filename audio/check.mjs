// Exercise the actual local page. Tap only the game's output before speakers.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { evidence, hash, sha } from '../combat-acceptance/evidence.mjs'
import { sources } from '../source-inputs.js'
import { serve } from '../server.js'
import { startBattle, step, report } from '../sim.js'
import { clips } from './clips.js'
import { groups, stepCues, spatial } from './cues.js'

const b = startBattle(17)
const cues = []
while (!b.result) {
  step(b)
  stepCues(b, cues)
}
const expected = hash(report(b))
const byKind = Object.groupBy(cues, (c) => c.name)
// The gait sounds need visual interpolation. Check those on the page.
for (const [k, takes] of Object.entries(clips)) {
  if (!['hoof', 'step', 'harness', 'tack'].includes(k)) assert(byKind[k]?.length, k)
  assert(takes.length >= 2, k)
}
for (const { name, id, group } of cues) assert(clips[name] && b.units[id] && groups[group], name)
assert.equal(byKind.bow[0].tick, 209)
assert.equal(byKind.flyby[0].tick, 214)
assert.equal(byKind.pierce[0].tick, 220)
assert.equal(byKind.neigh[0].tick, 341)
for (const { from, to } of byKind.flyby) {
  assert(Number.isFinite(from.y + to.y) && Math.hypot(to.x - from.x, to.z - from.z) > 0)
}
// Compare a shaft catch, blade, pike and arrow at the same shield.
const contacts = []
stepCues(
  {
    tick: 7,
    arrows: [],
    units: [{ k: 0 }, { k: 1 }, { k: 0 }],
    notes: [
      { id: 1, code: 'shaft' },
      { id: 0, target: 2, code: 'bind' },
    ],
    events: [
      [7, 'strike-block', 0, 2, 8],
      [7, 'strike-block', 1, 2, 8],
      [7, 'arrow-block', 0, 2, 2],
      [7, 'cut-mount', 0, 2, 0, null, null, 9],
    ],
  },
  contacts,
)
assert.deepEqual(
  contacts.map((c) => c.name),
  ['shaft', 'guard', 'cut', 'shield', 'guard', 'clash'],
)
for (const c of byKind.hurt) {
  assert(
    b.events.some(
      ([t, k, , target, hp]) => t === c.tick && target === c.id && hp > 0 && !k.endsWith('-block'),
    ),
  )
}
const camera = { position: { x: 0, y: 1, z: 0 }, matrixWorld: { elements: [1, 0, 0] } }
const side = (x) => spatial(camera, { x, z: 2 })
assert(side(-3).pan < 0 && side(3).pan > 0 && side(3).volume > side(30).volume)
const ranges = Object.values(clips)
  .flat()
  .sort((a, b) => a[0] - b[0])
for (let i = 1; i < ranges.length; i++) assert(ranges[i - 1][0] + ranges[i - 1][1] < ranges[i][0])

mkdirSync('.experiments', { recursive: true })
const assets = ['pass', 'battle', 'victory', 'return', 'wind', 'field'].map(
  (k) => 'audio/' + k + '.ogg',
)
const save = evidence('audio', {
  seed: b.seed,
  plans: b.plans.map((p) => p.name),
  tick: b.tick,
  expected,
  sources: {
    ...sources(['main.js', 'server.js', 'audio/check.mjs']),
    ...Object.fromEntries(
      [...assets, 'index.html', 'style.css'].map((f) => [f, sha(readFileSync(f))]),
    ),
  },
})
const server = serve(0)
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port + '/'
let browser
const errors = [],
  levels = {},
  requests = []
try {
  for (const f of ['audio/check.mjs', 'audio/README.md', 'audio/test.ogg', 'audio/pass.wav'])
    assert.equal((await fetch(base + f)).status, 404)
  browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--enable-gpu', '--use-angle=d3d11'],
  })
  const page = await browser.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
    if (r.url().endsWith('.ogg'))
      requests.push([r.url().slice(base.length), r.headers()['content-type']])
  })
  await page.addInitScript(
    ({ mapping, ranges }) => {
      const connect = AudioNode.prototype.connect,
        start = AudioBufferSourceNode.prototype.start
      window.shots = []
      window.decoded = []
      window.loops = []
      const decode = AudioContext.prototype.decodeAudioData
      AudioContext.prototype.decodeAudioData = async function (bytes) {
        const buffer = await decode.call(this, bytes)
        const data = buffer.getChannelData(0)
        const peak = (v) => v.reduce((p, sample) => Math.max(p, Math.abs(sample)), 0)
        if (buffer.numberOfChannels === 1) {
          window.takes = ranges.map(([at, length]) => {
            const first = Math.round(at * buffer.sampleRate)
            const last = Math.round((at + length) * buffer.sampleRate)
            return peak(data.subarray(first, last))
          })
        }
        window.decoded.push({
          duration: buffer.duration,
          channels: buffer.numberOfChannels,
          peak: peak(data),
        })
        return buffer
      }
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.loop) {
          window.loops.push({
            duration: this.buffer.duration,
            offset: args[1],
            tick: game.battle.tick,
          })
        }
        if (!this.loop && args.length === 3) {
          window.shots.push({ name: mapping[args[1]], at: args[1], tick: game.battle.tick })
        }
        return start.apply(this, args)
      }
      AudioNode.prototype.connect = function (dest, ...args) {
        if (dest === this.context.destination) {
          const meter = this.context.createAnalyser()
          connect.call(this, meter)
          window.peak = () => {
            const v = new Float32Array(meter.fftSize)
            meter.getFloatTimeDomainData(v)
            return Math.max(...v.map(Math.abs))
          }
        }
        return connect.call(this, dest, ...args)
      }
    },
    {
      mapping: Object.fromEntries(
        Object.entries(clips).flatMap(([k, rows]) => rows.map(([t]) => [t, k])),
      ),
      ranges,
    },
  )
  await page.goto(base)
  await page.waitForFunction(() => !!window.game)
  await page.click('#quality')
  assert.equal(requests.length, 0)
  await page.click('#mixToggle')
  const layout = {}
  for (const width of [320, 375, 630, 681, 761, 801, 916, 981, 1031, 1101, 1251, 1440]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 820 })
    layout[width] = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect()
      const nav = box('nav'),
        left = box('.brand'),
        score = box('#score'),
        mix = box('#mix')
      return {
        gap: Math.round(
          Math.min(
            nav.left - left.right,
            score.bottom > nav.top ? nav.left - score.right : Infinity,
          ),
        ),
        right: Math.round(innerWidth - nav.right),
        mix: mix.width,
      }
    })
    if ([320, 375, 1440].includes(width)) save('mix-' + width + '.png', await page.screenshot())
  }
  console.log('Header and mixer', layout)
  for (const { gap, right, mix } of Object.values(layout)) assert(gap >= 0 && right >= 0 && mix > 0)
  const setVolume = (name, value) =>
    page.locator('#mix [name="' + name + '"]').evaluate((el, n) => {
      el.value = n
      el.dispatchEvent(new Event('input'))
      el.dispatchEvent(new Event('change'))
    }, value)
  const phase = async (name, sound = true) => {
    await page.waitForFunction(
      ([name, sound]) => game.audio.phase === name && (sound ? peak() > 0.002 : peak() < 0.0001),
      [name, sound],
      { timeout: 60000 },
    )
    levels[name] = await page.evaluate(() => peak())
  }
  await page.click('#mixMute')
  await phase('pass')
  const decoded = await page.evaluate(() => window.decoded)
  assert.equal(decoded.length, 6)
  assert(decoded.every((d) => d.peak > 0.05 && d.peak < 1))
  assert.equal(decoded.filter((d) => d.channels === 2).length, 5)
  const takes = await page.evaluate(() => window.takes)
  assert.equal(takes.length, ranges.length)
  assert(takes.every((p) => p > 0.1 && p < 1))
  const deployment = await page.evaluate(() => window.loops)
  assert.equal(deployment.length, 2)
  assert(deployment.every((loop) => loop.offset === 0))
  assert(decoded.some((d) => d.channels === 1 && d.duration >= ranges.at(-1)[0] + ranges.at(-1)[1]))
  assert.deepEqual(requests.map((r) => r[0]).sort(), assets.sort())
  assert(requests.every((r) => r[1] === 'audio/ogg'))
  await setVolume('music', 0)
  await setVolume('ambient', 0)
  await page.waitForTimeout(350)
  await phase('pass', false)
  await page.click('#mixReset')
  await phase('pass')
  assert.equal(await page.locator('#mix [name=music]').inputValue(), '60')
  await page.keyboard.press('Escape')
  const rate = (v) =>
    page
      .locator('#rates button')
      .getByText(v + '×', { exact: true })
      .click()
  await rate(4)
  await page.click('#play')
  await phase('battle')
  await page.waitForFunction(() => game.battle.tick > 508)
  await page.click('#play')
  await phase('quiet', false)
  const shots = await page.evaluate(() => window.shots)
  const counts = Object.fromEntries(
    Object.entries(Object.groupBy(shots, (x) => x.name)).map(([k, v]) => [k, v.length]),
  )
  console.log('Voices through first pause', counts)
  for (const k of [
    'hoof',
    'step',
    'tack',
    'harness',
    'bow',
    'flyby',
    'clash',
    'cry',
    'rally',
    'hurt',
  ])
    assert(counts[k], k)
  for (const [name, played] of Object.entries(Object.groupBy(shots, (x) => x.name))) {
    const recent = Math.floor(clips[name].length / 2)
    for (let i = 1; i < played.length; i++) {
      const prev = played.slice(Math.max(0, i - recent), i)
      assert(!prev.some((p) => p.at === played[i].at), name)
    }
  }
  const firstBattle = await page.evaluate(() => window.loops[2])
  assert(firstBattle.tick >= byKind.bow[0].tick && firstBattle.offset === 0)
  assert(deployment.every((loop) => loop.duration !== firstBattle.duration))
  await page.click('#inspect')
  const seek = (t) =>
    page.locator('#scrub').evaluate((s, t) => {
      s.value = t
      s.dispatchEvent(new Event('input'))
    }, t)
  await seek(201)
  await page.waitForTimeout(200)
  assert.equal(await page.evaluate(() => window.shots.length), shots.length)
  await rate(0.25)
  await page.click('#play')
  await phase('pass')
  await phase('battle')
  const firstBow = await page.evaluate(
    (n) => window.shots.slice(n).find((c) => c.name === 'bow'),
    shots.length,
  )
  // At quarter speed the pose shows tick 209 once the engine reaches 210.
  assert(firstBow.tick >= 210 && firstBow.tick <= 211)
  await page.waitForTimeout(250)
  await page.keyboard.press('m')
  await phase('quiet', false)
  await page.keyboard.press('m')
  await phase('battle')
  const resumed = await page.evaluate(() => window.loops.slice(-2))
  assert(resumed.some((loop) => loop.duration === firstBattle.duration && loop.offset > 0))
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await phase('quiet', false)
  await page.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await phase('battle')
  await page.click('#inspect')
  await rate(4)
  await page.waitForFunction(() => !!game.battle.result, null, { timeout: 180000 })
  await phase('victory')
  assert.equal(hash(await page.evaluate(() => game.report())), expected)
  await phase('quiet', false)
  await page.click('#stay')
  await page.click('#inspect')
  await seek(b.tick)
  await page.waitForTimeout(200)
  assert.equal(await page.evaluate(() => game.audio.audible), false)
  // Exercise the exact visible-time boundaries and a draw on the spectator alone.
  const transitions = await page.evaluate(() => {
    const preview = { tick: 0, events: [[1, 'fire', 0, 1]], units: [] }
    const phases = []
    for (const tick of [0, 1, 100, 101]) {
      preview.tick = tick
      game.audio.update(preview, true)
      phases.push(game.audio.phase)
    }
    preview.result = { winner: -1 }
    game.audio.update(preview, false)
    return [...phases, game.audio.phase]
  })
  assert.deepEqual(transitions, ['pass', 'battle', 'battle', 'pass', 'return'])
  await page.click('#mixToggle')
  await setVolume('voices', 39)
  await page.reload()
  await page.waitForFunction(() => !!window.game)
  assert.equal(await page.locator('#mix [name=voices]').inputValue(), '39')
  assert.equal(await page.getAttribute('#sound', 'aria-pressed'), 'false')
  assert.deepEqual(errors, [])
  save('results.json', {
    browser: browser.version(),
    layout,
    decoded,
    takes: { count: takes.length, minPeak: Math.min(...takes), maxPeak: Math.max(...takes) },
    deployment,
    firstBattle,
    resumed,
    levels,
    firstBow,
    counts,
    draw: transitions.at(-1),
    transitions,
    errors,
  })
  console.log('PASS audio, replay and final report', expected)
} finally {
  await browser?.close()
  server.close()
}
