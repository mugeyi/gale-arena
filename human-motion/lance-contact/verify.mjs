import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { output, sha } from './stage.mjs'

const data = (file) => JSON.parse(readFileSync(join(output, file + '.json')))
const source = data('source'),
  tracks = data('tracks'),
  game = data('game'),
  film = data('film')
assert.equal(source.game, game.game)
assert.equal(source.build, tracks.build)
assert.equal(source.build, film.version)
assert.equal(source.previous, film.reference)
assert.equal(source.engine, game.engine)
assert.equal(film.intervals.length, 8)
assert.equal(film.rate, 30)
const positions = [],
  stills = {},
  time = []
for (const [i, clip] of film.intervals.entries()) {
  const { c, start, n, samples, times } = clip
  const row = tracks.rows.find(
    (r) => r.c.key === c.key && r.c.id === c.id && !r.c.reverse && Math.abs(r.event.hit.t - c.w) < 1e-6,
  )
  assert(row)
  assert.equal(n, times.length)
  assert.equal(samples.length, new Set(times).size)
  assert(samples.every((s) => s.sides[1].clearance > 0))
  const at = samples.find((s) => s.t === c.w)
  for (const [k, name] of ['before', 'after'].entries()) {
    const f = row.frames.find((z) => z.t === row.event.hit.t)
    assert(Math.abs(f[name].tipError - at.sides[k].error) < 0.01)
    assert(Math.abs(f[name].neck.clearance - at.sides[k].clearance) < 0.01)
  }
  const hold = start + times.indexOf(c.w)
  assert(hold >= start)
  const special = c.pause ? start + times.indexOf(c.pause) : start + n - 6
  positions.push(start + 3, hold, special)
  if (i === 1) stills.opposed = hold
  if (i === 2) stills.passing = hold
  if (i === 5) stills.point = hold
  if (i === 7) stills.guard = special
  const stat = {
    name: c.title,
    from: start / 30,
    hold: hold / 30,
    extra: c.pause && special / 30,
    old: at.sides[0].error,
    now: at.sides[1].error,
    min: Math.min(...samples.map((s) => s.sides[1].clearance)),
  }
  time.push(stat)
  console.log(
    c.title,
    ...Object.values(stat)
      .slice(1)
      .map((v) => v?.toFixed(3) ?? '-'),
  )
}
const execute = (cmd, ...args) => execFileSync(cmd, args, { windowsHide: true, encoding: 'utf8' })
const videos = {}
for (const [name, from, to] of [
  ['lance-contact', 0, 8],
  ['opposed', 0, 2],
  ['passing', 2, 4],
  ['point', 4, 8],
]) {
  const file = join(output, name + '.mp4')
  const info = JSON.parse(
    execute(
      'ffprobe',
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=codec_name,width,height,r_frame_rate,nb_frames,pix_fmt,duration:format=size',
      '-of',
      'json',
      file,
    ),
  )
  const v = info.streams[0]
  assert(
    v.width === 1920 &&
      v.height === 1080 &&
      v.r_frame_rate === '30/1' &&
      v.codec_name === 'h264' &&
      v.pix_fmt === 'yuv420p',
  )
  const frames = film.intervals.slice(from, to).reduce((a, b) => a + b.n, 0)
  assert.equal(Number(v.nb_frames), frames)
  execute('ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-i', file, '-f', 'null', '-')
  videos[name] = { ...v, bytes: +info.format.size, hash: sha(readFileSync(file)) }
  console.log(name, frames, v.duration, info.format.size)
}
const still = (name, vf) =>
  execute(
    'ffmpeg',
    '-nostdin',
    '-v',
    'error',
    '-i',
    join(output, 'lance-contact.mp4'),
    '-vf',
    vf,
    '-frames:v',
    '1',
    '-q:v',
    '1',
    '-y',
    join(output, name + '.jpg'),
  )
still('review', "select='" + positions.map((n) => 'eq(n,' + n + ')').join('+') + "',scale=448:-2,tile=3x8")
for (const [name, n] of Object.entries(stills)) still(name, "select='eq(n," + n + ")'")
// Provide a small table for reviewers who only need W ± 3 steps and the
// actual first contact. The dense trace retains the full precision.
const points = ['saddle', 'neckBase', 'poll', 'hip', 'shoulder', 'elbow', 'hand', 'butt', 'tip']
const table = [
  [
    'case',
    'tick',
    'W_offset',
    'first_contact',
    'active',
    'level',
    'gait_weight_phase',
    'yaw_deg',
    'lock_minus_yaw_deg',
    'old_tip_mm',
    'new_tip_mm',
    'old_clearance_mm',
    'new_clearance_mm',
    ...['reference', ...points].flatMap((name) => ['x', 'y', 'z'].map((k) => name + '_' + k + '_m')),
  ],
]
for (const r of tracks.rows) {
  const selected = r.frames.filter(
    (f) => f.t === r.event.hit.t || (Number.isInteger(f.t) && Math.abs(f.t - r.field.end) <= 3),
  )
  assert(selected.length >= 7)
  for (const f of selected) {
    table.push([
      r.label,
      f.t,
      f.t - r.field.end,
      +(f.t === r.event.hit.t),
      +f.active,
      f.level,
      f.gait.map(([name, w, p]) => [name, w, p].join('/')).join('|'),
      (f.yaw * 180) / Math.PI,
      (f.lockDelta * 180) / Math.PI,
      f.before.tipError,
      f.after.tipError,
      f.before.neck.clearance,
      f.after.neck.clearance,
      ...(f.reference?.tip ?? ['', '', '']),
      ...points.flatMap((n) => f.after[n]),
    ])
  }
}
writeFileSync(join(output, 'phases.csv'), table.map((row) => row.join(',')).join('\n') + '\n')
const checksums = {}
for (const f of ['source.json', 'contact.csv', 'phases.csv', 'tracks.json', 'game.json', 'film.json'])
  checksums[f] = sha(readFileSync(join(output, f)))
for (const f of ['cases', 'stage', 'check', 'game', 'neck', 'scene', 'capture', 'verify'])
  checksums[f + '.mjs'] = sha(readFileSync(new URL('./' + f + '.mjs', import.meta.url)))
writeFileSync(
  join(output, 'verified.json'),
  JSON.stringify({ time, videos, checksums, ffmpeg: execute('ffmpeg', '-version').split('\n')[0] }, null, 2),
)
