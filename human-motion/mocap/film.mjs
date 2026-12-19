import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { shots } from './shots.mjs'
const cwd = '.work/mocap'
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
const input = (name) => ['-framerate', '20', '-i', name + '-%03d.jpg']
if (!process.argv.includes('--normal-only'))
  for (const [name, , , frames, label] of shots) {
    const filter = [
      '[0:v][1:v]hstack,pad=1920:704:0:64:color=0x172433',
      title('原动画  /  ' + label, 26),
      title('CMU 真人动捕  /  ' + label, 986, '0xffd28a'),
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
concat('compare', shots)
concat('detail', shots.slice(4))
run(
  '-i',
  'compare.mp4',
  '-vf',
  [
    'settb=1/80',
    'setpts=N',
    'fps=40:round=down',
    'drawbox=x=1740:y=0:w=180:h=64:c=0x172433:t=fill',
    title('1×', 1810),
  ].join(','),
  ...enc,
  'normal.mp4',
)
run('-ss', '2.2', '-i', 'cut45.mp4', '-frames:v', '1', '-q:v', '2', 'preview.jpg')
