import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
const cwd = '.work/motion3'
const run = (...args) =>
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], { cwd, stdio: 'inherit' })
const title = (text, x, c = 'white') =>
  "drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text='" +
  text +
  "':fontcolor=" +
  c +
  ':fontsize=26:x=' +
  x +
  ':y=16'
const clips = {
  walk: '刀盾兵  /  常步',
  march: '刀盾兵  /  跑动',
  step: '弓兵  /  变速',
  run: '枪兵  /  快跑',
  turn: '弓兵  /  连续转向',
  ride: '枪骑  /  侧面',
  bow: '弓骑  /  斜前方',
  seat: '主将  /  鞍座跟随',
}
const input = (name) => ['-framerate', '20', '-i', name + '%03d.jpg']
const enc = [
  '-c:v',
  'libx264',
  '-preset',
  'veryfast',
  '-pix_fmt',
  'yuv420p',
  '-crf',
  '16',
  '-movflags',
  '+faststart',
]
for (const [key, label] of Object.entries(clips)) {
  run(
    ...input('old' + key),
    ...input('new' + key),
    '-filter_complex',
    '[0:v][1:v]hstack,pad=1920:704:0:64:color=0x172433,' +
      title('原版    /    ' + label, 26) +
      ',' +
      title('第三阶段    /    ' + label + '      0.25×', 986, '0xffd28a') +
      ',drawbox=x=959:y=0:w=2:h=ih:c=0x778495:t=fill',
    ...enc,
    key + '.mp4',
  )
}
writeFileSync(
  cwd + '/clips.txt',
  Object.keys(clips)
    .map((k) => 'file ' + k + '.mp4\n')
    .join(''),
)
run('-f', 'concat', '-i', 'clips.txt', '-c', 'copy', '-movflags', '+faststart', 'compare.mp4')
run('-i', 'compare.mp4', '-vf', 'crop=960:640:960:64,setpts=PTS/4,fps=40', ...enc, 'normal.mp4')
run('-ss', '4.8', '-i', 'compare.mp4', '-frames:v', '1', 'preview.jpg')
