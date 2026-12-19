import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { shots } from './shots.mjs'
const cwd = '.work/chain'
const run = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { cwd, stdio: 'inherit' })
const title = (label, x, y, c = 'white') =>
  "drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text='" +
  label +
  "':fontcolor=" +
  c +
  ':fontsize=22:x=' +
  x +
  ':y=' +
  y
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

const keys = []
for (const { name, frames, label } of shots) {
  const inputs = ['new', 'old'].flatMap((v) => ['-framerate', '60', '-i', v + name + '-%03d.jpg'])
  const box = (y) => 'drawbox=x=0:y=' + y + ':w=iw:h=42:color=0x122332@0.92:t=fill'
  const line = 'drawbox=x=639:y=0:w=2:h=ih:c=0x425667:t=fill'
  const dual = [
    '[d]crop=640:540:640:540[game];[1:v][game]hstack',
    box(0),
    line,
    title('上轮 CMU    /    ' + label, 15, 6),
    title('本轮重构    /    ' + label, 655, 6, '0xffd691'),
  ].join(',')
  const quad = [
    '[q]' + box(0),
    box(540),
    line,
    title('A    CMU 原骨架    /    ' + label, 15, 6),
    title('B    无武器重定向', 655, 6),
    title('C    刀盾与负重修正', 15, 546),
    title('D    游戏实播', 655, 546, '0xffd691'),
  ].join(',')
  run(
    ...inputs,
    '-filter_complex',
    '[0:v]split[q][d];' + quad + '[quad];' + dual + '[dual]',
    '-map',
    '[quad]',
    '-frames:v',
    String(frames),
    ...enc,
    'four' + name + '.mp4',
    '-map',
    '[dual]',
    '-frames:v',
    String(frames),
    ...enc,
    'pair' + name + '.mp4',
  )
  keys.push(name)
}
for (const type of ['four', 'pair']) {
  writeFileSync(cwd + '/' + type + '.txt', keys.map((k) => 'file ' + type + k + '.mp4\n').join(''))
  run('-f', 'concat', '-i', type + '.txt', '-c', 'copy', '-movflags', '+faststart', type + '.mp4')
  run('-itsscale', '2', '-i', type + '.mp4', '-c', 'copy', '-movflags', '+faststart', type + '-half.mp4')
}
run('-i', 'fourRunangle1.mp4', '-ss', '0.31', '-frames:v', '1', '-q:v', '2', 'preview.jpg')
