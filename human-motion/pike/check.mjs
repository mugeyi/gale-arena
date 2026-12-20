// Run at repository root after .work/pike1/live.mjs.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
const dir = '.work/pike1/'
const load = (f) => JSON.parse(fs.readFileSync(f))
const hash = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const read = async (f) =>
  (await new GLTFLoader().parseAsync(new Uint8Array(fs.readFileSync(f)).buffer, '')).animations
const asset = 'human-motion/arsenal/arsenal.glb'
const baseline = await read(dir + 'arsenal.glb'),
  current = await read(asset)
assert.equal(current.length, 30)
for (const c of current) {
  if (/^Act_(0[789]|1[0-3])$/.test(c.name)) continue
  const old = baseline.find((o) => o.name === c.name)
  assert.equal(c.tracks.length, old.tracks.length)
  for (const t of c.tracks) {
    const prior = old.tracks.find((o) => o.name === t.name)
    assert.deepEqual(t.times, prior.times)
    assert.deepEqual(t.values, prior.values)
  }
}
const meta = {
  format: 'jiangyi/pike-1',
  hz: 20,
  step: 0.25,
  unit: 'm',
  local: ['forward', 'up', 'right'],
  node: process.version,
  sources: Object.fromEntries(
    [
      asset,
      'human-motion/pike/pike.blend',
      'art.js',
      'company.js',
      'combat-clips.js',
      'pike-motion.js',
      'pike-guides.js',
      'pose-contact.js',
      'view-motion.js',
      'combat-lab/actors.js',
      'sim.js',
      dir + 'arsenal.glb',
    ].map((f) => [f, hash(f)]),
  ),
}
const fit = load('.experiments/fit-motion-1797674700648/poses.json'),
  flight = load('.experiments/flight-motion-1797676787630/poses.json')
meta.builds = [fit.build, flight.build]
const sources = load('.work/arsenal/cases.json')
const dist = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]))
const contacts = [],
  cases = {}
let frames = 0,
  gap = 0,
  lengthError = 0
for (const key of [
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
  '13',
  'short',
  'sideRoom',
  'offset',
  'tail',
  'ranks',
  'checked',
  'depthSet',
  'depthRide',
  'earlyWall',
  'loose',
]) {
  const rows = load(dir + 'new/' + key + '.json'),
    old = load(dir + 'old/' + key + '.json')
  const src = sources[key]
  const id = src?.id ?? { ranks: 6, checked: 3, depthSet: 6, depthRide: 6, earlyWall: 3, loose: 3 }[key] ?? 0
  const group = src ? 'game' : ['short', 'sideRoom', 'offset', 'tail', 'ranks'].includes(key) ? 'F' : 'G'
  assert.deepEqual(
    old.map((r) => r.t),
    rows.map((r) => r.t),
  )
  if (src) assert(rows.some((r) => r.actions[0][0] === 'Act_' + key + '/upper'))
  let jump = 0
  for (const [i, r] of rows.entries()) {
    const age = r.t - (r.end ?? -100)
    const active = r.actions[0][0]
    r.phase = /Act_1[02]/.test(active)
      ? 'guard'
      : age < -(r.pre ?? 0) || age > 10
        ? 'transition'
        : age < -3
          ? 'prepare'
          : age <= 0
            ? 'drive'
            : age < 3
              ? 'follow'
              : 'recover'
    r.axis = r.tip.map((x, j) => (x - r.tail[j]) / 3.396)
    lengthError = Math.max(lengthError, Math.abs(dist(r.tip, r.tail) - 3.396))
    assert(lengthError < 0.0005)
    assert(Math.abs(dist(r.R, r.tip) + r.shift - 2.361) < 0.0005)
    assert(r.gap < 0.001 && r.shift <= 1.32 && r.shift >= 0)
    assert(r.shift + (r.control?.spacing ?? 0.424) < 1.842)
    gap = Math.max(gap, r.gap)
    if (i) jump = Math.max(jump, dist(r.tip, rows[i - 1].tip))
    frames++
  }
  if (group !== 'game') {
    const note = (group === 'F' ? fit : flight).rows.find(
      (x) => x.key === key && x.id === id && (x.variant ?? x.branch) === group,
    )
    const index = rows.findIndex((r) => Math.abs(r.t - note.t) < 0.00001)
    assert(index >= 0, key)
    const r = rows[index],
      o = old[index]
    assert(dist(o.worldTip, note.observed ?? note.actual.world) < 0.002, key)
    const err = (t) => +(1000 * dist(t.worldTip, note.proxy)).toFixed(1)
    contacts.push({
      key,
      group,
      id,
      t: r.t,
      code: note.code,
      proxy: note.proxy,
      old: o.worldTip,
      new: r.worldTip,
      beforeMm: err(o),
      afterMm: err(r),
      oldClip: o.actions[0][0],
      newClip: r.actions[0][0],
      shift: r.shift,
    })
  }
  const metrics = {
    maxShift: Math.max(...rows.map((r) => r.shift)),
    maxTipStep: jump,
    minTailX: Math.min(...rows.map((r) => r.tail[0])),
    maxTailZ: Math.max(...rows.map((r) => r.tail[2])),
    minTailZ: Math.min(...rows.map((r) => r.tail[2])),
    peakPush: Math.max(...rows.map((r) => r.control?.push ?? 0)),
  }
  console.log(
    key,
    rows.length,
    Object.values(metrics)
      .map((x) => x.toFixed(3))
      .join(' '),
  )
  cases[key] = { group, id, seed: src?.seed, metrics, rows }
}
console.table(
  contacts.map(({ key, t, beforeMm, afterMm, shift, newClip }) => ({
    key,
    t,
    beforeMm,
    afterMm,
    shift,
    newClip,
  })),
)
console.log({ frames, gap, lengthError })
fs.writeFileSync(
  'human-motion/pike/tracks.json',
  JSON.stringify({ meta, frames, gap, lengthError, contacts, cases }, (k, v) =>
    typeof v === 'number' ? +v.toFixed(6) : v,
  ),
)
