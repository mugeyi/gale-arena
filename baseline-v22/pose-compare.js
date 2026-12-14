// Compose render-only captures. Refuse to compare different battle states.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { clips } from './pose-scenes.js'

const order = [
  'foot',
  'tight',
  'advance',
  'horse',
  'halt',
  'charge',
  'shield',
  'second',
  'third',
  'open',
  'wing',
  'rank',
  'line',
]
const data = (v) => JSON.parse(readFileSync('poses-' + v + '/checkpoints.json'))
const before = data('v20')
assert.deepEqual(before, data('v21'))
assert.deepEqual(before.map((x) => x.name).sort(), order.slice().sort())
assert(before.every((x) => x.shots.length === 9))
const run = (args) =>
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { windowsHide: true, stdio: 'inherit' })
const lists = []
for (const v of ['v20', 'v21']) {
  const list = 'poses-' + v + '/sequence.txt'
  writeFileSync(list, order.map((x) => "file '" + x + ".mp4'\n").join(''))
  lists.push('-f', 'concat', '-safe', '0', '-i', list)
}
const pad = (n) => String(n).padStart(2, '0')
const stamp = (t) => '0:' + pad(Math.floor(t / 60)) + ':' + pad(t % 60) + '.00'
let ass =
  '[Script Info]\nScriptType: v4.00+\nPlayResX: 1920\nPlayResY: 800\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\n' +
  'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n' +
  'Style: Body,Microsoft YaHei,33,&H00EBF1F5,&H00EBF1F5,&H00000000,&H00000000,0,0,0,0,100,100,1,0,1,0,0,5,0,0,0,1\n\n' +
  '[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
function label(start, end, x, txt, style = '', alignment = 5) {
  ass +=
    'Dialogue: 0,' +
    stamp(start) +
    ',' +
    stamp(end) +
    ',Body,,0,0,0,,{\\an' +
    alignment +
    '\\pos(' +
    x +
    ',39)' +
    style +
    '}' +
    txt +
    '\n'
}
const gold = '\\c&H91CBF1&',
  muted = '\\c&HBDC8C6&'
const duration = order.length * 6
label(0, duration, 32, 'V20   改前', muted + '\\fs30\\b1', 4)
label(0, duration, 1888, 'V21   改后', gold + '\\fs30\\b1', 6)
for (const [i, name] of order.entries()) {
  const { title } = clips.find((x) => x.name === name),
    t = 6 * i
  label(t, t + 6, 212, pad(i + 1) + '  /  ' + order.length, muted + '\\fs23', 4)
  label(t, t + 6, 960, title, '\\b1\\fs35')
  label(t, t + 2, 1708, '1×   常速', muted + '\\fs26', 6)
  label(t + 2, t + 6, 1708, '0.25×   慢放', gold + '\\fs26', 6)
}
writeFileSync('poses-v21/titles.ass', ass)
const filter = [
  '[0:v][1:v]hstack=inputs=2',
  'pad=1920:800:0:80:color=0x101c1f',
  'drawbox=x=959:y=80:w=2:h=720:color=0x101c1f:t=fill',
  'drawbox=x=0:y=77:w=1920:h=3:color=0x394848:t=fill',
  'drawbox=x=0:y=77:w=960:h=3:color=0x93a3a0:t=fill',
  'drawbox=x=960:y=77:w=960:h=3:color=0xe5bb7b:t=fill',
  'subtitles=poses-v21/titles.ass',
].join(',')
const video = 'pose-comparison.mp4'
run([
  ...lists,
  '-filter_complex',
  filter,
  '-an',
  '-c:v',
  'libx264',
  '-crf',
  '18',
  '-preset',
  'fast',
  '-pix_fmt',
  'yuv420p',
  '-movflags',
  '+faststart',
  video,
])
const info = JSON.parse(
  execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height,nb_frames,duration,avg_frame_rate',
      '-of',
      'json',
      video,
    ],
    { windowsHide: true },
  ),
).streams[0]
assert.equal(+info.nb_frames, duration * 60)
assert.equal(+info.duration, duration)
assert.equal(info.avg_frame_rate, '60/1')
console.log(info)
run(['-ss', '4', '-i', video, '-vf', 'scale=1344:-2', '-frames:v', '1', '-q:v', '2', 'poses-preview.jpg'])
