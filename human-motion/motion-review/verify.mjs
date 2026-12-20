import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { output, sha } from './stage.mjs'

const data = (file) => JSON.parse(readFileSync(join(output, file + '.json')))
const source = data('source'),
  review = data('review'),
  film = data('film')
assert.equal(source.build, review.build)
assert.equal(source.build, film.version)
assert.equal(source.previous, film.reference)
assert.deepEqual(review.failures, [])
assert.equal(film.intervals.length, 13)
assert.equal(film.rate, 30)
const positions = [],
  stills = {},
  time = []
for (const [i, clip] of film.intervals.entries()) {
  const { c, start, n, samples, times } = clip
  const row = review.summary.find(
    (r) =>
      r.key === c.key &&
      r.id === c.id &&
      (c.lance
        ? r.case === (c.input ? 1 : null) && r.now.kind === 'lance'
        : c.bow
          ? r.now.kind === 'release'
          : r.now.t === c.w),
  )
  assert(row, c.title)
  assert.equal(n, times.length)
  assert.equal(samples.length, new Set(times).size)
  if (c.lance) assert(samples.every((s) => s.sides[1].clearance > 0))
  const at = samples.find((s) => s.t === c.w)
  for (const [k, name] of ['old', 'now'].entries()) {
    const v = at.sides[k]
    if (c.wrist) {
      assert(Number.isFinite(v.turn))
    } else {
      assert(Math.abs(row[name][c.open ? 'open' : 'first'] - v.error) < 0.01, c.title + ' point')
      for (const p of [v.tip, v.lock])
        assert(p[0] > 0 && p[0] < 959 && p[1] > 0 && p[1] < 826, c.title + ' crop')
    }
    if (c.bow) {
      const half = samples.find((s) => s.t === c.pause)
      assert(Math.abs(row[name].half - half.sides[k].error) < 0.01)
      assert(half.sides[k].gap < 0.02)
    }
  }
  const hold = start + times.indexOf(c.w)
  assert(hold >= start)
  const special = c.pause ? start + times.indexOf(c.pause) : start + n - 6
  positions.push(start + 3, hold, special)
  if ([0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12].includes(i)) stills[c.key] = hold
  if (c.pause) stills[c.key + '-push'] = special
  const stat = {
    name: c.title,
    from: start / 30,
    hold: hold / 30,
    extra: c.pause && special / 30,
    old: c.wrist ? at.sides[0].turn : at.sides[0].error,
    now: c.wrist ? at.sides[1].turn : at.sides[1].error,
    min: c.lance ? Math.min(...samples.map((s) => s.sides[1].clearance)) : undefined,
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
  ['motion-review', 0, 13],
  ['pike', 0, 4],
  ['sword', 4, 7],
  ['release', 7, 10],
  ['riding', 10, 13],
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
    join(output, 'motion-review.mp4'),
    '-vf',
    vf,
    '-frames:v',
    '1',
    '-q:v',
    '1',
    '-y',
    join(output, name + '.jpg'),
  )
still('review', "select='" + positions.map((n) => 'eq(n,' + n + ')').join('+') + "',scale=448:-2,tile=3x13")
for (const [name, n] of Object.entries(stills)) still(name, "select='eq(n," + n + ")'")
const checksums = {}
for (const f of ['source.json', 'review.json', 'tracks.json', 'film.json'])
  checksums[f] = sha(readFileSync(join(output, f)))
for (const f of ['cases', 'stage', 'check', 'look', 'scene', 'capture', 'verify'])
  checksums[f + '.mjs'] = sha(readFileSync(new URL('./' + f + '.mjs', import.meta.url)))
writeFileSync(
  join(output, 'verified.json'),
  JSON.stringify({ time, videos, checksums, ffmpeg: execute('ffmpeg', '-version').split('\n')[0] }, null, 2),
)
