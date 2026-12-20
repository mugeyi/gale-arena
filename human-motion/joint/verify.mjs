// Verify the encoded video, sample alignment and the two independent
// batches of data. The browser check was run on the same presentation pack.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { output, sha } from './stage.mjs'
const read = (f) => JSON.parse(readFileSync(join(output, f + '.json')))
const { version, records } = read('suite')
const film = read('film'),
  events = read('events'),
  supp = read('supplement')
const shots = film.intervals,
  { contacts, stats } = read('contacts'),
  { sweeps } = read('sweeps')
const web = JSON.parse(readFileSync(join(process.argv[2], 'browser.json')))
const motion = JSON.parse(readFileSync(join(records.motion.path, 'poses.json')))
const path = join(output, 'joint-motion.mp4')
assert.equal(film.reference, version.previous)
for (const id of [
  film.version,
  events.build,
  supp.build,
  web.build,
  motion.build,
  read('contacts').build,
  read('sweeps').build,
])
  assert.equal(id, version.build)
assert(!web.errors.length)
for (const list of [events.eventLog, supp.checks])
  for (const item of list) assert.deepEqual(item.before, item.after, item.key)
assert.equal(shots.length, 14)
const opts = { windowsHide: true, encoding: 'utf8' }
const exec = (program, args) => execFileSync(program, args, opts)
const [stream] = JSON.parse(
  exec('ffprobe', [
    '-loglevel',
    'error',
    '-count_frames',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height,codec_name,avg_frame_rate,nb_read_frames,duration',
    '-of',
    'json',
    path,
  ]),
).streams
assert.deepEqual(
  [stream.width, stream.height, stream.avg_frame_rate, stream.codec_name],
  [1920, 1080, '30/1', 'h264'],
)
assert.equal(+stream.nb_read_frames, film.frame)
exec('ffmpeg', ['-v', 'error', '-xerror', '-i', path, '-f', 'null', '-'])
let count = 0
const chapters = []
for (const { start, n, samples, c, times } of shots) {
  assert.equal(start, count)
  assert.equal(times.length, n)
  assert.deepEqual(
    [...new Set(times)],
    samples.map((q) => q.t),
  )
  assert.equal(times.filter((t) => t === c.w).length, 30)
  const both = samples.find((q) => q.t === c.w).sides
  for (const [i, m] of both.entries()) {
    assert(Math.abs(m.error - c.error[i]) < 0.2)
    for (const [x, y] of [m.tip, m.lock]) assert(x >= 0 && x < 959 && y >= 0 && y < 826, c.key + ' outside')
  }
  chapters.push({
    key: c.key,
    title: c.title,
    start: start / 30,
    stop: (start + times.indexOf(c.w)) / 30,
    t: c.w,
    mm: both.map((q) => q.error),
  })
  count += n
}
assert.equal(count, film.frame)
const previous = JSON.parse(readFileSync('.experiments/joint-motion-1797700449427/poses.json'))
const group = (m) => m.rows.filter((x) => x.v === 'I')
assert.deepEqual(group(motion), group(previous))
assert.deepEqual(
  motion.rows.map((r) => r.hash),
  previous.rows.map((r) => r.hash),
)
const total = (k) => sweeps.reduce((a, b) => a + b[k], 0)
const sources = Object.fromEntries(
  readdirSync(import.meta.dirname)
    .filter((x) => x.endsWith('.js') || x.endsWith('.mjs'))
    .map((f) => [f, sha(readFileSync(join(import.meta.dirname, f)))]),
)
assert.equal(sources['movement.js'], version.changed['human-motion/joint/movement.js'])
const checks = {
  node: process.version,
  engine: version.engine,
  previous: version.previous,
  build: version.build,
  sources,
  events: events.eventLog.length,
  extra: supp.checks.length,
  stats,
  subframes: total('count'),
  ownShield: [total('ownShield'), total('shieldFrames')],
  ownHorse: [total('ownHorse'), total('horseFrames')],
  unchangedI: group(motion).length,
  web: {
    dir: process.argv[2],
    checks: web.checks.length,
    errors: web.errors,
    browser: web.browser,
    app: web.app,
  },
  video: {
    sha: sha(readFileSync(path)),
    stream,
    chapters,
    renderer: film.renderer,
    ffmpeg: exec('ffmpeg', ['-version']).split('\n')[0],
  },
}
const table = [
  [
    'key',
    'id',
    'who',
    'mode',
    'clip',
    'code',
    't',
    'zone',
    'initial',
    'oldTipMM',
    'newTipMM',
    'oldGapMM',
    'newGapMM',
    'rawInstantMM',
    'sweepMM',
  ],
  ...contacts.map((q) => [
    q.key,
    q.id,
    q.target,
    q.mode,
    q.after.clip,
    q.code,
    q.t,
    q.zone,
    q.hit.initial,
    q.before.tipMM,
    q.after.tipMM,
    q.before.separationMM,
    q.after.separationMM,
    q.residual?.instantMM,
    q.residual?.chordMM,
  ]),
]
writeFileSync(join(output, 'contacts.csv'), '\ufeff' + table.map((r) => r.join(',')).join('\r\n') + '\r\n')
writeFileSync(join(output, 'verified.json'), JSON.stringify(checks, null, 2))
console.log(
  stream,
  checks.video.sha,
  checks.events,
  checks.extra,
  checks.ownShield,
  checks.ownHorse,
  checks.web.checks,
)
