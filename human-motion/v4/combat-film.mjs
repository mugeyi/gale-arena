import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { exchanges } from './exchanges.mjs'
const cwd = '.work/combat'
const run = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd, stdio: 'inherit' })
const title = (label, x, c = 'white') =>
  "drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text='" +
  label +
  "':fontcolor=" +
  c +
  ':fontsize=26:x=' +
  x +
  ':y=16'
const enc = [
  '-c:v',
  'libx264',
  '-threads',
  '6',
  '-preset',
  'veryfast',
  '-pix_fmt',
  'yuv420p',
  '-crf',
  '19',
  '-movflags',
  '+faststart',
]
const input = (name) => ['-framerate', '20', '-i', name + '0-%03d.jpg']
for (const [name, , , , frames, label] of exchanges) {
  const filter = [
    '[0:v][1:v]hstack,pad=1920:704:0:64:color=0x172433',
    title('上一版  /  ' + label, 26),
    title('第四阶段  /  ' + label, 986, '0xffd28a'),
    title('0.25×', 1770),
    'drawbox=x=959:y=0:w=2:h=ih:c=0x778495:t=fill',
  ].join(',')
  run(
    ...input('old' + name),
    ...input('new' + name),
    '-filter_complex',
    filter,
    '-frames:v',
    String(frames),
    ...enc,
    name + '.mp4',
  )
}
function concat(name, shots) {
  writeFileSync(cwd + '/' + name + '.txt', shots.map(([key]) => 'file ' + key + '.mp4\n').join(''))
  run('-f', 'concat', '-i', name + '.txt', '-c', 'copy', '-movflags', '+faststart', name + '.mp4')
}
concat('lances', exchanges.slice(0, 2))
concat('compare', exchanges)
run(
  '-i',
  'compare.mp4',
  '-vf',
  [
    'crop=960:704:960:0',
    'setpts=PTS/4',
    'fps=40',
    'drawbox=x=780:y=0:w=180:h=64:c=0x172433:t=fill',
    title('1×', 830),
  ].join(','),
  ...enc,
  'normal.mp4',
)
run('-ss', '4.6', '-i', 'charge.mp4', '-frames:v', '1', '-q:v', '2', 'preview.jpg')
