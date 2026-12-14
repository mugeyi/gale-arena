import { writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const labels = [
  '刀盾兵',
  '枪兵',
  '弓手',
  '枪骑兵',
  '弓骑兵',
  '主帅',
  '满编 · 两翼接敌',
  '满编 · 枪阵',
  '满编 · 密集交战',
  '满编 · 骑手倒地',
]
const stamp = (t) =>
  '00:' + String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0') + ',000'
let subs = ''
for (let i = 0; i < 20; i++) {
  const t = 6 * Math.floor(i / 2)
  subs +=
    [
      i + 1,
      stamp(t + (i % 2 ? 2 : 0)) + ' --> ' + stamp(t + (i % 2 ? 6 : 2)),
      labels[i >> 1] + '     /     ' + (i % 2 ? '0.25× 慢放' : '1× 常速'),
    ].join('\n') + '\n\n'
}
writeFileSync('motion.srt', subs)
const filter =
  "[0:v][1:v]hstack=inputs=2,pad=1600:664:0:64:color=0x161e22,drawbox=x=799:y=64:w=2:h=600:color=0x161e22:t=fill,drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='V19':fontsize=27:fontcolor=0xcdc7bb:x=32:y=21,drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='V20':fontsize=27:fontcolor=0xf4cd88:x=1510:y=21,subtitles=motion.srt:force_style='Fontname=Microsoft YaHei,Fontsize=12,Alignment=6,MarginV=6,Outline=0,Shadow=0'"
execFileSync(
  'ffmpeg',
  [
    '-v',
    'error',
    '-y',
    '-i',
    'movement-v19.mp4',
    '-i',
    'movement-v20.mp4',
    '-filter_complex',
    filter,
    '-an',
    '-c:v',
    'libx264',
    '-crf',
    '19',
    '-preset',
    'fast',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    'movement-comparison.mp4',
  ],
  { windowsHide: true, stdio: 'inherit' },
)
